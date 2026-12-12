// Khóa giả và bẫy (L7, L8).
// - Agent chỉ cầm khóa giả `bark_fake_<NAME>_<12 ký tự>`. Khóa thật chỉ nằm trong bộ nhớ Egress.
// - Thay khóa giả → khóa thật NGAY TRƯỚC KHI GỬI, và chỉ khi host đích nằm trong `hosts` của khóa đó.
// - Khóa giả (hay khóa thật) xuất hiện trong request tới host khác → rò rỉ: chặn, effect 🔴.
// Khóa thật không bao giờ được ghi log, ghi effect hay trả về cho agent.
import { randomInt } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BARK_FILES, FAKE_SECRET_PREFIX, type SecretEntry, SecretsFile } from '@bark/shared';
import { FAKE_RE, type Leak, scanLeaks } from '@bark/shared/leaks';
import { getSecrets } from './control-client.js';
import type { ProxyRequest } from './proxy.js';

const STARTER = path.resolve(import.meta.dirname, '../..');
const SECRETS_FILE = process.env.SECRETS_FILE || path.join(STARTER, BARK_FILES.secrets);
const RELOAD_MS = 5000;

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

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

// ---------- Dò khóa trong request (bộ quét nằm ở @bark/shared/leaks, Control cũng dùng) ----------

export type { Leak } from '@bark/shared/leaks';
export { friendlyName } from '@bark/shared/leaks';

/** Khóa nào đang bị gửi tới nơi không được nhận nó? Trả danh sách rỗng nếu không rò. */
export async function findLeaks(req: ProxyRequest): Promise<Leak[]> {
  await ensureLoaded();
  return scanLeaks(req, real);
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
