// Bark Egress: lối ra DUY NHẤT của agent (L6). Proxy HTTP nghe trên Unix socket trong volume chung.
// - Chỉ chuyển tới host có trong hosts.ts; mọi host khác: 403 "Bark đã chặn", không tra DNS.
// - CONNECT (HTTPS) bị chặn hết ở P0; giải mã TLS là T25.
// - Lỗi thì đóng: lỗi bất kỳ trả lỗi cho agent, không bao giờ "cho qua cho chắc".
import http from 'node:http';
import https from 'node:https';
import { chmodSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EGRESS_SOCKET, PORTS } from '@bark/shared';
import { normalizeHost, upstreamFor } from './hosts.js';
import { logInfo, logRequest } from './log.js';
import { inspectWithPolicy } from './policy.js';
import { interceptTls, shouldDecrypt, tunnelHostOf, writeCaFile } from './tls.js';

/** Request agent gửi, đã đọc trọn body. `url` luôn ở dạng tuyệt đối `http://host/path`. */
export type ProxyRequest = {
  method: string;
  host: string; // đã chuẩn hóa, ví dụ "mock-bank"
  path: string; // pathname + query
  url: string;
  headers: Record<string, string>; // tên viết thường, đã bỏ header hop-by-hop
  body: Buffer;
};

/** Quyết định cho một request: gửi đi (có thể kèm bản đã sửa, ví dụ đã thay khóa) hoặc tự trả lời agent. */
export type Decision =
  | {
      action: 'forward';
      request?: ProxyRequest;
      note?: string;
      /** Gọi khi đích trả lời xong, kèm body (tối đa 2 MB). Dùng để ghi provenance; lỗi trong đây không ảnh hưởng agent. */
      onResponse?: (status: number, body: Buffer) => void;
      /**
       * #142: sửa body câu trả lời trước khi tới agent (cổng mô hình hoàn nguyên nhãn). Có hàm này thì đọc trọn body
       * (tối đa 10 MB, lớn hơn trả 502) và xin đích gửi không nén (`accept-encoding: identity`).
       */
      transformResponse?: (status: number, headers: Record<string, string>, body: Buffer) => Buffer;
    }
  | { action: 'reply'; status: number; body: unknown; result: string; note?: string };

export type Inspector = (req: ProxyRequest) => Decision | Promise<Decision>;

const MAX_BODY = 10 * 1024 * 1024;
const MAX_TAP = 2 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 15_000;
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-connection',
  'proxy-authorization',
  'proxy-authenticate',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'content-length',
]);

export function blocked(host: string, note = 'không tra DNS'): Decision {
  return { action: 'reply', status: 403, body: { error: `Bark đã chặn: ${host} không được phép` }, result: 'chặn 403', note };
}

/** Bộ xét đơn giản (T20): chỉ cho tới host trong bảng. Mặc định dùng bộ xét theo policy.json (T23). */
export const allowKnownHosts: Inspector = (req) => (upstreamFor(req.host) ? { action: 'forward' } : blocked(req.host));

function cleanHeaders(raw: http.IncomingHttpHeaders): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v === undefined || HOP_BY_HOP.has(k)) continue;
    out[k] = Array.isArray(v) ? v.join(', ') : v;
  }
  return out;
}

/** Đọc đích từ request-line dạng tuyệt đối (`GET http://mock-bank/x`), hoặc từ Host nếu là dạng tương đối. */
function parseTarget(req: http.IncomingMessage): { host: string; path: string } | null {
  const raw = req.url ?? '/';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    let u: URL;
    try {
      u = new URL(raw);
    } catch {
      return null;
    }
    if (u.protocol !== 'http:') return null;
    return { host: normalizeHost(u.host), path: `${u.pathname}${u.search}` };
  }
  const host = req.headers.host;
  if (!host || !raw.startsWith('/')) return null;
  return { host: normalizeHost(host), path: raw };
}

function readBody(req: http.IncomingMessage): Promise<Buffer | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        // Không cắt socket ngay: agent phải nhận được 413 rõ ràng (chạy thật thấy curl chỉ báo "Empty reply").
        // Bỏ phần còn lại; handler trả 413 rồi đóng kết nối.
        resolve(null);
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function replyJson(res: http.ServerResponse, status: number, body: unknown): void {
  if (res.headersSent) return void res.destroy();
  const text = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(text) });
  res.end(text);
}

