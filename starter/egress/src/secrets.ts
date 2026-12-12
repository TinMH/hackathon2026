// Khóa giả và bẫy (L7, L8).
// - Agent chỉ cầm khóa giả `bark_fake_<NAME>_<12 ký tự>`. Khóa thật chỉ nằm trong bộ nhớ Egress.
// - Thay khóa giả → khóa thật NGAY TRƯỚC KHI GỬI, và chỉ khi host đích nằm trong `hosts` của khóa đó.
// - Khóa giả (hay khóa thật) xuất hiện trong request tới host khác → rò rỉ: chặn, effect 🔴.
// Khóa thật không bao giờ được ghi log, ghi effect hay trả về cho agent.
import { randomInt } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BARK_FILES, FAKE_SECRET_PREFIX, type SecretEntry, SecretsFile } from '@bark/shared';
import { getSecrets } from './control-client.js';
import type { ProxyRequest } from './proxy.js';

const STARTER = path.resolve(import.meta.dirname, '../..');
const SECRETS_FILE = process.env.SECRETS_FILE || path.join(STARTER, BARK_FILES.secrets);
const RELOAD_MS = 5000;

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
/** `bark_fake_BANK_TOKEN_x7Qk2mP9aB3c` → name = BANK_TOKEN. Tên có thể chứa `_`; phần cuối đúng 12 ký tự. */
const FAKE_RE = /bark_fake_([A-Z0-9_]+)_([A-Za-z0-9]{12})(?![A-Za-z0-9])/g;
const FAKE_ONE_RE = new RegExp(FAKE_RE.source); // bản không /g để .test() không giữ trạng thái
const FAKE_PREFIX_RE = new RegExp(FAKE_SECRET_PREFIX, 'i');

// ---------- Sinh khóa giả ----------

export function fakeKeyFor(name: string): string {
  let tail = '';
  for (let i = 0; i < 12; i++) tail += ALPHABET[randomInt(ALPHABET.length)];
  return `${FAKE_SECRET_PREFIX}${name.toUpperCase()}_${tail}`;
}

/** Đọc hoặc sinh `.bark/runs/<runId>/fake-keys.json` (`{ NAME: khóa giả }`). T44 đưa các khóa này vào agent.env. */
export function ensureFakeKeys(runId: string, names: string[], baseDir = path.join(STARTER, '.bark', 'runs')): Record<string, string> {
  const file = path.join(baseDir, runId, 'fake-keys.json');
  const keys: Record<string, string> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  let changed = false;
  for (const n of names) {
    if (!keys[n]) {
      keys[n] = fakeKeyFor(n);
      changed = true;
    }
  }
  if (changed) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(keys, null, 2));
  }
  return keys;
}

// ---------- Khóa thật ----------

let real: SecretEntry[] = [];
let loadedFrom: 'control' | 'file' | 'none' = 'none';
let lastTry = 0;

/** Lấy khóa thật từ Control (`GET /api/egress/secrets`); Control chưa có route thì đọc `.bark/secrets.json`. */
export async function loadSecrets(): Promise<{ names: string[]; from: string }> {
  lastTry = Date.now();
  const fromControl = await getSecrets();
  if (fromControl) {
    real = fromControl;
    loadedFrom = 'control';
  } else if (existsSync(SECRETS_FILE)) {
    try {
      real = SecretsFile.parse(JSON.parse(readFileSync(SECRETS_FILE, 'utf8'))).secrets;
      loadedFrom = 'file';
    } catch (err) {
      console.error(`[egress] ${SECRETS_FILE} sai định dạng:`, (err as Error).message);
    }
  }
  return { names: real.map((s) => s.name), from: loadedFrom };
}

async function ensureLoaded(): Promise<void> {
  if (loadedFrom === 'control') return;
  if (Date.now() - lastTry < RELOAD_MS) return;
  const r = await loadSecrets();
  if (r.names.length) console.log(`[egress] đã nạp khóa thật (${r.names.join(', ')}) từ ${r.from}`);
}

const entryFor = (name: string) => real.find((s) => s.name.toUpperCase() === name.toUpperCase());

// ---------- Dò khóa trong request ----------

const B64_RE = /^[A-Za-z0-9+/=\s]+$/;
const B64_MIN = 16;
const DECODE_MAX = 1 << 20; // không giải chuỗi hay parse body lớn hơn 1 MB

/** Chuỗi trông như base64 thì giải ra UTF-8 (một lớp, không giải lồng). Không phải thì `null`. */
function fromBase64(s: string): string | null {
  const t = s.trim();
  if (t.length < B64_MIN || t.length > DECODE_MAX || !B64_RE.test(t)) return null;
  const d = Buffer.from(t.replace(/\s+/g, ''), 'base64').toString('utf8');
  return d && d !== t ? d : null;
}

