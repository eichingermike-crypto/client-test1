const { query } = require('../db');

/**
 * Internal API key auth — for your own dashboard/admin calls
 */
function requireInternalKey(req, res, next) {
  const key = req.headers['x-api-key'];
  if (!key || key !== process.env.INTERNAL_API_KEY) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

/**
 * Coach API key auth — coaches use this to access their own data
 * Attaches req.coach to the request
 */
async function requireCoachKey(req, res, next) {
  const key = req.headers['x-api-key'];
  if (!key) return res.status(401).json({ error: 'Unauthorized' });

  const { rows } = await query('SELECT * FROM coaches WHERE api_key = $1', [key]);
  if (!rows.length) return res.status(401).json({ error: 'Invalid API key' });

  req.coach = rows[0];
  next();
}

module.exports = { requireInternalKey, requireCoachKey };
