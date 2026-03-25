const { query } = require('../db');

/**
 * Get or create a lead record for an incoming DM
 */
async function getOrCreateLead({ coachId, igUserId, igUsername, firstName }) {
  const { rows } = await query(
    `INSERT INTO leads (coach_id, ig_user_id, ig_username, first_name, last_message_at)
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (coach_id, ig_user_id) DO UPDATE
       SET last_message_at = NOW(),
           ig_username = COALESCE($3, leads.ig_username),
           first_name = COALESCE($4, leads.first_name)
     RETURNING *`,
    [coachId, igUserId, igUsername, firstName]
  );
  return rows[0];
}

/**
 * Update lead status and last detected emotion
 */
async function updateLeadEmotion(leadId, emotion) {
  await query(
    'UPDATE leads SET last_emotion = $1 WHERE id = $2',
    [emotion, leadId]
  );
}

/**
 * Update lead status (e.g. mark as cold, converted, etc.)
 */
async function updateLeadStatus(leadId, status) {
  await query('UPDATE leads SET status = $1 WHERE id = $2', [status, leadId]);
}

/**
 * Get recent conversation history for a lead (last N messages)
 */
async function getHistory(leadId, limit = 20) {
  const { rows } = await query(
    `SELECT role, content FROM messages
     WHERE lead_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [leadId, limit]
  );
  return rows.reverse(); // chronological order
}

/**
 * Save a message to conversation history
 */
async function saveMessage({ leadId, role, content, emotion }) {
  await query(
    'INSERT INTO messages (lead_id, role, content, emotion) VALUES ($1, $2, $3, $4)',
    [leadId, role, content, emotion || null]
  );
}

/**
 * Find leads that have gone cold and are due for reactivation.
 * Criteria: last_message_at > 7 days ago, status = 'cold' or 'new' with no recent activity,
 * and not reactivated in the last 7 days.
 */
async function getColdLeads() {
  const { rows } = await query(
    `SELECT l.*, c.name AS coach_name, c.niche, c.ig_access_token, c.custom_instructions
     FROM leads l
     JOIN coaches c ON c.id = l.coach_id
     WHERE l.status NOT IN ('converted', 'unsubscribed')
       AND l.last_message_at < NOW() - INTERVAL '7 days'
       AND (l.reactivated_at IS NULL OR l.reactivated_at < NOW() - INTERVAL '7 days')
       AND l.reactivation_count < 3
       AND c.ig_access_token IS NOT NULL`
  );
  return rows;
}

/**
 * Mark a lead as reactivated (bumps counter, sets timestamp)
 */
async function markReactivated(leadId) {
  await query(
    `UPDATE leads
     SET reactivated_at = NOW(),
         reactivation_count = reactivation_count + 1,
         status = 'reactivating'
     WHERE id = $1`,
    [leadId]
  );
}

module.exports = {
  getOrCreateLead,
  updateLeadEmotion,
  updateLeadStatus,
  getHistory,
  saveMessage,
  getColdLeads,
  markReactivated,
};