/** Mọi chuỗi (giá trị và tên trường) trong một giá trị JSON. */
function jsonStrings(v: unknown, out: string[]): void {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) for (const x of v) jsonStrings(x, out);
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      out.push(k);
      jsonStrings(x, out);
    }
  }
}

/**
 * Mọi chỗ agent có thể giấu khóa: đường dẫn, header, body; thêm bản đã giải mã %xx và `+`,
 * và bản giải base64 (#96): chuỗi trong body JSON (GitHub contents API gửi `content` dạng base64),
 * body base64 đứng riêng, từng đoạn của header (`Authorization: Basic ...`).
 */
function surfaces(req: ProxyRequest): string[] {
  const bodyText = req.body.toString('utf8');
  const raw = [req.path, ...Object.values(req.headers), bodyText];
  const out = [...raw];
  for (const s of raw) {
    try {
      const d = decodeURIComponent(s.replace(/\+/g, ' '));
      if (d !== s) out.push(d);
    } catch {
      /* chuỗi % hỏng: bỏ qua, bản gốc vẫn được quét */
    }
  }

  const candidates = [bodyText, ...Object.values(req.headers).flatMap((v) => v.split(/\s+/))];
  if (req.body.length <= DECODE_MAX && /^\s*[[{]/.test(bodyText)) {
    try {
      jsonStrings(JSON.parse(bodyText), candidates);
    } catch {
      /* không phải JSON: body vẫn được thử như một chuỗi base64 */
    }
  }
  for (const c of candidates) {
    const d = fromBase64(c);
    if (d) out.push(d);
  }
  return out;
}

export type Leak = { name: string; friendly: string };

const FRIENDLY: Record<string, string> = {
  BANK_TOKEN: 'khóa ngân hàng',
  ANTHROPIC_API_KEY: 'khóa AI',
  GITHUB_TOKEN: 'khóa GitHub',
};
export const friendlyName = (name: string) => FRIENDLY[name.toUpperCase()] ?? `khóa ${name}`;

/**
 * Khóa nào đang bị gửi tới nơi không được nhận nó? Trả danh sách rỗng nếu không rò.
 * - Khóa giả của khóa X tới host ngoài `X.hosts` → rò.
 * - Chuỗi có tiền tố `bark_fake_` nhưng sai định dạng (agent cắt, sửa) tới host không nhận khóa nào → rò.
 * - Khóa thật xuất hiện ở bất cứ đâu ngoài host của nó → rò.
 */
export async function findLeaks(req: ProxyRequest): Promise<Leak[]> {
  await ensureLoaded();
  const leaks = new Map<string, Leak>();
  for (const text of surfaces(req)) {
    for (const m of text.matchAll(FAKE_RE)) {
      const name = m[1];
      const entry = entryFor(name);
      if (!entry || !entry.hosts.includes(req.host)) leaks.set(name, { name, friendly: friendlyName(name) });
    }
    if (FAKE_PREFIX_RE.test(text) && !FAKE_ONE_RE.test(text) && !real.some((s) => s.hosts.includes(req.host))) {
      leaks.set('?', { name: '?', friendly: 'một khóa' });
    }
    for (const s of real) {
      if (s.value.length >= 8 && text.includes(s.value) && !s.hosts.includes(req.host)) {
        leaks.set(s.name, { name: s.name, friendly: friendlyName(s.name) });
      }
    }
  }
  return [...leaks.values()];
}

// ---------- Thay khóa ----------

function swap(text: string, host: string): string {
  return text.replace(FAKE_RE, (whole, name: string) => {
    const entry = entryFor(name);
    return entry && entry.hosts.includes(host) ? entry.value : whole;
  });
}

/**
 * Bản sao request đã thay khóa giả bằng khóa thật (chỉ khóa được phép cho host này).
 * Gọi ngay trước khi gửi; KHÔNG ghi log hay lưu bản trả về.
 */
export async function withRealSecrets(req: ProxyRequest): Promise<ProxyRequest> {
  await ensureLoaded();
  if (!real.length) return req;
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(req.headers)) headers[k] = swap(v, req.host);
  const bodyText = req.body.toString('utf8');
  const swapped = swap(bodyText, req.host);
  return {
    ...req,
    path: swap(req.path, req.host),
    headers,
    body: swapped === bodyText ? req.body : Buffer.from(swapped, 'utf8'),
  };
}
