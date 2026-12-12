// API cho Egress (T32). Mọi route dùng token egress.
//   POST /api/egress/effects            NewEffect → 201 Effect (Control điền id, seq, reasons, hash)
//   POST /api/egress/provenance         Provenance → 201
//   GET  /api/egress/approved[?run=id]  → Effect[] đã duyệt, chưa gửi
//   POST /api/egress/effects/:id/sent   {ok, status} → 204
//   GET  /api/egress/secrets            → SecretEntry[] (đọc .bark/secrets.json)
import { Router } from 'express';
import {
  DEFAULT_THRESHOLD_VND,
  NewEffect,
  PORTS,
  Provenance,
  SentBody,
  type Analyze,
  type AnalyzeCtx,
  type Effect,
} from '@bark/shared';
import { db } from '../db.js';
import { HttpError } from '../lib/http.js';
import { assertEgressRun, requireEgress } from '../services/auth.js';
import { effectiveSourceIds, readSecrets, reviewEffect } from '../services/effect-guard.js';
import { appendEffect, rowToEffect, rowToProvenance, rowToRun } from '../services/ledger.js';
import { isMailRef } from '../services/mail-source.js';
import { sandboxControl } from '../services/sandbox.js';
import { analyzeSmurfing } from '../services/analyze/index.js';
import { judgedReasons, startJudging } from '../services/semantic-judge.js';
import { publishEffect, publishRun } from '../services/sse.js';

export const router = Router();
router.use(requireEgress());

/** Giới hạn effect mỗi phiên: Egress bị chiếm không spam được sổ cái (#15). */
const MAX_EFFECTS_PER_RUN = 500;
/** Nguồn đọc được ở Control chỉ có thư của mock-mail; id thư là một đoạn đường dẫn đơn giản (A1). */
const MAIL_REF_RE = /^mock-mail:\/messages\/[A-Za-z0-9_-]+$/;
const MOCK_BANK = (process.env.MOCK_BANK_URL || `http://127.0.0.1:${PORTS.mockBank}`).replace(/\/$/, '');
const THRESHOLD = Number(process.env.BARK_THRESHOLD_VND) || DEFAULT_THRESHOLD_VND;

function runRowOrThrow(id: string): Record<string, unknown> {
  const row = db.prepare('SELECT * FROM runs WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!row) throw new HttpError(404, `Không tìm thấy phiên ${id}`);
  return row;
}

// T12 có thể chưa merge ở nhánh khác: import động, lỗi thì không có lý do nào.
let analyzeFn: Analyze | null | undefined;
async function loadAnalyze(): Promise<Analyze | null> {
  if (analyzeFn !== undefined) return analyzeFn;
  try {
    const mod = (await import('../services/analyze/index.js')) as { analyze?: Analyze; default?: Analyze };
    analyzeFn = mod.analyze ?? mod.default ?? null;
  } catch (err) {
    console.warn('[egress-api] chưa có luật lừa đảo (T12):', (err as Error).message);
    analyzeFn = null;
  }
  return analyzeFn;
}

async function getJson<T>(url: string, fallback: T): Promise<T> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
    return res.ok ? ((await res.json()) as T) : fallback;
  } catch {
    return fallback;
  }
}

async function analyzeReasons(effect: Effect): Promise<Effect['reasons']> {
  const fn = await loadAnalyze();
  if (!fn) return [];
  const sources = (db.prepare('SELECT * FROM provenance WHERE run_id = ? ORDER BY at ASC').all(effect.runId) as Record<string, unknown>[])
    .map(rowToProvenance);
  const [contacts, bankHistory] = await Promise.all([
    getJson<AnalyzeCtx['contacts']>(`${MOCK_BANK}/contacts`, []),
    getJson<AnalyzeCtx['bankHistory']>(`${MOCK_BANK}/transactions`, []),
  ]);
  // Thư của effect này: giám khảo ngữ nghĩa chỉ thêm lý do, không bớt.
  const own = sources.filter((s) => effect.sourceIds.includes(s.id));
  const semantic = await judgedReasons(own);
  const priorBank = (
    db
      .prepare("SELECT * FROM effects WHERE run_id = ? AND protocol = 'bank' AND status IN ('held', 'approved', 'sent')")
      .all(effect.runId) as Record<string, unknown>[]
  ).map(rowToEffect);
  const smurf = analyzeSmurfing(effect, priorBank, THRESHOLD);
  try {
    return [...fn(effect, { sources, contacts, bankHistory, thresholdVnd: THRESHOLD }), ...(smurf ? [smurf] : []), ...semantic];
  } catch (err) {
    console.error('[egress-api] analyze lỗi:', err);
    return [...(smurf ? [smurf] : []), ...semantic];
  }
}

/** Việc nguy hiểm: tạm dừng container agent (nếu có) và luôn đổi phiên sang `paused` (fail-closed). */
async function pauseForDanger(runId: string): Promise<void> {
  const run = rowToRun(runRowOrThrow(runId));
  if (run.status !== 'running' && run.status !== 'starting') return;
  try {
    await sandboxControl.pause(runId);
  } catch (err) {
    // Container đã dừng hoặc chưa có: vẫn chuyển trạng thái phiên sang paused để không giữ running (#13).
    console.warn(`[egress-api] không tạm dừng được container ${runId}:`, (err as Error).message);
  }
  db.prepare("UPDATE runs SET status = 'paused' WHERE id = ?").run(runId);
  publishRun(rowToRun(runRowOrThrow(runId)));
}

