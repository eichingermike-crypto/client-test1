const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { query } = require('../db');
const { detectEmotion, generateReply } = require('../services/claude');
const { retrieveContext } = require('../services/rag');
const { sendTextMessage, getUserInfo } = require('../services/instagram');
const {
  getOrCreateLead,
  updateLeadEmotion,
  getHistory,
  saveMessage,
} = require('../services/leads');

/**
 * Verify Meta webhook signature to ensure requests come from Meta
 */
function verifySignature(req) {
  const signature = req.headers['x-hub-signature-256'];
  if (!signature) return false;
  const expected = 'sha256=' + crypto
    .createHmac('sha256', process.env.META_APP_SECRET)
    .update(req.rawBody || JSON.stringify(req.body))
    .digest('hex');
  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

/**
 * GET /webhook — Meta webhook verification challenge
 */
router.get('/', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === process.env.META_VERIFY_TOKEN) {
    return res.send(challenge);
  }
  res.sendStatus(403);
});

/**
 * POST /webhook — Receives incoming Instagram DMs
 */
router.post('/', async (req, res) => {
  // Always respond 200 immediately so Meta doesn't retry
  res.sendStatus(200);

  if (!verifySignature(req)) {
    console.warn('[Webhook] Invalid signature — ignoring');
    return;
  }

  const body = req.body;
  if (body.object !== 'instagram') return;

  for (const entry of body.entry || []) {
    const pageId = entry.id;

    // Find which coach owns this Instagram page
    const { rows: coachRows } = await query(
      'SELECT * FROM coaches WHERE ig_page_id = $1',
      [pageId]
    );
    if (!coachRows.length) continue;
    const coach = coachRows[0];

    for (const event of entry.messaging || []) {
      // Skip messages sent by the page itself
      if (event.sender?.id === pageId) continue;

      const igUserId = event.sender?.id;
      const messageText = event.message?.text;

      // Only handle text messages for now
      if (!messageText) continue;

      try {
        // Fetch IG user info (best-effort)
        const userInfo = await getUserInfo({
          accessToken: coach.ig_access_token,
          userId: igUserId,
        });

        // Get or create lead
        const lead = await getOrCreateLead({
          coachId: coach.id,
          igUserId,
          igUsername: userInfo.username,
          firstName: userInfo.name?.split(' ')[0],
        });

        // Detect emotion from the incoming message
        const emotionData = await detectEmotion(messageText);
        await updateLeadEmotion(lead.id, emotionData.emotion);

        // Save the incoming message
        await saveMessage({
          leadId: lead.id,
          role: 'user',
          content: messageText,
          emotion: emotionData.emotion,
        });

        // Retrieve relevant RAG context from coach's knowledge base
        const knowledgeContext = await retrieveContext(coach.id, messageText);

        // Get recent conversation history
        const history = await getHistory(lead.id, 20);

        // Generate reply
        const reply = await generateReply({
          coach,
          knowledgeContext,
          history: history.slice(0, -1), // exclude the message we just saved
          incomingMessage: messageText,
          emotionData,
        });

        // Send reply via Instagram
        await sendTextMessage({
          accessToken: coach.ig_access_token,
          recipientId: igUserId,
          text: reply,
        });

        // Save the bot's reply
        await saveMessage({
          leadId: lead.id,
          role: 'assistant',
          content: reply,
        });

      } catch (err) {
        console.error(`[Webhook] Error processing message from ${igUserId}:`, err.message);
      }
    }
  }
});

module.exports = router;
