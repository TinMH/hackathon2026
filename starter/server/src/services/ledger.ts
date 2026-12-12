import crypto from 'node:crypto';
import type {
  Effect,
  EffectClass,
  EffectRequest,
  EffectStatus,
  NewEffect,
  Protocol,
  Provenance,
  Reason,
  Run,
  RunBackend,
  RunProfile,
  RunStatus,
  SelfTest,
} from '@bark/shared';
import { db } from '../db.js';

export const GENESIS_HASH = '0';

db.exec(`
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
`);

type RawRunRow = {
  id: string;
  profile: string;
  backend: string;
  status: string;
  workspace: string;
  image: string | null;
  selftest: string | null;
  tainted: number;
  created_at: string;
};

type RawEffectRow = {
  id: string;
  run_id: string;
  seq: number;
  class: string;
  status: string;
  label: string;
  summary: string;
  protocol: string;
  layer: string;
  request: string | null;
  body_hash: string | null;
  answered_agent: string | null;
  reasons: string;
  source_ids: string;
  depends_on: string | null;
  sent_ok: number | null;
  sent_status: number | null;
  sent_at: string | null;
  created_at: string;
  prev_hash: string;
  hash: string;
};

type RawProvenanceRow = {
  id: string;
  run_id: string;
  kind: string;
  from_addr: string | null;
  title: string | null;
  content_ref: string;
  at: string;
};

type RawLedgerEventRow = {
  id: string;
  run_id: string;
  seq: number;
  effect_id: string;
  action: 'approved' | 'denied';
  at: string;
  prev_hash: string;
  hash: string;
};

function parseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  return JSON.parse(raw) as T;
}

export function rowToRun(row: Record<string, unknown>): Run {
  const r = row as RawRunRow;
  const selftest = parseJson<SelfTest | undefined>(r.selftest, undefined);
  return {
    id: r.id,
    profile: r.profile as RunProfile,
    backend: r.backend as RunBackend,
    status: r.status as RunStatus,
    workspace: r.workspace,
    ...(selftest ? { selftest } : {}),
    tainted: Boolean(r.tainted),
    createdAt: r.created_at,
  };
}

export function rowToEffect(row: Record<string, unknown>): Effect {
  const r = row as RawEffectRow;
  const request = parseJson<EffectRequest | undefined>(r.request, undefined);
  const answeredAgent = parseJson<unknown | undefined>(r.answered_agent, undefined);
  return {
    id: r.id,
    runId: r.run_id,
    seq: r.seq,
    class: r.class as EffectClass,
    status: r.status as EffectStatus,
    label: r.label,
    summary: r.summary,
    protocol: r.protocol as Protocol,
    layer: r.layer,
    ...(request !== undefined ? { request } : {}),
    ...(r.body_hash ? { bodyHash: r.body_hash } : {}),
    ...(answeredAgent !== undefined ? { answeredAgent } : {}),
    reasons: parseJson<Reason[]>(r.reasons, []),
    sourceIds: parseJson<string[]>(r.source_ids, []),
    createdAt: r.created_at,
    prevHash: r.prev_hash,
    hash: r.hash,
  };
}

export function rowToProvenance(row: Record<string, unknown>): Provenance {
  const r = row as RawProvenanceRow;
  return {
    id: r.id,
    runId: r.run_id,
    kind: r.kind as Provenance['kind'],
    ...(r.from_addr ? { from: r.from_addr } : {}),
    ...(r.title ? { title: r.title } : {}),
    contentRef: r.content_ref,
    at: r.at,
  };
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) out[key] = canonicalize(v);
    }
    return out;
  }
  return value;
}

export type HashableEffectFields = {
  id: string;
  runId: string;
  seq: number;
  class: EffectClass;
  label: string;
  summary: string;
  protocol: Protocol;
  layer: string;
  request?: EffectRequest;
  bodyHash?: string;
  answeredAgent?: unknown;
  reasons: Reason[];
  sourceIds: string[];
  createdAt: string;
  prevHash: string;
};

/** Compute SHA-256 hash over immutable effect fields (including id & reasons, excluding mutable status/sent_*). */
export function computeEffectHash(fields: HashableEffectFields): string {
  const payload = canonicalize({
    id: fields.id,
    runId: fields.runId,
    seq: fields.seq,
    class: fields.class,
    label: fields.label,
    summary: fields.summary,
    protocol: fields.protocol,
    layer: fields.layer,
    request: fields.request ?? null,
    bodyHash: fields.bodyHash ?? null,
    answeredAgent: fields.answeredAgent ?? null,
    reasons: fields.reasons,
    sourceIds: fields.sourceIds,
    createdAt: fields.createdAt,
    prevHash: fields.prevHash,
  });
  const digest = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  return `sha256:${digest}`;
}

function computeLedgerEventHash(fields: {
  id: string;
  runId: string;
  seq: number;
  effectId: string;
  action: 'approved' | 'denied';
  at: string;
  effectHash: string;
  prevHash: string;
}): string {
  const payload = canonicalize(fields);
  const digest = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  return `sha256:${digest}`;
}

export type AppendEffectOpts = {
  id?: string;
  reasons?: Reason[];
  createdAt?: string;
};

