const { OpenAI } = require('openai');
const { query } = require('../db');

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const EMBEDDING_MODEL = 'text-embedding-3-small';
const CHUNK_SIZE = 400;       // characters per chunk
const CHUNK_OVERLAP = 80;     // overlap to preserve context across chunks
const TOP_K = 4;              // number of chunks to retrieve per query

/**
 * Split text into overlapping chunks for better retrieval coverage
 */
function chunkText(text) {
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + CHUNK_SIZE, text.length);
    chunks.push(text.slice(start, end).trim());
    start += CHUNK_SIZE - CHUNK_OVERLAP;
  }
  return chunks.filter((c) => c.length > 50); // drop tiny chunks
}

/**
 * Embed a single string using OpenAI
 */
async function embedText(text) {
  const response = await openai.embeddings.create({
    model: EMBEDDING_MODEL,
    input: text,
  });
  return response.data[0].embedding;
}

/**
 * Embed and store all chunks from a parsed PDF.
 * Called after a coach uploads a PDF.
 *
 * @param {string} coachId
 * @param {string} documentId
 * @param {string} fullText - The full extracted PDF text
 */
async function indexDocument(coachId, documentId, fullText) {
  const chunks = chunkText(fullText);

  for (const chunk of chunks) {
    const embedding = await embedText(chunk);
    // pgvector expects the embedding as a JSON array string
    const vectorStr = `[${embedding.join(',')}]`;

    await query(
      `INSERT INTO document_chunks (document_id, coach_id, content, embedding)
       VALUES ($1, $2, $3, $4::vector)`,
      [documentId, coachId, chunk, vectorStr]
    );
  }

  return chunks.length;
}

/**
 * Retrieve the most relevant chunks for a given query message.
 * Returns a formatted string ready to inject into the system prompt.
 *
 * @param {string} coachId
 * @param {string} userMessage
 */
async function retrieveContext(coachId, userMessage) {
  // Check if coach has any documents at all
  const { rows: docCheck } = await query(
    'SELECT 1 FROM document_chunks WHERE coach_id = $1 LIMIT 1',
    [coachId]
  );
  if (!docCheck.length) return null;

  const embedding = await embedText(userMessage);
  const vectorStr = `[${embedding.join(',')}]`;

  const { rows } = await query(
    `SELECT content, 1 - (embedding <=> $1::vector) AS similarity
     FROM document_chunks
     WHERE coach_id = $2
     ORDER BY embedding <=> $1::vector
     LIMIT $3`,
    [vectorStr, coachId, TOP_K]
  );

  if (!rows.length) return null;

  // Only use chunks above a relevance threshold
  const relevant = rows.filter((r) => r.similarity > 0.35);
  if (!relevant.length) return null;

  return relevant.map((r) => r.content).join('\n\n---\n\n');
}

/**
 * Delete all chunks for a specific document (used when replacing a PDF)
 */
async function deleteDocumentChunks(documentId) {
  await query('DELETE FROM document_chunks WHERE document_id = $1', [documentId]);
}

module.exports = { indexDocument, retrieveContext, deleteDocumentChunks };
