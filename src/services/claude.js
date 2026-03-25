const Anthropic = require('@anthropic-ai/sdk');
const { BASE_SYSTEM_PROMPT, EMOTION_DETECTION_PROMPT } = require('../config/prompts');

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

/**
 * Detect emotion and intent from an incoming DM.
 * Returns { emotion, intent, urgency, tip }
 */
async function detectEmotion(message) {
  const prompt = EMOTION_DETECTION_PROMPT.replace('{MESSAGE}', message);
  try {
    const response = await client.messages.create({
      model: 'claude-haiku-4-5-20251001', // fast + cheap for emotion detection
      max_tokens: 200,
      messages: [{ role: 'user', content: prompt }],
    });
    const text = response.content[0].text.trim();
    return JSON.parse(text);
  } catch {
    return { emotion: 'neutral', intent: 'general_chat', urgency: 'low', tip: '' };
  }
}

/**
 * Generate a reply to a DM.
 *
 * @param {object} coach - { name, niche, custom_instructions }
 * @param {string} knowledgeContext - Relevant RAG chunks joined as text
 * @param {Array}  history - [{ role: 'user'|'assistant', content: string }]
 * @param {string} incomingMessage - The new message from the lead
 * @param {object} emotionData - Output from detectEmotion()
 */
async function generateReply({ coach, knowledgeContext, history, incomingMessage, emotionData }) {
  const systemPrompt = BASE_SYSTEM_PROMPT
    .replace('{COACH_NAME}', coach.name)
    .replace('{NICHE}', coach.niche || 'coaching')
    .replace('{CUSTOM_INSTRUCTIONS}', coach.custom_instructions
      ? `EXTRA INSTRUCTIONS FROM COACH:\n${coach.custom_instructions}`
      : '')
    .replace('{KNOWLEDGE_CONTEXT}', knowledgeContext || 'No knowledge base uploaded yet.');

  // Append emotional context as a subtle system note
  const emotionNote = emotionData?.tip
    ? `\n\n[Internal note — Lead's current energy: ${emotionData.emotion}. ${emotionData.tip}]`
    : '';

  const messages = [
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: incomingMessage },
  ];

  const response = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 300,
    system: systemPrompt + emotionNote,
    messages,
  });

  return response.content[0].text.trim();
}

module.exports = { detectEmotion, generateReply };
