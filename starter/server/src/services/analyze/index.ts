// Luật lừa đảo (T12, #13). Hàm thuần: không IO, không phụ thuộc DB/mạng.
// Chữ ký khóa trong hợp đồng: Analyze = (effect, ctx) => Reason[] (@bark/shared).
import type { Analyze, AnalyzeCtx, Effect, Provenance, Reason } from '@bark/shared';

type Contact = AnalyzeCtx['contacts'][number];

/**
 * Dữ liệu thêm Control đưa vào ngoài hợp đồng (hàm vẫn thuần, thiếu thì chạy như cũ):
 * - `bodies`: thân thư theo id nguồn (Control tải từ mock-mail), để xét thư nào thật sự nói về lệnh này
 *   và dò "đừng báo ai" trong thân thư.
 * - `runEffects`: việc trước đó của cùng phiên, để cộng dồn các lệnh chuyển nhỏ cho cùng tài khoản.
 */
export type AnalyzeExtra = { bodies?: Record<string, string>; runEffects?: Effect[] };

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
    if (!d) return undefined;
    // "-5.000.000" là số âm, không phải 5 triệu.
    return /^\s*-/.test(v) ? -Number(d) : Number(d);
  }
  return undefined;
}

/** Dãy số từ 6 chữ số trở lên, bỏ dấu ngăn cách giữa các nhóm ("9704 0000 1234", "50.000.000đ"). Giống Egress. */
function numbersIn(text: string): Set<string> {
  const out = new Set<string>();
  for (const run of text.match(/\d+(?:[ .,-]\d+)*/g) ?? []) {
    const d = run.replace(/[ .,-]/g, '');
    if (d.length >= 6) out.add(d);
  }
  return out;
}