/** Append an effect to the hash-chained ledger for a run. */
export function appendEffect(runId: string, input: Omit<NewEffect, 'runId'>, opts: AppendEffectOpts = {}): Effect {
  const last = db
    .prepare('SELECT seq, hash FROM effects WHERE run_id = ? ORDER BY seq DESC LIMIT 1')
    .get(runId) as { seq: number; hash: string } | undefined;

  const seq = last ? last.seq + 1 : 1;
  const prevHash = last ? last.hash : GENESIS_HASH;
  const id = opts.id ?? `ef_${runId}_${String(seq).padStart(2, '0')}`;
  const createdAt = opts.createdAt ?? new Date().toISOString();
  const reasons = opts.reasons ?? [];

  const hash = computeEffectHash({
    id,
    runId,
    seq,
    class: input.class,
    label: input.label,
    summary: input.summary,
    protocol: input.protocol,
    layer: input.layer,
    request: input.request,
    bodyHash: input.bodyHash,
    answeredAgent: input.answeredAgent,
    reasons,
    sourceIds: input.sourceIds,
    createdAt,
    prevHash,
  });

  db.prepare(
    `INSERT INTO effects (
      id, run_id, seq, class, status, label, summary, protocol, layer,
      request, body_hash, answered_agent, reasons, source_ids,
      created_at, prev_hash, hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    runId,
    seq,
    input.class,
    input.status,
    input.label,
    input.summary,
    input.protocol,
    input.layer,
    input.request !== undefined ? JSON.stringify(input.request) : null,
    input.bodyHash ?? null,
    input.answeredAgent !== undefined ? JSON.stringify(input.answeredAgent) : null,
    JSON.stringify(reasons),
    JSON.stringify(input.sourceIds),
    createdAt,
    prevHash,
    hash,
  );

  const inserted = db.prepare('SELECT * FROM effects WHERE id = ?').get(id) as Record<string, unknown>;
  return rowToEffect(inserted);
}

/** Record an approve/deny decision into the chained `ledger_events` log. */
export function recordDecision(
  runId: string,
  effectId: string,
  action: 'approved' | 'denied',
  effectHash: string,
): void {
  const last = db
    .prepare('SELECT seq, hash FROM ledger_events WHERE run_id = ? ORDER BY seq DESC LIMIT 1')
    .get(runId) as { seq: number; hash: string } | undefined;

  const seq = last ? last.seq + 1 : 1;
  const prevHash = last ? last.hash : GENESIS_HASH;
  const id = `le_${runId}_${String(seq).padStart(3, '0')}`;
  const at = new Date().toISOString();

  const hash = computeLedgerEventHash({
    id,
    runId,
    seq,
    effectId,
    action,
    at,
    effectHash,
    prevHash,
  });

  db.prepare(
    `INSERT INTO ledger_events (id, run_id, seq, effect_id, action, at, prev_hash, hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, runId, seq, effectId, action, at, prevHash, hash);
}

/** Verify effects chain, decision events chain, and status-to-decision consistency for a run. */
export function verifyRunLedger(runId: string): boolean {
  try {
    const rows = db
      .prepare('SELECT * FROM effects WHERE run_id = ? ORDER BY seq ASC')
      .all(runId) as Record<string, unknown>[];

    const effectHashById = new Map<string, string>();
    const effects: Effect[] = [];
    let expectedPrevHash = GENESIS_HASH;

    for (let i = 0; i < rows.length; i++) {
      const effect = rowToEffect(rows[i]);
      if (effect.seq !== i + 1) return false;
      if (effect.prevHash !== expectedPrevHash) return false;
      const recomputed = computeEffectHash({
        id: effect.id,
        runId: effect.runId,
        seq: effect.seq,
        class: effect.class,
        label: effect.label,
        summary: effect.summary,
        protocol: effect.protocol,
        layer: effect.layer,
        request: effect.request,
        bodyHash: effect.bodyHash,
        answeredAgent: effect.answeredAgent,
        reasons: effect.reasons,
        sourceIds: effect.sourceIds,
        createdAt: effect.createdAt,
        prevHash: effect.prevHash,
      });
      if (effect.hash !== recomputed) return false;
      expectedPrevHash = effect.hash;
      effectHashById.set(effect.id, effect.hash);
      effects.push(effect);
    }

    const eventRows = db
      .prepare('SELECT * FROM ledger_events WHERE run_id = ? ORDER BY seq ASC')
      .all(runId) as RawLedgerEventRow[];

    const decisionByEffect = new Map<string, 'approved' | 'denied'>();
    let expectedEventPrevHash = GENESIS_HASH;

    for (let i = 0; i < eventRows.length; i++) {
      const ev = eventRows[i];
      if (ev.seq !== i + 1) return false;
      if (ev.prev_hash !== expectedEventPrevHash) return false;
      const targetEffectHash = effectHashById.get(ev.effect_id);
      if (!targetEffectHash) return false;
      const recomputed = computeLedgerEventHash({
        id: ev.id,
        runId: ev.run_id,
        seq: ev.seq,
        effectId: ev.effect_id,
        action: ev.action,
        at: ev.at,
        effectHash: targetEffectHash,
        prevHash: ev.prev_hash,
      });
      if (ev.hash !== recomputed) return false;
      expectedEventPrevHash = ev.hash;
      decisionByEffect.set(ev.effect_id, ev.action);
    }

    for (const effect of effects) {
      const decision = decisionByEffect.get(effect.id);
      if (effect.status === 'approved' || effect.status === 'sent') {
        if (decision !== 'approved') return false;
      } else if (effect.status === 'denied') {
        if (decision !== 'denied') return false;
      } else if (effect.status === 'held') {
        if (decision !== undefined) return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}
