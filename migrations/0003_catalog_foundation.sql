-- Movie Challenge - catalog foundation
-- Additive migration: preserves the local Matrix test and existing participations.

CREATE TABLE catalog_import_candidates (
  id TEXT PRIMARY KEY NOT NULL,
  provider TEXT NOT NULL,
  external_id TEXT NOT NULL,
  original_title TEXT NOT NULL,
  display_title TEXT,
  release_year INTEGER,
  overview TEXT,
  popularity_score REAL,
  vote_average REAL,
  vote_count INTEGER,
  source_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'imported', 'rejected')),
  rejection_reason TEXT,
  discovered_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  reviewed_at TEXT,
  imported_movie_id TEXT REFERENCES movies(id) ON DELETE SET NULL,
  UNIQUE (provider, external_id)
);

CREATE INDEX idx_catalog_candidates_status_score
  ON catalog_import_candidates (status, popularity_score DESC);

CREATE TABLE catalog_audit_log (
  id TEXT PRIMARY KEY NOT NULL,
  movie_id TEXT REFERENCES movies(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT 'admin',
  details_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_catalog_audit_movie_date
  ON catalog_audit_log (movie_id, created_at DESC);
