CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  university_id TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL UNIQUE,
  language TEXT NOT NULL,
  topic TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  last_http_status INTEGER,
  last_checked_at TEXT,
  last_changed_at TEXT
);

CREATE TABLE IF NOT EXISTS scan_runs (
  id TEXT PRIMARY KEY,
  trigger_type TEXT NOT NULL,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  status TEXT NOT NULL,
  pages_checked INTEGER NOT NULL DEFAULT 0,
  pages_changed INTEGER NOT NULL DEFAULT 0,
  findings_created INTEGER NOT NULL DEFAULT 0,
  error_message TEXT
);

CREATE TABLE IF NOT EXISTS snapshots (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL,
  scan_id TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  page_title TEXT,
  extracted_text TEXT NOT NULL,
  links_json TEXT NOT NULL,
  emails_json TEXT NOT NULL,
  http_status INTEGER NOT NULL,
  scanned_at TEXT NOT NULL,
  FOREIGN KEY(source_id) REFERENCES sources(id),
  FOREIGN KEY(scan_id) REFERENCES scan_runs(id)
);

CREATE INDEX IF NOT EXISTS snapshots_source_scanned
ON snapshots(source_id, scanned_at DESC);

CREATE TABLE IF NOT EXISTS findings (
  id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL,
  source_id TEXT,
  related_source_id TEXT,
  type TEXT NOT NULL,
  severity TEXT NOT NULL,
  title TEXT NOT NULL,
  explanation TEXT NOT NULL,
  confidence REAL NOT NULL,
  method TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'needs_review',
  evidence_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY(scan_id) REFERENCES scan_runs(id)
);

CREATE INDEX IF NOT EXISTS findings_created
ON findings(created_at DESC);
