-- Persist approved social posts with an explicit UTC delivery time and display timezone.
ALTER TABLE social_posts ADD COLUMN scheduled_at TIMESTAMPTZ;
ALTER TABLE social_posts ADD COLUMN schedule_timezone TEXT NOT NULL DEFAULT 'Africa/Lagos';
ALTER TABLE social_posts ADD COLUMN publish_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE social_posts ADD COLUMN last_attempt_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_social_posts_due ON social_posts (scheduled_at, status);
