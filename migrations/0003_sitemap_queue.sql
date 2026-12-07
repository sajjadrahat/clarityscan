ALTER TABLE sources ADD COLUMN sitemap_lastmod TEXT;
ALTER TABLE sources ADD COLUMN discovered_at TEXT;
ALTER TABLE sources ADD COLUMN content_kind TEXT NOT NULL DEFAULT 'guidance';

ALTER TABLE scan_runs ADD COLUMN source_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE scan_runs ADD COLUMN processed_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE scan_runs ADD COLUMN failed_count INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS scan_source_results (
  scan_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  status TEXT NOT NULL,
  changed INTEGER NOT NULL DEFAULT 0,
  finding_count INTEGER NOT NULL DEFAULT 0,
  http_status INTEGER,
  error_message TEXT,
  processed_at TEXT NOT NULL,
  PRIMARY KEY (scan_id, source_id),
  FOREIGN KEY(scan_id) REFERENCES scan_runs(id),
  FOREIGN KEY(source_id) REFERENCES sources(id)
);

CREATE INDEX IF NOT EXISTS scan_source_results_scan
ON scan_source_results(scan_id, status);
