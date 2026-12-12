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

export const GENESIS_HASH = '0'.repeat(64);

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
  sourceIds: string[];
  createdAt: string;
  prevHash: string;
};

/** Compute SHA-256 hash over immutable effect fields (excluding mutable status/reasons/sent_*). */
export function computeEffectHash(fields: HashableEffectFields): string {
  const payload = canonicalize({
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
    sourceIds: fields.sourceIds,
    createdAt: fields.createdAt,
    prevHash: fields.prevHash,
  });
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

/** Verify sequence continuity and SHA-256 hash chain for a run's ledger. */
export function verifyRunLedger(runId: string): boolean {
  const rows = db
    .prepare('SELECT * FROM effects WHERE run_id = ? ORDER BY seq ASC')
    .all(runId) as Record<string, unknown>[];

  let expectedPrevHash = GENESIS_HASH;
  for (let i = 0; i < rows.length; i++) {
    const effect = rowToEffect(rows[i]);
    if (effect.seq !== i + 1) return false;
    if (effect.prevHash !== expectedPrevHash) return false;
    const recomputed = computeEffectHash({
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
      sourceIds: effect.sourceIds,
      createdAt: effect.createdAt,
      prevHash: effect.prevHash,
    });
    if (effect.hash !== recomputed) return false;
    expectedPrevHash = effect.hash;
  }
  return true;
}
