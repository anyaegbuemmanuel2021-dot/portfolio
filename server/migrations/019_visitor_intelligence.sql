-- Detailed visitor diagnostics are retained separately from aggregate analytics and expire after 30 days.
CREATE TABLE IF NOT EXISTS visitor_details (
  id UUID PRIMARY KEY,
  ip_address TEXT NOT NULL,
  path TEXT NOT NULL,
  referrer_host TEXT,
  source TEXT,
  user_agent TEXT,
  device_type TEXT,
  device_model TEXT,
  operating_system TEXT,
  browser TEXT,
  screen_resolution TEXT,
  language TEXT,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_visitor_details_created ON visitor_details (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_visitor_details_ip_created ON visitor_details (ip_address, created_at DESC);
