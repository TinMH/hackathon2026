// GET /api/events?run=<id>&t=<ui-token> (T32): SSE cho màn hình duyệt.
// EventSource không gửi được header, nên token ui đi qua query `t`.
import { Router } from 'express';
import { db } from '../db.js';
import { HttpError } from '../lib/http.js';
import { requireToken } from '../services/auth.js';
import { rowToRun } from '../services/ledger.js';
import { subscribe } from '../services/sse.js';

export const router = Router();

router.get('/', requireToken('ui', { allowQuery: true }), (req, res) => {
  const runId = typeof req.query.run === 'string' ? req.query.run : '';
  const row = db.prepare('SELECT * FROM runs WHERE id = ?').get(runId) as Record<string, unknown> | undefined;
  if (!row) throw new HttpError(404, `Không tìm thấy phiên ${runId}`);

  const unsubscribe = subscribe(runId, res);
  // Gửi ngay trạng thái hiện tại để giao diện khỏi chờ.
  res.write(`event: run\ndata: ${JSON.stringify(rowToRun(row))}\n\n`);
  req.on('close', unsubscribe);
});
