// Giải mã TLS có chọn lọc (T25): Egress đọc được nội dung HTTPS tới GitHub để biết agent định làm gì.
// - Mỗi phiên (mỗi tiến trình Egress) sinh một CA riêng. Khóa riêng của CA chỉ nằm trong bộ nhớ;
//   phần công khai ghi ra `/run/bark/ca.pem` để agent tin (NODE_EXTRA_CA_CERTS, SSL_CERT_FILE...).
// - Chỉ giải mã host trong DECRYPT_HOSTS, cổng 443. Mọi CONNECT khác vẫn bị chặn như cũ (proxy.ts).
// - Request bên trong đường hầm phải cùng host với CONNECT, rồi đi qua đúng bộ xét luật như HTTP thường.
// Không có thư viện sinh chứng chỉ trong repo (không mockttp, không openssl trong image), nên chứng chỉ
// X.509 được mã hóa DER bằng tay ở đây và ký bằng node:crypto (ECDSA P-256, SHA-256).
import { createHash, generateKeyPairSync, randomBytes, sign, X509Certificate, type KeyObject } from 'node:crypto';
import { chmodSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import type http from 'node:http';
import type { Duplex } from 'node:stream';
import path from 'node:path';
import tls from 'node:tls';
import { EGRESS_SOCKET } from '@bark/shared';
import { isModelHost, modelGatewayEnabled } from './gateway/index.js';
import { normalizeHost } from './hosts.js';
import { logInfo } from './log.js';

/** Host được giải mã. Khớp chính xác, không wildcard. */
export const DECRYPT_HOSTS = new Set(['api.github.com', 'github.com']);

// ---------- DER tối thiểu ----------

function der(tag: number, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat(parts);
  const n = body.length;
  let len: Buffer;
  if (n < 0x80) len = Buffer.from([n]);
  else {
    const bytes: number[] = [];
    for (let x = n; x > 0; x >>= 8) bytes.unshift(x & 0xff);
    len = Buffer.from([0x80 | bytes.length, ...bytes]);
  }
  return Buffer.concat([Buffer.from([tag]), len, body]);
}
const seq = (...p: Buffer[]) => der(0x30, ...p);
const set = (...p: Buffer[]) => der(0x31, ...p);
const octets = (b: Buffer) => der(0x04, b);
const bits = (b: Buffer, unused = 0) => der(0x03, Buffer.from([unused]), b);
const bool = (v: boolean) => der(0x01, Buffer.from([v ? 0xff : 0]));
const utf8 = (s: string) => der(0x0c, Buffer.from(s, 'utf8'));
const explicit = (n: number, inner: Buffer) => der(0xa0 | n, inner);

function int(b: Buffer): Buffer {
  let i = 0;
  while (i < b.length - 1 && b[i] === 0) i++;
  const v = b.subarray(i);
  return der(0x02, v[0] & 0x80 ? Buffer.concat([Buffer.from([0]), v]) : v);
}

function oid(s: string): Buffer {
  const [a, b, ...rest] = s.split('.').map(Number);
  const out = [40 * a + b];
  for (let n of rest) {
    const chunk = [n & 0x7f];
    while ((n >>= 7) > 0) chunk.unshift(0x80 | (n & 0x7f));
    out.push(...chunk);
  }
  return der(0x06, Buffer.from(out));
}

function utcTime(d: Date): Buffer {
  const p = (n: number) => String(n).padStart(2, '0');
  const s = `${p(d.getUTCFullYear() % 100)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
  return der(0x17, Buffer.from(s, 'ascii'));
}

const OID = {
  cn: '2.5.4.3',
  org: '2.5.4.10',
  ecdsaSha256: '1.2.840.10045.4.3.2',
  basicConstraints: '2.5.29.19',
  keyUsage: '2.5.29.15',
  extKeyUsage: '2.5.29.37',
  serverAuth: '1.3.6.1.5.5.7.3.1',
  subjectAltName: '2.5.29.17',
  subjectKeyId: '2.5.29.14',
  authorityKeyId: '2.5.29.35',
};

const name = (cn: string) => seq(set(seq(oid(OID.org), utf8('Bark'))), set(seq(oid(OID.cn), utf8(cn))));
const ext = (id: string, critical: boolean, value: Buffer) => seq(oid(id), ...(critical ? [bool(true)] : []), octets(value));

/** Mã định danh khóa: SHA-1 của BIT STRING khóa công khai (RFC 5280 4.2.1.2, cách 1). */
function keyId(pub: KeyObject): Buffer {
  const spki = pub.export({ type: 'spki', format: 'der' });
  return createHash('sha1').update(spki.subarray(spki.length - 65)).digest(); // P-256 không nén: 65 byte cuối
}

type Issued = { cert: X509Certificate; pem: string };

function issue(opts: {
  subject: string;
  pub: KeyObject;
  issuer: string;
  issuerKey: KeyObject;
  issuerPub: KeyObject;
  ca: boolean;
  dns?: string;
  days: number;
}): Issued {
  const now = Date.now();
  const sigAlg = seq(oid(OID.ecdsaSha256));
  const exts = opts.ca
    ? [
        ext(OID.basicConstraints, true, seq(bool(true), der(0x02, Buffer.from([0])))), // CA, pathLen 0
        ext(OID.keyUsage, true, bits(Buffer.from([0x06]), 1)), // keyCertSign, cRLSign
        ext(OID.subjectKeyId, false, octets(keyId(opts.pub))),
      ]
    : [
        ext(OID.basicConstraints, true, seq()),
        ext(OID.keyUsage, true, bits(Buffer.from([0x80]), 7)), // digitalSignature
        ext(OID.extKeyUsage, false, seq(oid(OID.serverAuth))),
        ext(OID.subjectAltName, false, seq(der(0x82, Buffer.from(opts.dns ?? opts.subject, 'ascii')))),
        ext(OID.authorityKeyId, false, seq(der(0x80, keyId(opts.issuerPub)))),
      ];
  const tbs = seq(
    explicit(0, der(0x02, Buffer.from([2]))), // v3
    int(Buffer.concat([Buffer.from([0x01]), randomBytes(15)])),
    sigAlg,
    name(opts.issuer),
    seq(utcTime(new Date(now - 24 * 3600_000)), utcTime(new Date(now + opts.days * 24 * 3600_000))),
    name(opts.subject),
    opts.pub.export({ type: 'spki', format: 'der' }),
    explicit(3, seq(...exts)),
  );
  const sig = sign('sha256', tbs, opts.issuerKey); // ECDSA: chữ ký dạng DER
  const certDer = seq(tbs, sigAlg, bits(sig));
  const b64 = certDer.toString('base64').replace(/.{64}/g, '$&\n').replace(/\n$/, '');
  const pem = `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`;
  return { cert: new X509Certificate(pem), pem };
}

// ---------- CA của phiên ----------

type Ca = { key: KeyObject; pub: KeyObject; subject: string; pem: string; cert: X509Certificate };
let ca: Ca | null = null;
const contexts = new Map<string, tls.SecureContext>();

function newKeys(): { privateKey: KeyObject; publicKey: KeyObject } {
  return generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
}

/** Sinh CA mới cho phiên (gọi một lần lúc khởi động). Trả PEM công khai. */
export function createSessionCa(runId = process.env.BARK_RUN_ID || 'r-dev'): string {
  const { privateKey, publicKey } = newKeys();
  const subject = `Bark CA phiên ${runId}`;
  const c = issue({ subject, pub: publicKey, issuer: subject, issuerKey: privateKey, issuerPub: publicKey, ca: true, days: 7 });
  ca = { key: privateKey, pub: publicKey, subject, pem: c.pem, cert: c.cert };
  contexts.clear();
  return c.pem;
}

/** Ghi phần công khai của CA ra file (mặc định `/run/bark/ca.pem`, cạnh socket). Lỗi thì ném: lỗi thì đóng. */
export function writeCaFile(file = process.env.CA_FILE || path.join(path.dirname(process.env.EGRESS_SOCKET || EGRESS_SOCKET), 'ca.pem')): string {
  const pem = ca?.pem ?? createSessionCa();
  mkdirSync(path.dirname(file), { recursive: true });
  rmSync(file, { force: true });
  writeFileSync(file, pem, { mode: 0o644 });
  chmodSync(file, 0o644); // agent (uid khác) đọc được; thư mục sticky nên agent không thay được
  logInfo(`CA của phiên: ${file} (${ca!.cert.fingerprint256.slice(0, 23)}…)`);
  return file;
}

/** Chứng chỉ cho một host, ký bằng CA của phiên. Có cache. */
export function contextFor(host: string): tls.SecureContext {
  if (!ca) createSessionCa();
  let ctx = contexts.get(host);
  if (!ctx) {
    const { privateKey, publicKey } = newKeys();
    const leaf = issue({ subject: host, dns: host, pub: publicKey, issuer: ca!.subject, issuerKey: ca!.key, issuerPub: ca!.pub, ca: false, days: 2 });
    ctx = tls.createSecureContext({
      key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
      cert: leaf.pem + ca!.pem,
      minVersion: 'TLSv1.2',
    });
    contexts.set(host, ctx);
  }
  return ctx;
}

export function caPem(): string | null {
  return ca?.pem ?? null;
}

// ---------- Đường hầm CONNECT ----------

/** Host của CONNECT mà socket TLS này thuộc về. Request bên trong phải trùng host này. */
const tunnelHost = new WeakMap<object, string>();

export function tunnelHostOf(socket: object): string | undefined {
  return tunnelHost.get(socket);
}

/** `CONNECT api.github.com:443` → có giải mã không. */
export function shouldDecrypt(target: string): boolean {
  const m = /^(.*):(\d+)$/.exec(target.trim());
  if (!m || m[2] !== '443') return false;
  const host = normalizeHost(m[1]);
  // #142: cổng mô hình bật thì giải mã cả host mô hình, để che dữ liệu trước khi gửi.
  return DECRYPT_HOSTS.has(host) || (modelGatewayEnabled() && isModelHost(host));
}

/**
 * Trả `200 Connection Established`, bọc socket bằng TLS (chứng chỉ của host) rồi đưa vào chính HTTP server,
 * để request bên trong đi qua đúng bộ xét luật như HTTP thường.
 */
export function interceptTls(server: http.Server, req: http.IncomingMessage, socket: Duplex, head: Buffer): string {
  const host = normalizeHost(req.url ?? '');
  socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
  if (head.length) socket.unshift(head);
  const secure = new tls.TLSSocket(socket, {
    isServer: true,
    secureContext: contextFor(host),
    ALPNProtocols: ['http/1.1'],
  });
  tunnelHost.set(secure, host);
  secure.on('error', () => secure.destroy()); // agent không tin CA hoặc ngắt giữa chừng: chỉ đóng đường hầm
  server.emit('connection', secure);
  return host;
}
