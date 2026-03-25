require('dotenv').config();
const express = require('express');
const cors = require('cors');

const webhookRouter = require('./routes/webhook');
const coachesRouter = require('./routes/coaches');
const uploadRouter = require('./routes/upload');
const { startReactivationScheduler } = require('./services/reactivation');

const app = express();
const PORT = process.env.PORT || 3000;

// ─── Middleware ────────────────────────────────────────────────────────────────

app.use(cors());

// Store raw body for Meta webhook signature verification
app.use((req, res, next) => {
  let data = '';
  req.on('data', (chunk) => { data += chunk; });
  req.on('end', () => {
    req.rawBody = data;
    next();
  });
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ─── Routes ───────────────────────────────────────────────────────────────────

app.get('/health', (req, res) => res.json({ status: 'ok', ts: new Date().toISOString() }));

app.use('/webhook', webhookRouter);
app.use('/coaches', coachesRouter);
app.use('/upload', uploadRouter);

// ─── Error handler ────────────────────────────────────────────────────────────

app.use((err, req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

// ─── Start ────────────────────────────────────────────────────────────────────

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  startReactivationScheduler();
});

module.exports = app;
