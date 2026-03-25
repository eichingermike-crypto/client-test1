const express = require('express');
const multer = require('multer');
const pdfParse = require('pdf-parse');
const router = express.Router();
const { query } = require('../db');
const { requireCoachKey } = require('../middleware/auth');
const { indexDocument, deleteDocumentChunks } = require('../services/rag');

// Store uploads in memory — no disk writes needed
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB max
  fileFilter: (req, file, cb) => {
    if (file.mimetype !== 'application/pdf') {
      return cb(new Error('Only PDF files are allowed'));
    }
    cb(null, true);
  },
});

/**
 * POST /upload/pdf — Upload and index a PDF knowledge base for the coach
 * Replaces the previous document if one exists
 */
router.post('/pdf', requireCoachKey, upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

  const coachId = req.coach.id;

  try {
    // Delete existing documents for this coach (replace mode)
    const { rows: oldDocs } = await query(
      'SELECT id FROM documents WHERE coach_id = $1',
      [coachId]
    );
    for (const doc of oldDocs) {
      await deleteDocumentChunks(doc.id);
    }
    await query('DELETE FROM documents WHERE coach_id = $1', [coachId]);

    // Parse PDF text
    const pdfData = await pdfParse(req.file.buffer);
    const fullText = pdfData.text;

    if (!fullText || fullText.trim().length < 50) {
      return res.status(400).json({ error: 'Could not extract text from PDF. Make sure it is not image-only.' });
    }

    // Create document record
    const { rows } = await query(
      'INSERT INTO documents (coach_id, filename) VALUES ($1, $2) RETURNING *',
      [coachId, req.file.originalname]
    );
    const document = rows[0];

    // Chunk + embed + store in pgvector
    const chunkCount = await indexDocument(coachId, document.id, fullText);

    res.json({
      message: 'PDF indexed successfully',
      document: { id: document.id, filename: document.filename },
      chunks_indexed: chunkCount,
    });

  } catch (err) {
    console.error('[Upload] PDF processing error:', err.message);
    res.status(500).json({ error: 'Failed to process PDF: ' + err.message });
  }
});

/**
 * GET /upload/pdf — Get info about the current uploaded document
 */
router.get('/pdf', requireCoachKey, async (req, res) => {
  const { rows } = await query(
    `SELECT d.id, d.filename, d.created_at, COUNT(dc.id) AS chunk_count
     FROM documents d
     LEFT JOIN document_chunks dc ON dc.document_id = d.id
     WHERE d.coach_id = $1
     GROUP BY d.id`,
    [req.coach.id]
  );

  if (!rows.length) return res.json({ document: null });
  res.json({ document: rows[0] });
});

/**
 * DELETE /upload/pdf — Remove the knowledge base
 */
router.delete('/pdf', requireCoachKey, async (req, res) => {
  const { rows } = await query(
    'SELECT id FROM documents WHERE coach_id = $1',
    [req.coach.id]
  );
  for (const doc of rows) {
    await deleteDocumentChunks(doc.id);
  }
  await query('DELETE FROM documents WHERE coach_id = $1', [req.coach.id]);
  res.json({ message: 'Knowledge base deleted' });
});

module.exports = router;
