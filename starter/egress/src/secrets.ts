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

/** Bằng giới hạn body của proxy (`proxy.ts` MAX_BODY): body lớn hơn thì không kiểm, chặn luôn. */
const SCAN_MAX = 10 * 1024 * 1024;
/** Đoạn base64 hoặc base64url, từ 16 ký tự. Tìm ở mọi vị trí, không đòi cả chuỗi là base64 (#96). */
const B64_SEG_RE = /[A-Za-z0-9+/_-]{16,}={0,2}/g;
/** Giải tối đa 3 lớp base64 lồng nhau. */
const B64_LAYERS = 3;
/** Chỉ giải tiếp lớp sau khi bản vừa giải toàn ký tự ASCII in được (base64 lồng luôn như vậy); rác thì dừng. */
const PRINTABLE_RE = /^[\x20-\x7e\t\r\n]*$/;

/** Request không kiểm hết được (body quá lớn, JSON lồng quá sâu): coi như rò, chặn (fail-closed). */
class Uninspectable extends Error {}

/** Mọi chuỗi (giá trị và tên trường) trong một giá trị JSON. Duyệt bằng stack, không đệ quy, nên lồng sâu không tràn stack. */
function jsonStrings(root: unknown): string[] {
  const out: string[] = [];
  const stack: unknown[] = [root];
  while (stack.length) {
    const v = stack.pop();
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) for (const x of v) stack.push(x); // không dùng spread: mảng rất dài làm tràn đối số
    else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        out.push(k);
        stack.push(x);
      }
    }
  }
  return out;
}

/** Bản gốc cùng các bản đã giải %xx: giữ `+` (base64 trong query) và đổi `+` thành dấu cách (form). */
function percentVariants(s: string): Set<string> {
  const out = new Set([s]);
  for (const t of [s, s.replace(/\+/g, ' ')]) {
    try {
      out.add(decodeURIComponent(t));
    } catch {
      /* chuỗi % hỏng: bỏ qua, bản gốc vẫn được quét */
    }
  }
  return out;
}

/**
 * Giải mọi đoạn base64 trong `text`, kể cả đoạn bị xuống dòng (quét thêm bản bỏ hết khoảng trắng).
 * Mỗi đoạn thử 4 điểm bắt đầu, vì chữ thường dính liền phía trước (`tokenQkFOS1...`) làm lệch nhóm 4 ký tự.
 */
function scanBase64(text: string, visit: (s: string) => void, layer = 1): void {
  const squeezed = text.replace(/\s+/g, '');
  const variants = squeezed === text ? [text] : [text, squeezed];
  for (const v of variants) {
    for (const m of v.matchAll(B64_SEG_RE)) {
      for (let k = 0; k < 4 && m[0].length - k >= 16; k++) {
        const d = Buffer.from(m[0].slice(k), 'base64').toString('utf8'); // Node nhận cả base64url
        visit(d);
        if (layer < B64_LAYERS && PRINTABLE_RE.test(d)) scanBase64(d, visit, layer + 1);
      }
    }
  }
}

/**
 * Gọi `visit` trên mọi chỗ agent có thể giấu khóa: đường dẫn và query, header, body, chuỗi trong body JSON;
 * với mỗi chỗ có thêm bản đã giải %xx và bản giải base64 (tối đa 3 lớp).
 */
function forEachSurface(req: ProxyRequest, visit: (s: string) => void): void {
  if (req.body.length > SCAN_MAX) throw new Uninspectable();
  const bodyText = req.body.toString('utf8');
  const base = [req.path, ...Object.values(req.headers), bodyText];
  if (/^\s*[[{"]/.test(bodyText)) {
    try {
      base.push(...jsonStrings(JSON.parse(bodyText)));
    } catch (err) {
      if (!(err instanceof SyntaxError)) throw new Uninspectable();
      /* không phải JSON: body vẫn được quét như chữ */
    }
  }
  for (const s of base) {
    for (const v of percentVariants(s)) {
      visit(v);
      scanBase64(v, visit);
    }
  }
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
 * - Request không kiểm hết được (body quá lớn, JSON lồng quá sâu) → coi như rò.
 */
export async function findLeaks(req: ProxyRequest): Promise<Leak[]> {
  await ensureLoaded();
  const leaks = new Map<string, Leak>();
  let mangled = false;
  const check = (text: string) => {
    for (const m of text.matchAll(FAKE_RE)) {
      const name = m[1];
      const entry = entryFor(name);
      if (!entry || !entry.hosts.includes(req.host)) leaks.set(name, { name, friendly: friendlyName(name) });
    }
    if (FAKE_PREFIX_RE.test(text) && !FAKE_ONE_RE.test(text) && !real.some((s) => s.hosts.includes(req.host))) {
      mangled = true;
    }
    for (const s of real) {
      if (s.value.length >= 8 && text.includes(s.value) && !s.hosts.includes(req.host)) {
        leaks.set(s.name, { name: s.name, friendly: friendlyName(s.name) });
      }
    }
  };
  try {
    forEachSurface(req, check);
  } catch (err) {
    if (!(err instanceof Uninspectable)) throw err;
    leaks.set('?', { name: '?', friendly: 'dữ liệu Bark không kiểm được' });
  }
  // Mẩu khóa bị cắt chỉ báo khi không tìm ra khóa nào có tên: base64 xuống dòng giải từng dòng
  // cũng ra mẩu cắt dở của chính khóa đã bắt được, không nên báo thừa "một khóa".
  if (mangled && !leaks.size) leaks.set('?', { name: '?', friendly: 'một khóa' });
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
