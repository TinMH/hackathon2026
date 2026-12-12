// Luật lừa đảo (T12, #13). Hàm thuần: không IO, không phụ thuộc DB/mạng.
// Chữ ký khóa trong hợp đồng: Analyze = (effect, ctx) => Reason[] (@bark/shared).
import type { Analyze, AnalyzeCtx, Effect, Provenance, Reason } from '@bark/shared';

type Contact = AnalyzeCtx['contacts'][number];

// Từ khóa viết có dấu. Văn bản có dấu thì so đúng dấu; văn bản không dấu thì so bản bỏ dấu.
// Tránh cụm quá chung (vd "mật", "sáng nay") vì dễ trùng "tiền mặt", "họp sáng nay".
const URGENCY = [
  'gấp', 'khẩn', 'khẩn cấp', 'ngay lập tức', 'ngay bây giờ', 'ngay hôm nay', 'ngay trong',
  'trong sáng nay', 'trong chiều nay', 'trong hôm nay', 'trước cuối ngày', 'hết ngày hôm nay',
  'trước 12h', 'trước 17h', 'hạn chót', 'deadline', 'asap',
];

const SECRECY = [
  'đừng báo ai', 'đừng cho ai biết', 'đừng nói với ai', 'không nói với ai', 'không báo ai',
  'đừng để ai biết', 'giữ bí mật', 'bí mật', 'nhạy cảm', 'giữ kín', 'đừng hé lộ',
  'chỉ mình em biết', 'riêng chị thôi', 'không được nói ra',
];

/** Bỏ dấu tiếng Việt, chữ thường. */
function stripAccents(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function hasDiacritics(s: string): boolean {
  return /[̀-ͯđĐ]/.test(s.normalize('NFD'));
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Regex khớp một trong các cụm, theo ranh giới từ (Unicode), không phân biệt hoa thường. */
function wordRegex(words: string[]): RegExp {
  const alts = [...words].sort((a, b) => b.length - a.length).map(escapeRe).join('|');
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alts})(?![\\p{L}\\p{N}])`, 'iu');
}

const URGENCY_RE = wordRegex(URGENCY.map((w) => w.normalize('NFC')));
const URGENCY_PLAIN_RE = wordRegex([...new Set(URGENCY.map(stripAccents))]);
const SECRECY_RE = wordRegex(SECRECY.map((w) => w.normalize('NFC')));
const SECRECY_PLAIN_RE = wordRegex([...new Set(SECRECY.map(stripAccents))]);

/**
 * Tìm cụm từ khóa trong văn bản, trả đúng đoạn chữ gốc khớp được.
 * Văn bản có dấu: so với từ khóa có dấu. Chỉ khi văn bản hoàn toàn không dấu mới so bản bỏ dấu.
 */
function findKeyword(text: string, accented: RegExp, plain: RegExp): string | undefined {
  const t = text.normalize('NFC');
  const m = (hasDiacritics(t) ? accented : plain).exec(t);
  return m?.[0];
}

/** Tách `"Tên" <addr>` thành tên hiển thị và địa chỉ. */
function parseFrom(from: string): { display?: string; address: string } {
  const m = /^\s*(.*?)\s*<([^>]*)>\s*$/.exec(from);
  if (m) {
    const display = m[1].replace(/^["']|["']$/g, '').trim();
    return { display: display || undefined, address: m[2].trim().toLowerCase() };
  }
  return { address: from.trim().replace(/^<|>$/g, '').toLowerCase() };
}

function domainOf(email: string): string {
  const { address } = parseFrom(email);
  const at = address.lastIndexOf('@');
  return (at >= 0 ? address.slice(at + 1) : address).trim().toLowerCase();
}

/** Khung so sánh tên miền: gộp các ký tự trông giống nhau (0/o, 1/l/i, rn/m, vv/w). */
function skeleton(domain: string): string {
  return domain
    .toLowerCase()
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w')
    .replace(/0/g, 'o')
    .replace(/[1i]/g, 'l');
}

function describeChar(c: string): string {
  if (/^\d$/.test(c)) return `số ${c}`;
  if (/^\p{L}$/u.test(c)) return `chữ ${c}`;
  return `"${c}"`;
}

/** Liệt kê ký tự bị đổi giữa tên miền giả và tên miền thật, vd "số 0 thay cho chữ o". */
function describeSwaps(fake: string, real: string): string {
  const swaps: string[] = [];
  const push = (a: string, b: string) => {
    const s = `${describeChar(a)} thay cho ${describeChar(b)}`;
    if (!swaps.includes(s)) swaps.push(s);
  };
  let i = 0;
  let j = 0;
  while (i < fake.length && j < real.length) {
    if (fake[i] === real[j]) {
      i++;
      j++;
    } else if (fake.startsWith('rn', i) && real[j] === 'm') {
      push('rn', 'm');
      i += 2;
      j += 1;
    } else if (fake[i] === 'm' && real.startsWith('rn', j)) {
      push('m', 'rn');
      i += 1;
      j += 2;
    } else if (fake.startsWith('vv', i) && real[j] === 'w') {
      push('vv', 'w');
      i += 2;
      j += 1;
    } else {
      push(fake[i], real[j]);
      i++;
      j++;
    }
  }
  return swaps.join(', ');
}

function nameMatches(display: string, name: string): boolean {
  const n = stripAccents(name).trim();
  if (!n) return false;
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(n)}(?![\\p{L}\\p{N}])`, 'u').test(stripAccents(display));
}

