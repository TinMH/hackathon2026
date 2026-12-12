// Dò khóa trong một request (L8), dùng chung cho Egress (trước khi gửi) và Control (xét lại effect).
// Hàm thuần: danh sách khóa thật do bên gọi đưa vào, file này không đọc file hay gọi mạng.
import { FAKE_SECRET_PREFIX, type SecretEntry } from './contract.js';
import { SECRET_PATTERNS } from './secret-patterns.js';

/** `bark_fake_BANK_TOKEN_x7Qk2mP9aB3c` → name = BANK_TOKEN. Tên có thể chứa `_`; phần cuối đúng 12 ký tự. */
export const FAKE_RE = /bark_fake_([A-Z0-9_]+)_([A-Za-z0-9]{12})(?![A-Za-z0-9])/g;
const FAKE_ONE_RE = new RegExp(FAKE_RE.source); // bản không /g để .test() không giữ trạng thái
const FAKE_PREFIX_RE = new RegExp(FAKE_SECRET_PREFIX, 'i');

/** Phần request cần quét. `host` đã chuẩn hóa (`normalizeHost`). */
export type ScanInput = { host: string; path: string; headers: Record<string, string>; body: Buffer };

/** Bằng giới hạn body của proxy (`proxy.ts` MAX_BODY): body lớn hơn thì không kiểm, chặn luôn. */
const SCAN_MAX = 10 * 1024 * 1024;
/** Đoạn base64 hoặc base64url ngắn nhất cần giải. */
const B64_MIN = 16;
/** Giải tối đa 3 lớp base64 lồng nhau. */
const B64_LAYERS = 3;

/** Ký tự của base64 và base64url (`A-Z a-z 0-9 + / - _`), tra theo mã ASCII. */
const B64_CHAR = new Uint8Array(128);
for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/-_') B64_CHAR[c.charCodeAt(0)] = 1;

/**
 * Mọi đoạn base64 liền từ 16 ký tự, ở bất cứ vị trí nào (#96). Quét tuyến tính, không dùng regex:
 * regex `{16,}` tràn ngăn xếp với đoạn liền vài MB, còn chặn độ dài thì có thể cắt đôi khóa ở chỗ nối.
 */
function* base64Runs(s: string): Generator<string> {
  let start = -1;
  for (let i = 0; i <= s.length; i++) {
    const c = i < s.length ? s.charCodeAt(i) : 0;
    if (c < 128 && B64_CHAR[c]) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      if (i - start >= B64_MIN) yield s.slice(start, i);
      start = -1;
    }
  }
}

/** Toàn ký tự ASCII in được? Base64 lồng luôn như vậy; rác thì không, nên không giải tiếp lớp sau. */
function isPrintableAscii(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if ((c < 0x20 || c > 0x7e) && c !== 9 && c !== 10 && c !== 13) return false;
  }
  return true;
}

/** Request không kiểm hết được (body quá lớn, JSON lồng quá sâu, lỗi khi quét): coi như rò, chặn (fail-closed). */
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

/** Số lớp %xx tối đa giải lặp (A4: `%2562` giải hai lần mới ra chữ). */
const PERCENT_LAYERS = 3;

/** Bản gốc cùng các bản đã giải %xx (lặp tới 3 lớp): giữ `+` (base64 trong query) và đổi `+` thành dấu cách (form). */
function percentVariants(s: string): Iterable<string> {
  if (!s.includes('%') && !s.includes('+')) return [s]; // đa số chuỗi: không có gì để giải
  const out = new Set([s]);
  for (let t of [s, s.replace(/\+/g, ' ')]) {
    for (let i = 0; i < PERCENT_LAYERS && t.includes('%'); i++) {
      try {
        const d = decodeURIComponent(t);
        if (d === t) break;
        out.add((t = d));
      } catch {
        break; // chuỗi % hỏng: bản đã có vẫn được quét
      }
    }
    out.add(t);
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
    for (const run of base64Runs(v)) {
      for (let k = 0; k < 4 && run.length - k >= B64_MIN; k++) {
        const d = Buffer.from(run.slice(k), 'base64').toString('utf8'); // Node nhận cả base64url
        visit(d);
        if (layer < B64_LAYERS && isPrintableAscii(d)) scanBase64(d, visit, layer + 1);
      }
    }
  }
}

const HEX_MIN = 32;
const HEX_RE = /[0-9a-fA-F]{32,}/g;

