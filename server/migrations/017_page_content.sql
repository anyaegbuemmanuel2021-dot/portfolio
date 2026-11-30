-- Extend the existing service catalogue with editable feature bullets.
ALTER TABLE services ADD COLUMN IF NOT EXISTS tags TEXT;

-- Database-backed content blocks for every public page.
-- Existing tables and content are intentionally left untouched.
CREATE TABLE IF NOT EXISTS page_content (
  id UUID PRIMARY KEY,
  page_key TEXT NOT NULL,
  section_key TEXT NOT NULL,
  title TEXT,
  body TEXT,
  data TEXT,
  image_url TEXT,
  image_alt TEXT,
  button_text TEXT,
  button_url TEXT,
  secondary_button_text TEXT,
  secondary_button_url TEXT,
  seo_title TEXT,
  seo_description TEXT,
  canonical_url TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  UNIQUE (page_key, section_key)
);
CREATE INDEX IF NOT EXISTS idx_page_content_public_order ON page_content (page_key, is_published, sort_order);
