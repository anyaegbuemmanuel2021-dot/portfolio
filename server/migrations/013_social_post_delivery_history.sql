-- Append-only per-post delivery history. Provider payloads are stored as sanitized metadata only.
CREATE TABLE IF NOT EXISTS social_post_events (
  id UUID PRIMARY KEY,
  social_post_id UUID NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  status TEXT,
  scheduled_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  details_json TEXT NOT NULL DEFAULT '{}',
  occurred_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_social_post_events_post_time ON social_post_events (social_post_id, occurred_at DESC);