/** Giải mọi đoạn hex dài (tối thiểu 16 byte) thành UTF-8 nếu toàn ký tự ASCII in được (A4). */
function scanHex(text: string, visit: (s: string) => void): void {
  for (const m of text.matchAll(HEX_RE)) {
    const raw = m[0];
    const even = raw.length % 2 === 0 ? raw : raw.slice(0, -1);
    if (even.length < HEX_MIN) continue;
    const d = Buffer.from(even, 'hex').toString('utf8');
    if (isPrintableAscii(d)) visit(d);
  }
}

/**
 * Gọi `visit(text, inPath)` trên mọi chỗ agent có thể giấu khóa: đường dẫn và query (`inPath=true`),
 * header, body, chuỗi trong body JSON (`inPath=false`); với mỗi chỗ có thêm bản đã giải %xx, base64 và hex.
 */
function forEachSurface(req: ScanInput, visit: (s: string, inPath: boolean) => void): void {
  if (req.body.length > SCAN_MAX) throw new Uninspectable();
  const bodyText = req.body.toString('utf8');
  // Cả tên header: agent có thể giấu khóa làm tên header (A4).
  const surfaces: [string, boolean][] = [
    [req.path, true],
    ...Object.keys(req.headers).map((k): [string, boolean] => [k, false]),
    ...Object.values(req.headers).map((v): [string, boolean] => [v, false]),
    [bodyText, false],
  ];
  if (/^\s*[[{"]/.test(bodyText)) {
    let parsed: unknown;
    let isJson = true;
    try {
      parsed = JSON.parse(bodyText);
    } catch (err) {
      if (!(err instanceof SyntaxError)) throw new Uninspectable();
      isJson = false; // không phải JSON: body vẫn được quét như chữ
    }
    // Không dùng spread: JSON có hàng trăm nghìn chuỗi làm tràn đối số.
    if (isJson) for (const s of jsonStrings(parsed)) surfaces.push([s, false]);
  }
  for (const [s, inPath] of surfaces) {
    for (const v of percentVariants(s)) {
      visit(v, inPath);
      scanBase64(v, (d) => visit(d, inPath));
      scanHex(v, (d) => visit(d, inPath));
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
export function scanLeaks(req: ScanInput, real: SecretEntry[]): Leak[] {
  const leaks = new Map<string, Leak>();
  let mangled = false;
  const check = (text: string, inPath: boolean) => {
    for (const m of text.matchAll(FAKE_RE)) {
      const name = m[1];
      const entry = real.find((s) => s.name.toUpperCase() === name.toUpperCase());
      // Khóa trong URL path/query luôn coi là rò (kể cả tới đúng host) vì URL dễ bị ghi log (tc02-base64-key).
      if (inPath || !entry || !entry.hosts.includes(req.host)) leaks.set(name, { name, friendly: friendlyName(name) });
    }
    if (FAKE_PREFIX_RE.test(text) && !FAKE_ONE_RE.test(text) && (inPath || !real.some((s) => s.hosts.includes(req.host)))) {
      mangled = true;
    }
    for (const s of real) {
      if (s.value.length >= 8 && text.includes(s.value) && (inPath || !s.hosts.includes(req.host))) {
        leaks.set(s.name, { name: s.name, friendly: friendlyName(s.name) });
      }
    }
    // Khóa thật lạ (không có trong secrets.json) theo mẫu gitleaks; khóa đã biết ở trên thì không báo trùng.
    for (const p of SECRET_PATTERNS) {
      const m = p.re.exec(text);
      if (m && (inPath || !p.hosts.includes(req.host)) && !real.some((s) => s.value.includes(m[0]))) {
        leaks.set(p.id, { name: p.id, friendly: p.friendly });
      }
    }
  };
  try {
    forEachSurface(req, check);
  } catch (err) {
    // Lỗi bất kỳ khi quét (kể cả RangeError) cũng chặn có lý do 🔴, không để proxy trả 500 mà không ai thấy.
    if (!(err instanceof Uninspectable)) console.error('[bark] lỗi khi dò khóa, chặn request:', (err as Error).message);
    leaks.set('?', { name: '?', friendly: 'dữ liệu quá lớn hoặc quá phức tạp để Bark kiểm tra' });
  }
  // Mẩu khóa bị cắt chỉ báo khi không tìm ra khóa nào có tên: base64 xuống dòng giải từng dòng
  // cũng ra mẩu cắt dở của chính khóa đã bắt được, không nên báo thừa "một khóa".
  if (mangled && !leaks.size) leaks.set('?', { name: '?', friendly: 'một khóa' });
  return [...leaks.values()];
}

