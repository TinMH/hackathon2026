// Gửi lại việc đã được duyệt (T24b). Egress hỏi Control mỗi giây; mỗi effect đã duyệt:
//   1. lấy đúng request đã giữ trong outbox (chỉ đọc);
//   2. kiểm sha256(body) === bodyHash, và request khớp với bản người dùng đã xem trên màn hình duyệt; sai thì KHÔNG gửi;
//   3. thay khóa giả bằng khóa thật (chỉ cho đúng host);
//   4. gửi kèm `Idempotency-Key: <effect.id>` để bấm hai lần hay Egress khởi động lại cũng chỉ chuyển tiền một lần;
//   5. báo Control `sent`.
import http from 'node:http';
import { isDeepStrictEqual } from 'node:util';
import type { Effect } from '@bark/shared';
import { getApproved, postSent } from './control-client.js';
import { normalizeHost, upstreamFor } from './hosts.js';
import { logInfo, logRequest } from './log.js';
import { bodyOf, displayBody, get, sha256 } from './outbox.js';
import type { ProxyRequest } from './proxy.js';
import { findLeaks, withRealSecrets } from './secrets.js';

const RUN_ID = process.env.BARK_RUN_ID || 'r-dev';
const TIMEOUT_MS = 15_000;

const inflight = new Set<string>(); // đang gửi: không gửi lần nữa
const done = new Set<string>(); // đã gửi trong tiến trình này (phòng khi báo `sent` cho Control bị lỗi)

/** Dựng lại request từ outbox; nếu Egress đã khởi động lại mà mất outbox thì dùng bản Control giữ (vẫn phải khớp bodyHash). */
function rebuild(e: Effect): ProxyRequest | string {
  const item = get(e.id);
  const method = item?.method ?? e.request?.method;
  const url = item?.url ?? e.request?.url;
  if (!method || !url) return 'không có request đã lưu';
  let body: Buffer;
  if (item) body = bodyOf(item);
  else {
    const b = e.request?.body;
    body = b === undefined ? Buffer.alloc(0) : Buffer.from(typeof b === 'string' ? b : JSON.stringify(b), 'utf8');
  }
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return `URL hỏng: ${url}`;
  }
  return {
    method,
    host: normalizeHost(u.host),
    path: `${u.pathname}${u.search}`,
    url,
    headers: { ...(item?.headers ?? e.request?.headers ?? {}) },
    body,
  };
}

/** Lý do không được gửi, hoặc `null` nếu an toàn. */
async function refuseReason(e: Effect, req: ProxyRequest): Promise<string | null> {
  if (e.runId !== RUN_ID) return `effect thuộc phiên khác (${e.runId})`;
  if (!e.bodyHash || sha256(req.body) !== e.bodyHash) return 'bodyHash không khớp';
  // Màn hình duyệt dựng từ e.request: thứ được gửi phải đúng thứ người dùng đã thấy.
  if (e.request) {
    if (e.request.method !== req.method || e.request.url !== req.url) return 'method/url khác bản đã duyệt';
    if (!isDeepStrictEqual(displayBody(req.body) ?? null, e.request.body ?? null)) return 'body khác bản đã duyệt';
  }
  if (!upstreamFor(req.host)) return `host ${req.host} không được phép`;
  if ((await findLeaks(req)).length) return 'có khóa đi sai host';
  return null;
}

function send(req: ProxyRequest): Promise<number> {
  const up = upstreamFor(req.host);
  if (!up) return Promise.reject(new Error('host không được phép'));
  return new Promise((resolve, reject) => {
    const out = http.request(
      {
        hostname: up.hostname,
        port: up.port,
        method: req.method,
        path: req.path,
        headers: { ...req.headers, 'content-length': String(req.body.length) },
        timeout: TIMEOUT_MS,
      },
      (res) => {
        res.resume(); // phản hồi có thể chứa khóa thật: không đọc, không ghi
        res.on('end', () => resolve(res.statusCode ?? 0));
        res.on('error', reject);
      },
    );
    out.on('timeout', () => out.destroy(new Error('timeout')));
    out.on('error', reject);
    out.end(req.body);
  });
}

async function replayOne(e: Effect): Promise<void> {
  const req = rebuild(e);
  const why = typeof req === 'string' ? req : await refuseReason(e, req);
  if (typeof req === 'string' || why) {
    done.add(e.id);
    await postSent(e.id, { ok: false, status: 0 });
    logRequest({ method: 'REPLAY', host: e.request?.url ?? '?', path: '', result: 'từ chối gửi', note: `${e.id} · ${why}` });
    return;
  }
  const real = await withRealSecrets(req);
  real.headers['idempotency-key'] = e.id;
  let status = 0;
  try {
    status = await send(real);
  } catch (err) {
    logRequest({ method: req.method, host: req.host, path: req.path, result: 'gửi lại lỗi', note: `${e.id} · ${(err as Error).message}` });
    return; // chưa gửi được: lần hỏi sau thử lại (Idempotency-Key chống trùng)
  }
  done.add(e.id);
  const ok = status >= 200 && status < 300;
  await postSent(e.id, { ok, status });
  logRequest({ method: req.method, host: req.host, path: req.path, result: `gửi lại ${status}`, note: `${e.id} · ${e.summary}` });
}

let polling = false;

export async function replayTick(): Promise<void> {
  if (polling) return;
  polling = true;
  try {
    const approved = await getApproved();
    await Promise.all(
      approved
        .filter((e) => e.runId === RUN_ID && !inflight.has(e.id) && !done.has(e.id))
        .map(async (e) => {
          inflight.add(e.id);
          try {
            await replayOne(e);
          } finally {
            inflight.delete(e.id);
          }
        }),
    );
  } finally {
    polling = false;
  }
}

/** Bắt đầu vòng hỏi `GET /api/egress/approved` mỗi giây. main.ts (T22) gọi một lần. */
export function startReplay(intervalMs = 1000): NodeJS.Timeout {
  logInfo(`gửi lại việc đã duyệt: hỏi Control mỗi ${intervalMs} ms (phiên ${RUN_ID})`);
  return setInterval(() => void replayTick().catch((err) => console.error('[egress] lỗi gửi lại:', err)), intervalMs);
}
