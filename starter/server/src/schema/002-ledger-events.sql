-- Sổ quyết định (T30): duyệt/từ chối một effect, nối chuỗi băm theo seq trong từng phiên.
-- Chạy sau 001-bark.sql (đã có bảng runs, effects). Kiểu tương ứng: services/ledger.ts.

CREATE TABLE IF NOT EXISTS ledger_events (
  id         TEXT PRIMARY KEY,
  run_id     TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  seq        INTEGER NOT NULL,
  effect_id  TEXT NOT NULL REFERENCES effects(id) ON DELETE CASCADE,
  action     TEXT NOT NULL CHECK (action IN ('approved', 'denied')),
  at         TEXT NOT NULL,
  prev_hash  TEXT NOT NULL,
  hash       TEXT NOT NULL,
  UNIQUE (run_id, seq)
);
CREATE INDEX IF NOT EXISTS ledger_events_run ON ledger_events (run_id);
