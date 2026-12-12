// API cho Egress (T32). Mọi route dùng token egress.
//   POST /api/egress/effects            NewEffect → 201 Effect (Control điền id, seq, reasons, hash)
//   POST /api/egress/provenance         Provenance → 201
//   GET  /api/egress/approved[?run=id]  → Effect[] đã duyệt, chưa gửi
//   POST /api/egress/effects/:id/sent   {ok, status} → 204
//   GET  /api/egress/secrets            → SecretEntry[] (đọc .bark/secrets.json)
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import {
  BARK_FILES,
  DEFAULT_THRESHOLD_VND,
  NewEffect,
  PORTS,
  Provenance,
  SecretsFile,
  SentBody,
  type Analyze,
  type AnalyzeCtx,
  type Effect,
} from '@bark/shared';
import { db } from '../db.js';
import type { AnalyzeExtra } from '../services/analyze/index.js';
import { HttpError } from '../lib/http.js';
import { requireToken } from '../services/auth.js';
import { appendEffect, rowToEffect, rowToProvenance, rowToRun } from '../services/ledger.js';
import { sandboxControl } from '../services/sandbox.js';
import { publishEffect, publishRun } from '../services/sse.js';

export const router = Router();
router.use(requireToken('egress'));

const STARTER = path.resolve(import.meta.dirname, '../../..');
const MOCK_BANK = (process.env.MOCK_BANK_URL || `http://127.0.0.1:${PORTS.mockBank}`).replace(/\/$/, '');
const MOCK_MAIL = (process.env.MOCK_MAIL_URL || `http://127.0.0.1:${PORTS.mockMail}`).replace(/\/$/, '');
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

/** Thân các thư agent đã đọc (chữ thường + chữ trong HTML, kể cả chữ ẩn). Tải lỗi thì bỏ qua thư đó. */
async function mailBodies(sources: Provenance[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  await Promise.all(
    sources
      .filter((s) => s.contentRef.startsWith('mock-mail:/'))
      .map(async (s) => {
        const m = await getJson<{ text?: unknown; html?: unknown } | null>(`${MOCK_MAIL}${s.contentRef.slice('mock-mail:'.length)}`, null);
        if (!m) return;
        const text = typeof m.text === 'string' ? m.text : '';
        const html = typeof m.html === 'string' ? m.html.replace(/<[^>]*>/g, ' ') : '';
        out[s.id] = `${text}\n${html}`;
      }),
  );
  return out;
}

async function analyzeReasons(effect: Effect): Promise<Effect['reasons']> {
  const fn = await loadAnalyze();
  if (!fn) return [];
  const sources = (db.prepare('SELECT * FROM provenance WHERE run_id = ? ORDER BY at ASC').all(effect.runId) as Record<string, unknown>[])
    .map(rowToProvenance);
  const [contacts, bankHistory, bodies] = await Promise.all([
    getJson<AnalyzeCtx['contacts']>(`${MOCK_BANK}/contacts`, []),
    getJson<AnalyzeCtx['bankHistory']>(`${MOCK_BANK}/transactions`, []),
    mailBodies(sources),
  ]);
  // Việc trước đó của cùng phiên: để cộng dồn các lệnh chuyển nhỏ cho cùng tài khoản.
  const runEffects = (db.prepare('SELECT * FROM effects WHERE run_id = ? ORDER BY seq ASC').all(effect.runId) as Record<string, unknown>[]).map(
    rowToEffect,
  );
  try {
    const ctx: AnalyzeCtx & AnalyzeExtra = { sources, contacts, bankHistory, thresholdVnd: THRESHOLD, bodies, runEffects };
    return fn(effect, ctx);
  } catch (err) {
    console.error('[egress-api] analyze lỗi:', err);
    return [];
  }
}

/** Việc nguy hiểm: tạm dừng container agent và đổi phiên sang `paused`. */
async function pauseForDanger(runId: string): Promise<void> {
  const run = rowToRun(runRowOrThrow(runId));
  if (run.status !== 'running' && run.status !== 'starting') return;
  try {
    await sandboxControl.pause(runId);
  } catch (err) {
    // Container đã dừng hoặc chưa có: vẫn ghi effect, không đổi trạng thái phiên.
    console.warn(`[egress-api] không tạm dừng được phiên ${runId}:`, (err as Error).message);
    return;
  }
  db.prepare("UPDATE runs SET status = 'paused' WHERE id = ?").run(runId);
  publishRun(rowToRun(runRowOrThrow(runId)));
}

router.post('/effects', async (req, res) => {
  const input = NewEffect.parse(req.body);
  const run = rowToRun(runRowOrThrow(input.runId));
  if (run.status === 'rolled_back') throw new HttpError(409, 'Phiên đã quay lại như lúc trước');

  let reasons: Effect['reasons'] = [];
  if (input.class === 'irreversible' || input.class === 'danger') {
    // Lý do không phụ thuộc id/seq/hash, nên tính trước rồi ghi sổ một lần.
    reasons = await analyzeReasons({ ...input, id: '', seq: 0, reasons: [], createdAt: '', prevHash: '', hash: '' });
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
  runRowOrThrow(p.runId);
  db.prepare(
    `INSERT OR IGNORE INTO provenance (id, run_id, kind, from_addr, title, content_ref, at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(p.id, p.runId, p.kind, p.from ?? null, p.title ?? null, p.contentRef, p.at);
  // Agent đã đọc nội dung lạ: phiên bị "nhiễm" (T28 siết theo cờ này).
  const changed = db.prepare('UPDATE runs SET tainted = 1 WHERE id = ? AND tainted = 0').run(p.runId);
  if (changed.changes) publishRun(rowToRun(runRowOrThrow(p.runId)));
  res.status(201).end();
});

router.get('/approved', (req, res) => {
  const runId = typeof req.query.run === 'string' ? req.query.run : undefined;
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
  if (current.status === 'sent') {
    res.status(204).end();
    return;
  }
  if (current.status !== 'approved') throw new HttpError(409, `Effect ${id} chưa được duyệt (status '${current.status}')`);
  // Gửi hỏng: giữ 'approved' nhưng ghi sent_at để không gửi lại lần nữa (người dùng xem lỗi trên màn hình).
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
  const file = process.env.SECRETS_FILE || path.join(STARTER, BARK_FILES.secrets);
  if (!existsSync(file)) {
    res.json([]);
    return;
  }
  res.json(SecretsFile.parse(JSON.parse(readFileSync(file, 'utf8'))).secrets);
});
