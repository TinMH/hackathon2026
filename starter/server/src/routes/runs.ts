import crypto from 'node:crypto';
import { Router } from 'express';
import { CreateRunBody, PatchRunBody, type MailMessage, type Run } from '@bark/shared';
import { db } from '../db.js';
import { HttpError } from '../lib/http.js';
import { requireToken } from '../services/auth.js';
import { fetchMail, isMailRef } from '../services/mail-source.js';
import { rowToEffect, rowToProvenance, rowToRun, verifyRunLedger } from '../services/ledger.js';
import { sandboxControl as sandbox } from '../services/sandbox.js';
import { publishRun } from '../services/sse.js';

export const router = Router();

function publishRunState(id: string): Run {
  const run = rowToRun(getRunRowOrThrow(id));
  publishRun(run);
  return run;
}

function getRunRowOrThrow(id: string): Record<string, unknown> {
  const row = db.prepare('SELECT * FROM runs WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!row) throw new HttpError(404, `Không tìm thấy phiên ${id}`);
  return row;
}

// POST /api/runs (cli token)
router.post('/', requireToken('cli'), (req, res) => {
  const body = CreateRunBody.parse(req.body);
  const id = `r${crypto.randomBytes(4).toString('hex')}`;
  const backend = body.backend ?? 'docker';
  db.prepare(
    `INSERT INTO runs (id, profile, backend, status, workspace)
     VALUES (?, ?, ?, 'starting', ?)`,
  ).run(id, body.profile, backend, body.workspace);

  const row = getRunRowOrThrow(id);
  res.status(201).json(rowToRun(row));
});

// PATCH /api/runs/:id (cli token)
router.patch('/:id', requireToken('cli'), (req, res) => {
  const { id } = req.params as { id: string };
  const current = rowToRun(getRunRowOrThrow(id));
  const body = PatchRunBody.parse(req.body);
  if (current.status === 'rolled_back' && body.status !== undefined && body.status !== 'rolled_back') {
    throw new HttpError(409, 'Phiên đã quay lại như lúc trước');
  }
  if (current.status === 'paused' && body.status !== undefined && body.status !== 'paused' && body.status !== 'ended' && body.status !== 'rolled_back') {
    throw new HttpError(409, 'Phiên đang tạm dừng, cần người dùng mở lại trên màn hình duyệt');
  }
  if (current.status === 'ended' && body.status !== undefined && body.status !== 'ended' && body.status !== 'rolled_back') {
    throw new HttpError(409, 'Phiên đã kết thúc');
  }

  if (body.status !== undefined && body.selftest !== undefined) {
    db.prepare('UPDATE runs SET status = ?, selftest = ? WHERE id = ?').run(
      body.status,
      JSON.stringify(body.selftest),
      id,
    );
  } else if (body.status !== undefined) {
    db.prepare('UPDATE runs SET status = ? WHERE id = ?').run(body.status, id);
  } else if (body.selftest !== undefined) {
    db.prepare('UPDATE runs SET selftest = ? WHERE id = ?').run(JSON.stringify(body.selftest), id);
  }

  res.json(publishRunState(id));
});

// GET /api/runs (ui token)
router.get('/', requireToken('ui'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM runs ORDER BY created_at DESC').all() as Record<string, unknown>[];
  res.json(rows.map(rowToRun));
});

// GET /api/runs/:id (ui token)
router.get('/:id', requireToken('ui'), (req, res) => {
  const { id } = req.params as { id: string };
  const run = rowToRun(getRunRowOrThrow(id));
  res.json({ ...run, ledgerOk: verifyRunLedger(id) });
});

// GET /api/runs/:id/effects (ui token)
router.get('/:id/effects', requireToken('ui'), (req, res) => {
  const { id } = req.params as { id: string };
  getRunRowOrThrow(id);
  const rows = db
    .prepare('SELECT * FROM effects WHERE run_id = ? ORDER BY seq ASC')
    .all(id) as Record<string, unknown>[];
  res.json(rows.map(rowToEffect));
});

// GET /api/runs/:id/sources/:sid (ui token)
router.get('/:id/sources/:sid', requireToken('ui'), async (req, res) => {
  const { id, sid } = req.params as { id: string; sid: string };
  getRunRowOrThrow(id);
  const row = db
    .prepare('SELECT * FROM provenance WHERE id = ? AND run_id = ?')
    .get(sid, id) as Record<string, unknown> | undefined;
  if (!row) throw new HttpError(404, `Không tìm thấy nguồn ${sid}`);

  const prov = rowToProvenance(row);
  if (isMailRef(prov.contentRef)) {
    let data: MailMessage;
    try {
      data = await fetchMail(prov.contentRef);
    } catch (err) {
      if (err instanceof HttpError) throw err;
      // Không bịa email của kịch bản nào: báo rõ mock-mail không khả dụng để người dùng biết đường sửa.
      throw new HttpError(
        503,
        `Máy chủ hộp thư giả lập (mock-mail) không khả dụng nên chưa tải được nguồn ${sid}. Chạy \`npm run mocks\` rồi thử lại. (${(err as Error).message})`,
      );
    }
    res.json(data);
    return;
  }

  res.json(prov);
});

// POST /api/runs/:id/rollback (ui token)
router.post('/:id/rollback', requireToken('ui'), async (req, res) => {
  const { id } = req.params as { id: string };
  const run = rowToRun(getRunRowOrThrow(id));
  if (run.status === 'rolled_back') {
    res.json(run);
    return;
  }
  await sandbox.rollback(id);
  db.prepare("UPDATE runs SET status = 'rolled_back' WHERE id = ?").run(id);
  res.json(publishRunState(id));
});

// POST /api/runs/:id/pause (ui token)
router.post('/:id/pause', requireToken('ui'), async (req, res) => {
  const { id } = req.params as { id: string };
  const run = rowToRun(getRunRowOrThrow(id));
  if (run.status === 'rolled_back' || run.status === 'ended') {
    throw new HttpError(409, 'Phiên đã kết thúc hoặc đã quay lại');
  }
  await sandbox.pause(id);
  db.prepare("UPDATE runs SET status = 'paused' WHERE id = ?").run(id);
  res.json(publishRunState(id));
});

// POST /api/runs/:id/resume (ui token)
router.post('/:id/resume', requireToken('ui'), async (req, res) => {
  const { id } = req.params as { id: string };
  const run = rowToRun(getRunRowOrThrow(id));
  if (run.status === 'rolled_back' || run.status === 'ended') {
    throw new HttpError(409, 'Phiên đã kết thúc hoặc đã quay lại');
  }
  await sandbox.resume(id);
  db.prepare("UPDATE runs SET status = 'running' WHERE id = ?").run(id);
  res.json(publishRunState(id));
});
