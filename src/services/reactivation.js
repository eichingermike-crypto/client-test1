const cron = require('node-cron');
const { getColdLeads, markReactivated, saveMessage } = require('./leads');
const { sendTextMessage, sendMediaMessage, fetchGif } = require('./instagram');
const { REACTIVATION_MESSAGES, REACTIVATION_GIF_QUERIES } = require('../config/prompts');

/**
 * Pick a random item from an array
 */
function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Run reactivation for a single cold lead.
 * Every other reactivation attempt includes a GIF for variety.
 */
async function reactivateLead(lead) {
  const message = pick(REACTIVATION_MESSAGES);
  const useGif = lead.reactivation_count % 2 === 0; // gif on 1st and 3rd attempt

  try {
    // Send the text message first
    await sendTextMessage({
      accessToken: lead.ig_access_token,
      recipientId: lead.ig_user_id,
      text: message,
    });

    // Then optionally send a GIF
    if (useGif) {
      const gifQuery = pick(REACTIVATION_GIF_QUERIES);
      const gifUrl = await fetchGif(gifQuery);
      if (gifUrl) {
        await sendMediaMessage({
          accessToken: lead.ig_access_token,
          recipientId: lead.ig_user_id,
          mediaUrl: gifUrl,
          mediaType: 'video',
        });
      }
    }

    // Log the reactivation message in conversation history
    await saveMessage({
      leadId: lead.id,
      role: 'assistant',
      content: message + (useGif ? ' [GIF sent]' : ''),
      emotion: null,
    });

    await markReactivated(lead.id);

    console.log(`[Reactivation] Sent to lead ${lead.ig_username || lead.ig_user_id} (coach: ${lead.coach_name})`);
  } catch (err) {
    console.error(`[Reactivation] Failed for lead ${lead.ig_user_id}:`, err.message);
  }
}

/**
 * Process all cold leads — called by the cron job
 */
async function runReactivationBatch() {
  console.log('[Reactivation] Starting batch...');
  try {
    const coldLeads = await getColdLeads();
    console.log(`[Reactivation] Found ${coldLeads.length} cold lead(s)`);

    // Stagger sends by 3 seconds to avoid rate limits
    for (let i = 0; i < coldLeads.length; i++) {
      await new Promise((res) => setTimeout(res, i * 3000));
      await reactivateLead(coldLeads[i]);
    }

    console.log('[Reactivation] Batch complete.');
  } catch (err) {
    console.error('[Reactivation] Batch error:', err.message);
  }
}

/**
 * Start the cron scheduler.
 * Runs every day at 10:00 AM server time.
 */
function startReactivationScheduler() {
  cron.schedule('0 10 * * *', runReactivationBatch, {
    timezone: 'Europe/Berlin', // adjust as needed
  });
  console.log('[Reactivation] Scheduler started — runs daily at 10:00 AM');
}

module.exports = { startReactivationScheduler, runReactivationBatch };