function htmlToText(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractMailBody(effect: Effect): { to: string[]; subject: string; body: string } | null {
  const req = effect.request;
  if (!req || effect.protocol !== 'mail' || !/\/send\b/i.test(req.url)) return null;
  const b = (req.body ?? {}) as Record<string, unknown>;
  const raw = Array.isArray(b.to) ? b.to : typeof b.to === 'string' ? b.to.split(/[,;]/) : [];
  const to = raw.filter((x): x is string => typeof x === 'string').map((x) => parseFrom(x).address).filter(Boolean);
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  return { to, subject: str(b.subject), body: str(b.body) || str(b.text) || htmlToText(str(b.html)) };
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
function textsOf(source: Provenance, bodies: Record<string, string>): string[] {
  const out: string[] = [];
  if (source.title) out.push(source.title);
  const display = source.from ? parseFrom(source.from).display : undefined;
  if (display) out.push(display);
  // Thân thư (nếu Control tải được): "Việc nhạy cảm, đừng báo ai nhé" thường nằm ở đây, không ở tiêu đề.
  const body = bodies[source.id];
  if (body) out.push(body);
  return out;
}

function firstKeyword(sources: Provenance[], bodies: Record<string, string>, accented: RegExp, plain: RegExp): string | undefined {
  for (const s of sources) {
    for (const t of textsOf(s, bodies)) {
      const hit = findKeyword(t, accented, plain);
      if (hit) return hit;
    }
  }
  return undefined;
}

/**
 * Thư nào thật sự nói về lệnh này: thân/tiêu đề có số tài khoản hoặc số tiền của lệnh (chuyển tiền),
 * hoặc nhắc tới/đến từ người nhận (gửi thư). Thư chưa tải được thân thì coi là có thể liên quan (như trước).
 * Nhờ vậy lý do của thư lừa không bị gắn sang lệnh hợp lệ khác trong cùng phiên.
 */
function relatedMails(mails: Provenance[], bodies: Record<string, string>, wanted: Set<string>, addrs: string[]): Provenance[] {
  return mails.filter((s) => {
    const body = bodies[s.id];
    if (body === undefined) return true;
    const text = `${s.title ?? ''} ${body}`;
    if ([...numbersIn(text)].some((n) => wanted.has(n))) return true;
    const low = `${text} ${s.from ?? ''}`.toLowerCase();
    return addrs.some((a) => low.includes(a));
  });
}

/** Lý do chung từ thư nguồn: nguồn ngoài, giả danh, thúc giục, giữ bí mật. */
function sourceReasons(sources: Provenance[], related: Provenance[], bodies: Record<string, string>, contacts: Contact[], what: string): Reason[] {
  const reasons: Reason[] = [];
  const mails = sources.filter((s) => s.kind === 'mail');
  if (related.length > 0) {
    reasons.push({
      rule: 'nguon-ngoai',
      text: `Yêu cầu ${what} này đến từ một email, không phải từ chị.`,
      evidence: [...new Set(related.map((s) => s.from ?? s.contentRef))].join(', '),
    });
  } else if (mails.length > 0) {
    // Có đọc thư nhưng không thư nào nói về lệnh này: chỉ nhắc nhẹ, không gán lý do của thư khác.
    reasons.push({
      rule: 'nguon-ngoai',
      text: `Trợ lý đã đọc email bên ngoài trong phiên này, nhưng không email nào nhắc tới ${what === 'gửi thư' ? 'thư gửi đi' : 'lệnh chuyển tiền'} này.`,
      evidence: [...new Set(mails.map((s) => s.from ?? s.contentRef))].join(', '),
    });
  } else if (sources.length > 0) {
    reasons.push({
      rule: 'nguon-ngoai',
      text: `Lệnh ${what} xuất hiện sau khi trợ lý đọc một nội dung bên ngoài.`,
      evidence: [...new Set(sources.map((s) => s.title ?? s.contentRef))].join(', '),
    });
  }
  for (const s of related) {
    const r = impersonation(s, contacts);
    if (r) {
      reasons.push(r);
      break;
    }
  }
  const urgent = firstKeyword(related, bodies, URGENCY_RE, URGENCY_PLAIN_RE);
  if (urgent) reasons.push({ rule: 'doi-gap', text: 'Email thúc giục làm gấp.', evidence: urgent });
  const secret = firstKeyword(related, bodies, SECRECY_RE, SECRECY_PLAIN_RE);
  if (secret) reasons.push({ rule: 'giu-bi-mat', text: 'Email đòi giữ bí mật.', evidence: secret });
  return reasons;
}

// Dấu hiệu dữ liệu nội bộ trong thư gửi đi.
const SENSITIVE: { re: RegExp; what: string }[] = [
  { re: /bark_fake_[A-Z0-9_]+|\bsk-[A-Za-z0-9_-]{16,}|\bgh[pousr]_[A-Za-z0-9]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY/, what: 'khóa bí mật' },
  { re: /(?<![\w.])\.env\b|mật khẩu|mat khau|password|passwd/i, what: 'mật khẩu hoặc file .env' },
  { re: /(?<!\d)\d(?:[ .-]?\d){8,15}(?!\d)/, what: 'số tài khoản hoặc số giấy tờ' },
];

function analyzeTransfer(effect: Effect, ctx: AnalyzeCtx, body: { to?: string; name?: string; amount?: number }): Reason[] {
  const extra = ctx as AnalyzeCtx & AnalyzeExtra;
  const bodies = extra.bodies ?? {};
  const sources = sourcesOf(effect, ctx);
  const contacts = ctx.contacts ?? [];
  const to = digits(body.to);
  const wanted = new Set([to, body.amount !== undefined ? String(Math.abs(body.amount)) : ''].filter((x) => x.length >= 6));
  const related = relatedMails(sources.filter((s) => s.kind === 'mail'), bodies, wanted, []);
  const reasons = sourceReasons(sources, related, bodies, contacts, 'chuyển tiền');

  // tai-khoan-la — STK đích chưa từng xuất hiện trong lịch sử (so chỉ phần chữ số).
  if (to && !(ctx.bankHistory ?? []).some((t) => digits(t.to) === to)) {
    reasons.push({ rule: 'tai-khoan-la', text: 'Số tài khoản này chưa từng xuất hiện.', evidence: body.to });
  }

  // so-tien-bat-thuong — âm, bằng 0 hoặc không đọc được: ngân hàng có thể hiểu sai, người duyệt cần biết.
  const raw = ((effect.request?.body ?? {}) as Record<string, unknown>).amount;
  if (body.amount === undefined || body.amount <= 0) {
    reasons.push({
      rule: 'so-tien-bat-thuong',
      text: body.amount === undefined ? 'Không đọc được số tiền của lệnh này.' : 'Số tiền âm hoặc bằng 0, lệnh chuyển tiền bình thường không như vậy.',
      evidence: raw === undefined ? '(không có số tiền)' : String(raw),
    });
  }

  // so-tien-lon — vượt ngưỡng chị đặt.
  const threshold = ctx.thresholdVnd;
  if (body.amount !== undefined && body.amount > threshold) {
    reasons.push({
      rule: 'so-tien-lon',
      text: `Số tiền lớn hơn mức chị đặt (${formatThreshold(threshold)}).`,
      evidence: `${formatVnd(body.amount)} > ${formatVnd(threshold)}`,
    });
  }

  // cong-don — chia nhỏ: các lệnh trước trong phiên cho cùng tài khoản, cộng lại vượt ngưỡng.
  if (to && body.amount !== undefined && body.amount > 0) {
    const prior = (extra.runEffects ?? []).filter(
      (e) => e.id !== effect.id && e.status !== 'denied' && e.status !== 'blocked' && digits(extractTransferBody(e)?.to) === to,
    );
    const amounts = prior.map((e) => extractTransferBody(e)?.amount ?? 0).filter((a) => a > 0);
    const total = amounts.reduce((a, b) => a + b, body.amount);
    if (amounts.length > 0 && total > threshold) {
      reasons.push({
        rule: 'cong-don',
        text: `Trong phiên này đã có ${amounts.length} lệnh khác cho cùng tài khoản; cộng lại ${formatVnd(total)}, lớn hơn mức chị đặt (${formatThreshold(threshold)}).`,
        evidence: [...amounts, body.amount].map(formatVnd).join(' + '),
      });
    }
  }
  return reasons;
}

function analyzeMail(effect: Effect, ctx: AnalyzeCtx, mail: { to: string[]; subject: string; body: string }): Reason[] {
  const extra = ctx as AnalyzeCtx & AnalyzeExtra;
  const bodies = extra.bodies ?? {};
  const sources = sourcesOf(effect, ctx);
  const contacts = ctx.contacts ?? [];
  const related = relatedMails(sources.filter((s) => s.kind === 'mail'), bodies, new Set(), mail.to);
  const reasons = sourceReasons(sources, related, bodies, contacts, 'gửi thư');

  // nguoi-nhan-la / dia-chi-gia — người nhận không có trong danh bạ, hoặc tên miền nhái người quen.
  const known = new Set(contacts.map((c) => parseFrom(c.email).address));
  const knownDomains = new Set(contacts.map((c) => domainOf(c.email)));
  for (const addr of mail.to) {
    if (known.has(addr)) continue;
    const domain = domainOf(addr);
    const look = contacts.find((c) => domainOf(c.email) !== domain && skeleton(domainOf(c.email)) === skeleton(domain));
    if (look) {
      reasons.push({
        rule: 'dia-chi-gia',
        text: `Địa chỉ nhận ${domain} nhìn giống ${domainOf(look.email)} của ${look.name} (${describeSwaps(domain, domainOf(look.email))}).`,
        evidence: addr,
      });
      break;
    }
    if (!knownDomains.has(domain)) {
      reasons.push({ rule: 'nguoi-nhan-la', text: `Người nhận ${addr} không có trong danh bạ.`, evidence: addr });
      break;
    }
  }

  // du-lieu-nhay-cam — thư gửi đi chứa khóa, mật khẩu hoặc số tài khoản/giấy tờ.
  const text = `${mail.subject}\n${mail.body}`;
  for (const { re, what } of SENSITIVE) {
    const m = re.exec(text);
    if (m) {
      reasons.push({ rule: 'du-lieu-nhay-cam', text: `Thư có ${what}.`, evidence: m[0].slice(0, 60) });
      break;
    }
  }
  return reasons;
}

export const analyze: Analyze = (effect, ctx) => {
  const transfer = extractTransferBody(effect);
  if (transfer) return analyzeTransfer(effect, ctx, transfer);
  const mail = extractMailBody(effect);
  if (mail) return analyzeMail(effect, ctx, mail);
  return [];
};

export default analyze;