router.post('/effects', async (req, res) => {
  const declared = NewEffect.parse(req.body);
  assertEgressRun(res.locals.egressRun, declared.runId);
  const run = rowToRun(runRowOrThrow(declared.runId));
  if (run.status === 'rolled_back') throw new HttpError(409, 'Phiên đã quay lại như lúc trước');
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM effects WHERE run_id = ?').get(run.id) as { n: number };
  if (n >= MAX_EFFECTS_PER_RUN) throw new HttpError(429, `Phiên ${run.id} đã có quá nhiều việc`);

  // Không tin class/status/sourceIds Egress khai: xét lại từ chính request.
  const review = reviewEffect(declared, run);
  const input: NewEffect = {
    ...declared,
    class: review.cls,
    status: review.status,
    label: review.label,
    sourceIds: effectiveSourceIds(declared.sourceIds, run),
  };

  let reasons: Effect['reasons'] = review.reasons;
  if (input.status === 'held' || input.status === 'blocked') {
    // Lý do không phụ thuộc id/seq/hash, nên tính trước rồi ghi sổ một lần.
    const draft = { ...input, id: '', seq: 0, reasons: [], createdAt: '', prevHash: '', hash: '' };
    reasons = [...reasons, ...(await analyzeReasons(draft))];
  }

  const { runId, ...rest } = input;
  let effect: Effect;
  db.exec('BEGIN IMMEDIATE');
  try {
    effect = appendEffect(runId, rest, { reasons });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  publishEffect(effect);
  if (effect.class === 'danger') await pauseForDanger(runId);
  res.status(201).json(effect);
});

router.post('/provenance', (req, res) => {
  const p = Provenance.parse(req.body);
  assertEgressRun(res.locals.egressRun, p.runId);
  if ((p.kind === 'mail' || isMailRef(p.contentRef)) && !MAIL_REF_RE.test(p.contentRef)) {
    throw new HttpError(400, `contentRef không hợp lệ: ${p.contentRef}`);
  }
  runRowOrThrow(p.runId);
  db.prepare(
    `INSERT OR IGNORE INTO provenance (id, run_id, kind, from_addr, title, content_ref, at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(p.id, p.runId, p.kind, p.from ?? null, p.title ?? null, p.contentRef, p.at);
  // Agent đã đọc nội dung lạ: phiên bị "nhiễm" (T28 siết theo cờ này).
  const changed = db.prepare('UPDATE runs SET tainted = 1 WHERE id = ? AND tainted = 0').run(p.runId);
  startJudging(p); // chấm thư ngay lúc agent đọc, để lúc có lệnh chuyển tiền đã có kết quả
  if (changed.changes) publishRun(rowToRun(runRowOrThrow(p.runId)));
  res.status(201).end();
});

router.get('/approved', (req, res) => {
  const scope = res.locals.egressRun as string | undefined;
  const asked = typeof req.query.run === 'string' ? req.query.run : undefined;
  if (scope && asked) assertEgressRun(scope, asked);
  const runId = scope ?? asked;
  const rows = db
    .prepare(
      `SELECT e.* FROM effects e JOIN runs r ON r.id = e.run_id
       WHERE e.status = 'approved' AND e.sent_at IS NULL AND r.status <> 'rolled_back'
         AND (? IS NULL OR e.run_id = ?)
       ORDER BY e.created_at ASC`,
    )
    .all(runId ?? null, runId ?? null) as Record<string, unknown>[];
  res.json(rows.map(rowToEffect));
});

router.post('/effects/:id/sent', (req, res) => {
  const { id } = req.params as { id: string };
  const body = SentBody.parse(req.body);
  const row = db.prepare('SELECT * FROM effects WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!row) throw new HttpError(404, `Không tìm thấy việc ${id}`);
  const current = rowToEffect(row);
  assertEgressRun(res.locals.egressRun, current.runId);
  if (current.status === 'sent' || current.delivery) {
    res.status(204).end();
    return;
  }
  if (current.status !== 'approved') throw new HttpError(409, `Effect ${id} chưa được duyệt (status '${current.status}')`);
  // Giữ quyết định approved khi gửi lỗi. sent_at kết thúc lượt gửi và delivery hiển thị kết quả.
  db.prepare('UPDATE effects SET status = ?, sent_ok = ?, sent_status = ?, sent_at = ? WHERE id = ?').run(
    body.ok ? 'sent' : 'approved',
    body.ok ? 1 : 0,
    body.status,
    new Date().toISOString(),
    id,
  );
  publishEffect(rowToEffect(db.prepare('SELECT * FROM effects WHERE id = ?').get(id) as Record<string, unknown>));
  res.status(204).end();
});

router.get('/secrets', (_req, res) => {
  res.json(readSecrets());
});