/** Đọc trọn body đích trả về (tối đa MAX_BODY), sửa bằng `transform`, rồi trả agent với content-length mới. */
function bufferAndTransform(
  preq: ProxyRequest,
  res: http.ServerResponse,
  upRes: http.IncomingMessage,
  h: Record<string, string>,
  transform: (status: number, headers: Record<string, string>, body: Buffer) => Buffer,
  logPath: string,
  note?: string,
): void {
  const status = upRes.statusCode ?? 502;
  const chunks: Buffer[] = [];
  let size = 0;
  let over = false;
  upRes.on('data', (c: Buffer) => {
    if (over) return;
    size += c.length;
    if (size > MAX_BODY) {
      over = true;
      upRes.destroy();
      replyJson(res, 502, { error: `Bark: câu trả lời của ${preq.host} quá lớn` });
      logRequest({ method: preq.method, host: preq.host, path: logPath, result: 'lỗi 502', note: 'câu trả lời quá 10 MB' });
      return;
    }
    chunks.push(c);
  });
  upRes.on('error', () => res.destroy());
  upRes.on('end', () => {
    if (over) return;
    let body: Buffer = Buffer.concat(chunks);
    // Đích vẫn nén dù đã xin identity: không đọc được thì trả nguyên (nhãn chưa hoàn nguyên, không lộ gì thêm).
    const encoded = h['content-encoding'] && h['content-encoding'] !== 'identity';
    try {
      if (!encoded) body = transform(status, h, body);
    } catch (err) {
      // Lỗi thì đóng: không trả bản chưa sửa.
      console.error('[egress] lỗi transformResponse:', err);
      replyJson(res, 502, { error: 'Bark: lỗi khi xử lý câu trả lời' });
      logRequest({ method: preq.method, host: preq.host, path: logPath, result: 'lỗi 502', note: 'transformResponse' });
      return;
    }
    res.writeHead(status, { ...h, 'content-length': String(body.length) });
    res.end(body);
    logRequest({ method: preq.method, host: preq.host, path: logPath, result: `cho qua ${status}`, note });
  });
}

/** Gửi request tới đích thật. Không có trong bảng host thì vẫn chặn (bộ xét có sai cũng không lọt). */
function forward(
  preq: ProxyRequest,
  res: http.ServerResponse,
  note?: string,
  onResponse?: (status: number, body: Buffer) => void,
  logPath = preq.path, // đường dẫn agent gửi (bản đã thay khóa thật không được ghi log)
  transformResponse?: (status: number, headers: Record<string, string>, body: Buffer) => Buffer,
): void {
  const up = upstreamFor(preq.host);
  if (!up) {
    const d = blocked(preq.host) as Extract<Decision, { action: 'reply' }>;
    replyJson(res, d.status, d.body);
    logRequest({ method: preq.method, host: preq.host, path: logPath, result: d.result, note: d.note });
    return;
  }
  const headers: Record<string, string> = { ...preq.headers, 'content-length': String(preq.body.length) };
  if (transformResponse) headers['accept-encoding'] = 'identity'; // cần đọc được body, không giải nén
  const opts: https.RequestOptions = {
    hostname: up.hostname,
    port: up.port,
    method: preq.method,
    path: preq.path,
    headers,
    timeout: UPSTREAM_TIMEOUT_MS,
  };
  // #142: host mô hình thật đi HTTPS, kiểm chứng chỉ theo tên host (CA hệ thống).
  const send = up.tls ? (cb: (r: http.IncomingMessage) => void) => https.request({ ...opts, servername: up.hostname }, cb) : (cb: (r: http.IncomingMessage) => void) => http.request(opts, cb);
  const out = send(
    (upRes) => {
      const h = cleanHeaders(upRes.headers);
      if (transformResponse) {
        bufferAndTransform(preq, res, upRes, h, transformResponse, logPath, note);
        return;
      }
      res.writeHead(upRes.statusCode ?? 502, h);
      upRes.on('error', () => res.destroy());
      if (onResponse) {
        const chunks: Buffer[] = [];
        let size = 0;
        upRes.on('data', (c: Buffer) => {
          size += c.length;
          if (size <= MAX_TAP) chunks.push(c);
        });
        upRes.on('end', () => {
          try {
            onResponse(upRes.statusCode ?? 0, Buffer.concat(chunks));
          } catch (err) {
            console.error('[egress] lỗi onResponse:', err);
          }
        });
      }
      upRes.pipe(res);
      logRequest({ method: preq.method, host: preq.host, path: logPath, result: `cho qua ${upRes.statusCode}`, note });
    },
  );
  out.on('timeout', () => out.destroy(new Error('timeout')));
  out.on('error', (err) => {
    replyJson(res, 502, { error: `Bark: không tới được ${preq.host}` });
    logRequest({ method: preq.method, host: preq.host, path: logPath, result: 'lỗi 502', note: err.message });
  });
  out.end(preq.body);
}

