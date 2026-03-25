const axios = require('axios');

const BASE_URL = 'https://graph.facebook.com/v19.0';

/**
 * Send a text message via Instagram DM
 */
async function sendTextMessage({ accessToken, recipientId, text }) {
  await axios.post(
    `${BASE_URL}/me/messages`,
    {
      recipient: { id: recipientId },
      message: { text },
      messaging_type: 'RESPONSE',
    },
    { params: { access_token: accessToken } }
  );
}

/**
 * Send an image/GIF attachment via URL
 * Instagram accepts GIFs as video/image attachments via CDN URL
 */
async function sendMediaMessage({ accessToken, recipientId, mediaUrl, mediaType = 'image' }) {
  await axios.post(
    `${BASE_URL}/me/messages`,
    {
      recipient: { id: recipientId },
      message: {
        attachment: {
          type: mediaType,
          payload: { url: mediaUrl, is_reusable: true },
        },
      },
      messaging_type: 'MESSAGE_TAG',
      tag: 'ACCOUNT_UPDATE',
    },
    { params: { access_token: accessToken } }
  );
}

/**
 * Get the Instagram username for a user ID
 */
async function getUserInfo({ accessToken, userId }) {
  try {
    const { data } = await axios.get(`${BASE_URL}/${userId}`, {
      params: { fields: 'name,username', access_token: accessToken },
    });
    return { name: data.name, username: data.username };
  } catch {
    return { name: null, username: null };
  }
}

/**
 * Fetch a random GIF from Giphy matching a search query.
 * Returns a direct MP4/GIF URL suitable for Instagram.
 */
async function fetchGif(query) {
  if (!process.env.GIPHY_API_KEY) return null;
  try {
    const { data } = await axios.get('https://api.giphy.com/v1/gifs/search', {
      params: {
        api_key: process.env.GIPHY_API_KEY,
        q: query,
        limit: 10,
        rating: 'g',
      },
    });
    const results = data?.data;
    if (!results?.length) return null;
    const random = results[Math.floor(Math.random() * results.length)];
    // Return the MP4 version — works better with Instagram API
    return random?.images?.original_mp4?.mp4 || null;
  } catch {
    return null;
  }
}

module.exports = { sendTextMessage, sendMediaMessage, getUserInfo, fetchGif };
