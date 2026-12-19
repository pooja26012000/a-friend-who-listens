-- Pilot counts for the optional mood question. Counts only: never which mood, and nothing she said.
CREATE TABLE IF NOT EXISTS mood_counts (
  code_hash TEXT PRIMARY KEY,               -- SHA-256 of the invite code, never the code itself
  shown INTEGER NOT NULL DEFAULT 0,         -- mood questions shown
  yes INTEGER NOT NULL DEFAULT 0,           -- the guess (words and voice) was right
  changed INTEGER NOT NULL DEFAULT 0,       -- she picked another mood
  skipped INTEGER NOT NULL DEFAULT 0,
  words_matched INTEGER NOT NULL DEFAULT 0  -- the words only guess matched her answer
);
