export const RUNS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workflow_name TEXT NOT NULL,
  issue_provider TEXT NOT NULL,
  issue_id TEXT NOT NULL,
  repo_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('started', 'succeeded', 'failed')),
  failure_reason TEXT,
  pull_request_url TEXT,
  selected_agent TEXT,
  review_cycles_used INTEGER,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);
`;

export const RUNS_INDEX_SQL = `
CREATE INDEX IF NOT EXISTS idx_runs_issue
  ON runs (workflow_name, issue_id, repo_name);
`;
