-- Bark (T00, #1): phiên, việc (sổ cái có chuỗi băm), nguồn nội dung lạ.
-- Cột JSON lưu dạng TEXT. Kiểu tương ứng: shared/src/contract.ts (Run, Effect, Provenance).

CREATE TABLE IF NOT EXISTS runs (
  id         TEXT PRIMARY KEY,                 -- "r42"
  profile    TEXT NOT NULL CHECK (profile IN ('office', 'dev')),
  backend    TEXT NOT NULL DEFAULT 'docker' CHECK (backend IN ('docker', 'wsl-bwrap')),
  status     TEXT NOT NULL DEFAULT 'starting'
             CHECK (status IN ('starting', 'running', 'paused', 'ended', 'rolled_back')),
  workspace  TEXT NOT NULL,
  image      TEXT,                             -- digest của image đã chạy
  selftest   TEXT,                             -- JSON {passed, total, failed[]}
  tainted    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Sổ cái: chỉ ghi thêm. prev_hash/hash nối chuỗi theo seq trong từng phiên.
-- status, sent_* đổi được (held → approved → sent); hash chỉ tính trên phần không đổi (T30 quyết định).
CREATE TABLE IF NOT EXISTS effects (
  id             TEXT PRIMARY KEY,             -- "ef_07"
  run_id         TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  seq            INTEGER NOT NULL,
  class          TEXT NOT NULL CHECK (class IN ('read', 'local', 'deferrable', 'irreversible', 'danger')),
  status         TEXT NOT NULL CHECK (status IN ('passed', 'held', 'approved', 'sent', 'denied', 'blocked')),
  label          TEXT NOT NULL,
  summary        TEXT NOT NULL,
  protocol       TEXT NOT NULL CHECK (protocol IN ('http', 'mail', 'bank', 'github', 'git', 'npm', 'file')),
  layer          TEXT NOT NULL,
  request        TEXT,                         -- JSON {method, url, headers, body?}
  body_hash      TEXT,                         -- "sha256:…"
  answered_agent TEXT,                         -- JSON
  reasons        TEXT NOT NULL DEFAULT '[]',   -- JSON Reason[]
  source_ids     TEXT NOT NULL DEFAULT '[]',   -- JSON string[]
  depends_on     TEXT,                         -- id effect bị giữ mà việc này dựa vào (Y13)
  sent_ok        INTEGER,                      -- từ POST /api/egress/effects/:id/sent
  sent_status    INTEGER,
  sent_at        TEXT,
  created_at     TEXT NOT NULL,
  prev_hash      TEXT NOT NULL,
  hash           TEXT NOT NULL,
  UNIQUE (run_id, seq)
);
CREATE INDEX IF NOT EXISTS effects_status ON effects (status);

CREATE TABLE IF NOT EXISTS provenance (
  id          TEXT PRIMARY KEY,
  run_id      TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('mail', 'web', 'file')),
  from_addr   TEXT,
  title       TEXT,
  content_ref TEXT NOT NULL,                   -- ví dụ "mock-mail:/messages/m7"
  at          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS provenance_run ON provenance (run_id);