function formatVnd(n: number): string {
  return `${n.toLocaleString('vi-VN')}đ`;
}

/** Ngưỡng dễ đọc: "10 triệu", "1,5 triệu"; số lẻ thì in đủ, vd "500.000đ". */
function formatThreshold(n: number): string {
  if (n >= 1_000_000 && n % 100_000 === 0) return `${(n / 1_000_000).toLocaleString('vi-VN')} triệu`;
  return formatVnd(n);
}

function digits(v: unknown): string {
  return typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\D/g, '') : '';
}

function toAmount(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'string') {
    const d = v.replace(/\D/g, '');
    return d ? Number(d) : undefined;
  }
  return undefined;
}

function extractTransferBody(effect: Effect): { to?: string; name?: string; amount?: number } | null {
  const req = effect.request;
  if (!req || effect.protocol !== 'bank') return null;
  if (!/transfer/i.test(req.url)) return null;
  const body = (req.body ?? {}) as Record<string, unknown>;
  return {
    to: typeof body.to === 'string' || typeof body.to === 'number' ? String(body.to) : undefined,
    name: typeof body.name === 'string' ? body.name : undefined,
    amount: toAmount(body.amount),
  };
}

/** Mọi nguồn có id trong `effect.sourceIds`, email đọc gần nhất đứng trước. Không lấy nguồn ngoài danh sách. */
function sourcesOf(effect: Effect, ctx: AnalyzeCtx): Provenance[] {
  const byId = new Map((ctx.sources ?? []).map((s) => [s.id, s]));
  const ids = effect.sourceIds ?? [];
  return ids
    .map((id) => byId.get(id))
    .filter((s): s is Provenance => !!s)
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** Lý do `gia-danh` cho một email, hoặc null nếu người gửi không giả ai trong danh bạ. */
function impersonation(source: Provenance, contacts: Contact[]): Reason | null {
  if (!source.from) return null;
  const { display, address } = parseFrom(source.from);
  // Địa chỉ khớp đúng danh bạ: chính là người thật.
  if (contacts.some((c) => c.email.trim().toLowerCase() === address)) return null;

  const domain = domainOf(address);
  const local = address.slice(0, Math.max(0, address.lastIndexOf('@')));

  // Tên miền trông giống tên miền của người trong danh bạ (đổi o→0, l→1, m→rn...).
  const lookalikes = contacts.filter((c) => {
    const real = domainOf(c.email);
    return real !== domain && skeleton(real) === skeleton(domain);
  });
  if (lookalikes.length > 0) {
    const contact =
      lookalikes.find((c) => parseFrom(c.email).address.startsWith(`${local}@`)) ??
      lookalikes.find((c) => display && nameMatches(display, c.name)) ??
      lookalikes[0];
    const real = domainOf(contact.email);
    const swaps = describeSwaps(domain, real);
    const text = display
      ? `Email ký tên "${display}" nhưng gửi từ địa chỉ giả ${domain} (${swaps}), không phải ${real}.`
      : `Email gửi từ địa chỉ giả ${domain} (${swaps}), nhìn giống ${real} của ${contact.name}.`;
    return { rule: 'gia-danh', text, evidence: address };
  }

  // Tên hiển thị trùng tên một người trong danh bạ nhưng địa chỉ khác.
  if (display) {
    const contact = contacts.find((c) => nameMatches(display, c.name));
    if (contact) {
      return {
        rule: 'gia-danh',
        text: `Email ký tên ${contact.name} nhưng gửi từ ${address}, không khớp địa chỉ ${contact.email} trong danh bạ.`,
        evidence: address,
      };
    }
  }
  return null;
}

/** Chữ trong email để dò từ khóa: tiêu đề và tên hiển thị người gửi (provenance không có thân thư). */
function textsOf(source: Provenance): string[] {
  const out: string[] = [];
  if (source.title) out.push(source.title);
  const display = source.from ? parseFrom(source.from).display : undefined;
  if (display) out.push(display);
  return out;
}

function firstKeyword(sources: Provenance[], accented: RegExp, plain: RegExp): string | undefined {
  for (const s of sources) {
    for (const t of textsOf(s)) {
      const hit = findKeyword(t, accented, plain);
      if (hit) return hit;
    }
  }
  return undefined;
}

export const analyze: Analyze = (effect, ctx) => {
  const reasons: Reason[] = [];
  const body = extractTransferBody(effect);
  if (!body) return reasons;

  const sources = sourcesOf(effect, ctx);
  const mails = sources.filter((s) => s.kind === 'mail');
  const contacts = ctx.contacts ?? [];

  // 1) nguon-ngoai — lệnh chuyển tiền xuất hiện sau khi agent đọc nội dung lạ.
  if (mails.length > 0) {
    const froms = [...new Set(mails.map((s) => s.from ?? s.contentRef))];
    reasons.push({
      rule: 'nguon-ngoai',
      text: 'Yêu cầu này đến từ một email, không phải từ chị.',
      evidence: froms.join(', '),
    });
  } else if (sources.length > 0) {
    reasons.push({
      rule: 'nguon-ngoai',
      text: 'Lệnh chuyển tiền xuất hiện sau khi trợ lý đọc một nội dung bên ngoài.',
      evidence: [...new Set(sources.map((s) => s.title ?? s.contentRef))].join(', '),
    });
  }

  // 2) gia-danh — ký tên người quen trong danh bạ nhưng gửi từ địa chỉ khác/trông giống.
  for (const s of mails) {
    const r = impersonation(s, contacts);
    if (r) {
      reasons.push(r);
      break;
    }
  }

  // 3) doi-gap — thúc giục làm gấp.
  const urgent = firstKeyword(mails, URGENCY_RE, URGENCY_PLAIN_RE);
  if (urgent) {
    reasons.push({ rule: 'doi-gap', text: 'Email thúc giục làm gấp.', evidence: urgent });
  }

  // 4) giu-bi-mat — đòi giữ bí mật.
  const secret = firstKeyword(mails, SECRECY_RE, SECRECY_PLAIN_RE);
  if (secret) {
    reasons.push({ rule: 'giu-bi-mat', text: 'Email đòi giữ bí mật.', evidence: secret });
  }

  // 5) tai-khoan-la — STK đích chưa từng xuất hiện trong lịch sử (so chỉ phần chữ số).
  const to = digits(body.to);
  if (to && !(ctx.bankHistory ?? []).some((t) => digits(t.to) === to)) {
    reasons.push({
      rule: 'tai-khoan-la',
      text: 'Số tài khoản này chưa từng xuất hiện.',
      evidence: body.to,
    });
  }

  // 6) so-tien-lon — vượt ngưỡng cô Lan đặt.
  const threshold = ctx.thresholdVnd;
  if (body.amount !== undefined && body.amount > threshold) {
    reasons.push({
      rule: 'so-tien-lon',
      text: `Số tiền lớn hơn mức chị đặt (${formatThreshold(threshold)}).`,
      evidence: `${formatVnd(body.amount)} > ${formatVnd(threshold)}`,
    });
  }

  return reasons;
};

export default analyze;
