const express = require('express');
const { v4: uuidv4 } = require('uuid');
const router = express.Router();
const { query } = require('../db');
const { requireInternalKey, requireCoachKey } = require('../middleware/auth');

/**
 * POST /coaches — Create a new coach account
 * Protected by internal API key (you call this when onboarding a new client)
 */
router.post('/', requireInternalKey, async (req, res) => {
  const { name, niche, ig_page_id, ig_access_token, custom_instructions } = req.body;
  if (!name) return res.status(400).json({ error: 'name is required' });

  const apiKey = uuidv4(); // unique key for this coach

  const { rows } = await query(
    `INSERT INTO coaches (name, niche, ig_page_id, ig_access_token, custom_instructions, api_key)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [name, niche, ig_page_id, ig_access_token, custom_instructions, apiKey]
  );

  res.json(rows[0]);
});

/**
 * GET /coaches/me — Get current coach's info
 * Protected by coach API key
 */
router.get('/me', requireCoachKey, (req, res) => {
  const { api_key, ig_access_token, ...safeCoach } = req.coach;
  res.json(safeCoach);
});

/**
 * PATCH /coaches/me — Update coach settings
 * Coaches can update their niche, instructions, and IG token
 */
router.patch('/me', requireCoachKey, async (req, res) => {
  const { niche, ig_page_id, ig_access_token, custom_instructions } = req.body;

  const { rows } = await query(
    `UPDATE coaches
     SET niche = COALESCE($1, niche),
         ig_page_id = COALESCE($2, ig_page_id),
         ig_access_token = COALESCE($3, ig_access_token),
         custom_instructions = COALESCE($4, custom_instructions)
     WHERE id = $5
     RETURNING id, name, niche, ig_page_id, custom_instructions, created_at`,
    [niche, ig_page_id, ig_access_token, custom_instructions, req.coach.id]
  );

  res.json(rows[0]);
});

/**
 * GET /coaches/me/leads — Get all leads for this coach
 */
router.get('/me/leads', requireCoachKey, async (req, res) => {
  const { status, limit = 50, offset = 0 } = req.query;

  let sql = `
    SELECT id, ig_username, first_name, status, last_emotion,
           last_message_at, reactivation_count, created_at
    FROM leads WHERE coach_id = $1
  `;
  const params = [req.coach.id];

  if (status) {
    sql += ` AND status = $${params.length + 1}`;
    params.push(status);
  }

  sql += ` ORDER BY last_message_at DESC NULLS LAST LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  params.push(limit, offset);

  const { rows } = await query(sql, params);
  res.json(rows);
});

/**
 * GET /coaches/me/leads/:leadId/messages — Get full conversation for a lead
 */
router.get('/me/leads/:leadId/messages', requireCoachKey, async (req, res) => {
  // Verify lead belongs to this coach
  const { rows: leadRows } = await query(
    'SELECT id FROM leads WHERE id = $1 AND coach_id = $2',
    [req.params.leadId, req.coach.id]
  );
  if (!leadRows.length) return res.status(404).json({ error: 'Lead not found' });

  const { rows } = await query(
    'SELECT role, content, emotion, created_at FROM messages WHERE lead_id = $1 ORDER BY created_at ASC',
    [req.params.leadId]
  );
  res.json(rows);
});

module.exports = router;
