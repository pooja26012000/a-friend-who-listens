-- Optional daily check ins. Nothing she has said is ever stored here.

-- One row per invite code while check ins are on. Deleted when she turns them off.
CREATE TABLE IF NOT EXISTS check_ins (
  code_hash TEXT PRIMARY KEY,  -- SHA-256 of the invite code, never the code itself
  endpoint TEXT NOT NULL,      -- the notification address from her phone
  minute INTEGER NOT NULL,     -- her chosen time, in minutes after local midnight
  tz TEXT NOT NULL,            -- her time zone, e.g. Asia/Kolkata
  not_before TEXT,             -- no check in before this local date. No reason is stored. Cleared once it passes.
  created_at INTEGER NOT NULL  -- when this address was added (ms)
);

-- Pilot counts only. Kept after she turns check ins off.
CREATE TABLE IF NOT EXISTS check_in_counts (
  code_hash TEXT PRIMARY KEY,
  is_on INTEGER NOT NULL DEFAULT 0,
  sent INTEGER NOT NULL DEFAULT 0,
  tapped INTEGER NOT NULL DEFAULT 0
);

-- Our own signed pass for each push service. Apple asks servers not to renew it more than hourly.
CREATE TABLE IF NOT EXISTS push_passes (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL,
  expires_at INTEGER NOT NULL  -- seconds
);