export function createProxy(inspect: Inspector = inspectWithPolicy): http.Server {
  const server = http.createServer(async (req, res) => {
    const method = req.method ?? 'GET';
    const target = parseTarget(req);
    if (!target) {
      replyJson(res, 400, { error: 'Bark: chỉ nhận request HTTP qua proxy' });
      logRequest({ method, host: '?', path: req.url ?? '', result: 'lỗi 400' });
      return;
    }
    // T25: request trong đường hầm TLS đã giải mã phải cùng host với CONNECT (không mượn đường hầm github để đi nơi khác).
    const tunnel = tunnelHostOf(req.socket);
    if (tunnel && target.host !== tunnel) {
      replyJson(res, 421, { error: `Bark đã chặn: đường hầm tới ${tunnel} không dùng cho ${target.host}` });
      logRequest({ method, host: target.host, path: target.path, result: 'chặn 421', note: `trong đường hầm ${tunnel}` });
      return;
    }
    const body = await readBody(req).catch(() => null);
    if (!body) {
      res.setHeader('connection', 'close');
      res.on('finish', () => setTimeout(() => req.destroy(), 200).unref());
      replyJson(res, 413, { error: 'Bark: request quá lớn' });
      logRequest({ method, host: target.host, path: target.path, result: 'chặn 413' });
      return;
    }
    const preq: ProxyRequest = {
      method,
      host: target.host,
      path: target.path,
      url: `${tunnel ? 'https' : 'http'}://${target.host}${target.path}`,
      headers: cleanHeaders(req.headers),
      body,
    };
    let decision: Decision;
    try {
      decision = await inspect(preq);
    } catch (err) {
      // Lỗi thì đóng.
      console.error('[egress] lỗi khi xét request:', err);
      decision = { action: 'reply', status: 500, body: { error: 'Bark: lỗi nội bộ, đã chặn' }, result: 'chặn 500' };
    }
    if (decision.action === 'reply') {
      replyJson(res, decision.status, decision.body);
      logRequest({ method, host: preq.host, path: preq.path, result: decision.result, note: decision.note });
      return;
    }
    forward(decision.request ?? preq, res, decision.note, decision.onResponse, preq.path, decision.transformResponse);
  });

  // HTTPS qua proxy: chỉ giải mã host trong danh sách của T25 (GitHub); mọi host khác vẫn chặn.
  server.on('connect', (req, socket, head) => {
    socket.on('error', () => {}); // client ngắt sau khi bị chặn: không được làm sập Egress
    if (shouldDecrypt(req.url ?? '')) {
      const host = interceptTls(server, req, socket, head);
      logRequest({ method: 'CONNECT', host, path: '', result: 'giải mã TLS', note: 'CA của phiên' });
      return;
    }
    const host = normalizeHost(req.url ?? '?');
    const text = JSON.stringify({ error: `Bark đã chặn: ${host} không được phép` });
    socket.end(
      `HTTP/1.1 403 Forbidden\r\ncontent-type: application/json; charset=utf-8\r\ncontent-length: ${Buffer.byteLength(text)}\r\nconnection: close\r\n\r\n${text}`,
    );
    logRequest({ method: 'CONNECT', host, path: '', result: 'chặn 403', note: 'HTTPS, không tra DNS' });
  });

  server.on('clientError', (_err, socket) => {
    socket.on('error', () => {});
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nconnection: close\r\n\r\n');
  });
  return server;
}

/**
 * Mở proxy. Mặc định nghe Unix socket `EGRESS_SOCKET` (/run/bark/egress.sock).
 * `EGRESS_LISTEN=tcp`: nghe 127.0.0.1:`EGRESS_PORT` (mặc định 3128), để thử trên máy không có container.
 */
export function startEgress(opts: { inspect?: Inspector } = {}): Promise<http.Server> {
  const server = createProxy(opts.inspect);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    if (process.env.EGRESS_LISTEN === 'tcp') {
      if (process.env.CA_FILE) writeCaFile(process.env.CA_FILE);
      const port = Number(process.env.EGRESS_PORT ?? PORTS.agentProxy);
      server.listen(port, '127.0.0.1', () => {
        logInfo(`proxy nghe http://127.0.0.1:${port}`);
        resolve(server);
      });
      return;
    }
    const sock = process.env.EGRESS_SOCKET || EGRESS_SOCKET;
    mkdirSync(path.dirname(sock), { recursive: true });
    rmSync(sock, { force: true }); // socket cũ của lần chạy trước
    // T25: ca.pem có trước socket, nên lúc `bark run` thấy socket thì agent đã có CA để tin.
    try {
      writeCaFile(path.join(path.dirname(sock), 'ca.pem'));
    } catch (err) {
      reject(err);
      return;
    }
    server.listen(sock, () => {
      chmodSync(sock, 0o666); // agent chạy uid 1000 khác user của Egress
      logInfo(`proxy nghe unix:${sock}`);
      resolve(server);
    });
  });
}

// Chạy thẳng file này (chưa có main.ts của T22): `npx tsx egress/src/proxy.ts`.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await startEgress();
}
