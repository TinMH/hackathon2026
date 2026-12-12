// Egress nói chuyện với Bark Control bằng token riêng của Egress (L0).
// Control tắt hoặc chưa có route: effect ghi ra `.bark/effects.log` (mỗi dòng một JSON), Egress không sập.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  BARK_FILES,
  Effect,
  PORTS,
  type NewEffect,
  type Provenance,
  SecretEntry,
  type SentBody,
} from '@bark/shared';

const STARTER = path.resolve(import.meta.dirname, '../..');
const CONTROL_URL = (process.env.CONTROL_URL || `http://127.0.0.1:${process.env.PORT || PORTS.control}`).replace(/\/$/, '');
const EFFECTS_LOG = process.env.EFFECTS_LOG || path.join(STARTER, '.bark', 'effects.log');
const TIMEOUT_MS = 3000;

function egressToken(): string {
  if (process.env.EGRESS_TOKEN) return process.env.EGRESS_TOKEN.trim();
  const file = path.join(STARTER, BARK_FILES.egressToken);
  return existsSync(file) ? readFileSync(file, 'utf8').trim() : '';
}

async function call(method: string, p: string, body?: unknown): Promise<Response> {
  return fetch(`${CONTROL_URL}${p}`, {
    method,
    headers: {
      authorization: `Bearer ${egressToken()}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

function appendLog(kind: string, data: unknown): void {
  try {
    mkdirSync(path.dirname(EFFECTS_LOG), { recursive: true });
    appendFileSync(EFFECTS_LOG, `${JSON.stringify({ kind, at: new Date().toISOString(), data })}\n`);
  } catch (err) {
    console.error('[egress] không ghi được effects.log:', (err as Error).message);
  }
}

let warned = false;
function warnOffline(what: string, err: unknown): void {
  if (warned) return;
  warned = true;
  console.warn(`[egress] Control (${CONTROL_URL}) chưa nhận ${what}: ${(err as Error).message ?? err}. Ghi tạm vào ${EFFECTS_LOG}`);
}

/** Gửi effect mới. Trả Effect do Control điền id, seq, hash; `null` nếu Control không nhận (đã ghi log). */
export async function postEffect(e: NewEffect): Promise<Effect | null> {
  try {
    const res = await call('POST', '/api/egress/effects', e);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return Effect.parse(await res.json());
  } catch (err) {
    warnOffline('effect', err);
    appendLog('effect', e);
    return null;
  }
}

export async function postProvenance(p: Provenance): Promise<boolean> {
  try {
    const res = await call('POST', '/api/egress/provenance', p);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return true;
  } catch (err) {
    warnOffline('provenance', err);
    appendLog('provenance', p);
    return false;
  }
}

/** Effect đã duyệt, chưa gửi (T24b hỏi mỗi giây). Lỗi thì trả rỗng: không gửi gì là an toàn. */
export async function getApproved(): Promise<Effect[]> {
  try {
    const res = await call('GET', '/api/egress/approved');
    if (!res.ok) return [];
    return Effect.array().parse(await res.json());
  } catch {
    return [];
  }
}

export async function postSent(id: string, body: SentBody): Promise<boolean> {
  try {
    const res = await call('POST', `/api/egress/effects/${encodeURIComponent(id)}/sent`, body);
    return res.ok;
  } catch {
    return false;
  }
}

/** Khóa thật. Không lấy được thì `null` (người gọi tự quyết đường dự phòng). */
export async function getSecrets(): Promise<SecretEntry[] | null> {
  try {
    const res = await call('GET', '/api/egress/secrets');
    if (!res.ok) return null;
    return SecretEntry.array().parse(await res.json());
  } catch {
    return null;
  }
}
