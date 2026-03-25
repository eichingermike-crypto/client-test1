-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Coaches (one row per coach/client you sell to)
CREATE TABLE IF NOT EXISTS coaches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  niche TEXT,                          -- e.g. "fitness", "business", "mindset"
  ig_page_id TEXT UNIQUE,              -- Instagram Page ID linked to their account
  ig_access_token TEXT,                -- Long-lived page access token
  custom_instructions TEXT,            -- Extra prompt instructions per coach
  api_key TEXT UNIQUE NOT NULL,        -- Used by dashboard to authenticate
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Leads (one row per unique person who DMs a coach)
CREATE TABLE IF NOT EXISTS leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id UUID REFERENCES coaches(id) ON DELETE CASCADE,
  ig_user_id TEXT NOT NULL,            -- Instagram user ID of the lead
  ig_username TEXT,
  first_name TEXT,
  status TEXT DEFAULT 'new',           -- new | interested | cold | converted | unsubscribed
  last_emotion TEXT DEFAULT 'neutral', -- Last detected emotion
  last_message_at TIMESTAMPTZ,
  reactivated_at TIMESTAMPTZ,
  reactivation_count INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(coach_id, ig_user_id)
);

-- Full conversation history per lead
CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID REFERENCES leads(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  emotion TEXT,                        -- Detected emotion at time of message
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- PDF documents uploaded by coaches
CREATE TABLE IF NOT EXISTS documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id UUID REFERENCES coaches(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Chunked + embedded document content for RAG
CREATE TABLE IF NOT EXISTS document_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
  coach_id UUID REFERENCES coaches(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  embedding vector(1536),              -- OpenAI text-embedding-3-small
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for fast cosine similarity search
CREATE INDEX IF NOT EXISTS document_chunks_embedding_idx
  ON document_chunks USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);
