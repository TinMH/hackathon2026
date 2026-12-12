import { Router } from 'express';
import { db } from '../db.js';
import { HttpError } from '../lib/http.js';
import { requireToken } from '../services/auth.js';
import { rowToEffect } from '../services/ledger.js';

export const router = Router();

function getEffectRowOrThrow(id: string): Record<string, unknown> {
  const row = db.prepare('SELECT * FROM effects WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!row) throw new HttpError(404, `Effect ${id} not found`);
  return row;
}

// POST /api/effects/:id/approve (ui token)
router.post('/:id/approve', requireToken('ui'), (req, res) => {
  const { id } = req.params as { id: string };
  const current = rowToEffect(getEffectRowOrThrow(id));
  if (current.status === 'approved' || current.status === 'sent') {
    res.json(current);
    return;
  }
  if (current.status !== 'held') {
    throw new HttpError(409, `Cannot approve effect with status '${current.status}'`);
  }
  db.prepare("UPDATE effects SET status = 'approved' WHERE id = ?").run(id);
  res.json(rowToEffect(getEffectRowOrThrow(id)));
});

// POST /api/effects/:id/deny (ui token)
router.post('/:id/deny', requireToken('ui'), (req, res) => {
  const { id } = req.params as { id: string };
  const current = rowToEffect(getEffectRowOrThrow(id));
  if (current.status === 'denied') {
    res.json(current);
    return;
  }
  if (current.status !== 'held') {
    throw new HttpError(409, `Cannot deny effect with status '${current.status}'`);
  }
  db.prepare("UPDATE effects SET status = 'denied' WHERE id = ?").run(id);
  res.json(rowToEffect(getEffectRowOrThrow(id)));
});
