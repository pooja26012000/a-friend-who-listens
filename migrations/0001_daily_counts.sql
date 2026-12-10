-- Daily entry counts for the caps. No user content is ever stored here.
-- day:    UTC date, e.g. 2026-12-10
-- bucket: 'global', or 'code:' followed by a SHA-256 hash of an invite code (never the code itself)
CREATE TABLE IF NOT EXISTS daily_counts (
  day TEXT NOT NULL,
  bucket TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, bucket)
);
