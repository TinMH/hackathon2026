import { Router } from 'express';
import { db } from '../db.js';
import { HttpError } from '../lib/http.js';
import { requireToken } from '../services/auth.js';
import { recordDecision, rowToEffect, rowToRun } from '../services/ledger.js';
import { publishEffect } from '../services/sse.js';

export const router = Router();

function getEffectRowOrThrow(id: string): Record<string, unknown> {
  const row = db.prepare('SELECT * FROM effects WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!row) throw new HttpError(404, `Không tìm thấy việc ${id}`);
  return row;
}

function assertRunMutable(runId: string): void {
  const row = db.prepare('SELECT * FROM runs WHERE id = ?').get(runId) as Record<string, unknown> | undefined;
  if (!row) throw new HttpError(404, `Không tìm thấy phiên ${runId}`);
  const run = rowToRun(row);
  // Duyệt cuối phiên: phiên `ended` vẫn được duyệt; chỉ chặn khi đã quay lại.
  if (run.status === 'rolled_back') {
    throw new HttpError(409, 'Phiên đã quay lại như lúc trước');
  }
}

function decideEffect(id: string, action: 'approved' | 'denied'): ReturnType<typeof rowToEffect> {
  const current = rowToEffect(getEffectRowOrThrow(id));
  assertRunMutable(current.runId);

  if (action === 'approved' && (current.status === 'approved' || current.status === 'sent')) {
    return current;
  }
  if (action === 'denied' && current.status === 'denied') {
    return current;
  }
  if (current.status !== 'held') {
    throw new HttpError(409, `Cannot ${action === 'approved' ? 'approve' : 'deny'} effect with status '${current.status}'`);
  }

  db.exec('BEGIN');
  try {
    db.prepare('UPDATE effects SET status = ? WHERE id = ?').run(action, id);
    recordDecision(current.runId, id, action, current.hash);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const updated = rowToEffect(getEffectRowOrThrow(id));
  publishEffect(updated);
  return updated;
}

// POST /api/effects/:id/approve (ui token)
router.post('/:id/approve', requireToken('ui'), (req, res) => {
  const { id } = req.params as { id: string };
  res.json(decideEffect(id, 'approved'));
});

// POST /api/effects/:id/deny (ui token)
router.post('/:id/deny', requireToken('ui'), (req, res) => {
  const { id } = req.params as { id: string };
  res.json(decideEffect(id, 'denied'));
});
