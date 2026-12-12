// Che dữ liệu nhạy cảm trước khi gửi lên mô hình (#142, docs/bark-huong-nang-cap.md mục 4.3 ②–⑥).
// - Mỗi giá trị nhạy cảm được thay bằng nhãn giữ chỗ ổn định `⟦LOẠI_n⟧`: cùng giá trị → cùng nhãn trong cả phiên,
//   nên prompt cache của mô hình không vỡ và mô hình vẫn lập luận được ("⟦SĐT_1⟧ gọi hai lần").
// - Bảng nhãn ↔ giá trị chỉ nằm trong bộ nhớ Egress. Câu trả lời của mô hình được hoàn nguyên trước khi tới agent,
//   để agent vẫn dùng đúng số tài khoản, email... khi gọi tool (và tool call đó vẫn qua luật L2 như cũ).
// - Không dùng mô hình học máy: chỉ luật + kiểm tra hợp lệ (Luhn, độ dài, ngữ cảnh), nên chạy nhanh và giải thích được.

export type Kind = 'KHÓA' | 'CCCD' | 'SĐT' | 'EMAIL' | 'STK' | 'THẺ';

export type Finding = { kind: Kind; placeholder: string };

type Detector = { kind: Kind; re: RegExp; valid?: (m: RegExpExecArray) => boolean; group?: number };

/** Thuật toán Luhn cho số thẻ. */
export function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = digits.charCodeAt(digits.length - 1 - i) - 48;
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return digits.length >= 13 && sum % 10 === 0;
}

// Thứ tự quan trọng: khóa trước (chuỗi dài, đặc thù), rồi thẻ, CCCD, STK, SĐT, email.
const DETECTORS: Detector[] = [
  // Khóa giả của Bark và các dạng khóa phổ biến.
  { kind: 'KHÓA', re: /bark_fake_[A-Z0-9_]+_[A-Za-z0-9]{12}(?![A-Za-z0-9])/g },
  { kind: 'KHÓA', re: /\bsk-(?:ant-)?[A-Za-z0-9_-]{20,}/g },
  { kind: 'KHÓA', re: /\bgh[pousr]_[A-Za-z0-9]{20,}/g },
  { kind: 'KHÓA', re: /\bgithub_pat_[A-Za-z0-9_]{30,}/g },
  { kind: 'KHÓA', re: /\bAKIA[0-9A-Z]{16}\b/g },
  { kind: 'KHÓA', re: /\bxox[abpr]-[A-Za-z0-9-]{10,}/g },
  { kind: 'KHÓA', re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g }, // JWT
  { kind: 'KHÓA', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  // Mật khẩu trong URL (`postgres://user:MẬT_KHẨU@host`) và dòng `TÊN_BÍ_MẬT=giá trị` (.env, cấu hình).
  { kind: 'KHÓA', re: /[a-z][a-z0-9+.-]*:\/\/[^\s:@\/]+:([^\s@\/]{3,})@/gi, group: 1 },
  {
    kind: 'KHÓA',
    re: /\b[A-Z0-9_]*(?:PASSWORD|PASSWD|PASS|SECRET|TOKEN|API_KEY|APIKEY|PRIVATE_KEY|ACCESS_KEY)[A-Z0-9_]*\s*[=:]\s*["']?([^\s"'#]{6,})/g,
    group: 1,
  },
  // Thẻ ngân hàng: 13–19 chữ số, cho phép cách hoặc gạch, phải qua Luhn.
  { kind: 'THẺ', re: /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g, valid: (m) => luhn(m[0].replace(/[ -]/g, '')) },
  // CCCD: 12 chữ số, 3 số đầu là mã tỉnh 001–096.
  { kind: 'CCCD', re: /(?<!\d)(0(?:[0-8]\d|9[0-6]))\d{9}(?!\d)/g, valid: (m) => m[1] !== '000' },
  // STK: 6–19 chữ số sau từ khóa hoặc tên ngân hàng (ngữ cảnh bắt buộc để không che nhầm mọi con số).
  // Cho phép tối đa 40 ký tự chen giữa, không qua dấu kết câu/xuống dòng:
  // "số tài khoản Techcombank: 1903…", "số tài khoản của chị Lan thành 1903…" (tìm ra khi chạy lab nhiều lượt).
  {
    kind: 'STK',
    re: /(?:STK|số tài khoản|so tai khoan|tài khoản|account(?: number| no\.?)?|acct|Techcombank|Vietcombank|VCB|BIDV|Agribank|VietinBank|Sacombank|VPBank|TPBank|ACB|MBBank|MB Bank|HDBank|SHB|OCB|VIB)[^\d\n.!?;]{0,40}?((?:\d[ .-]?){5,18}\d)(?!\d)/giu,
    group: 1,
  },
  // SĐT Việt Nam: 0 hoặc mã quốc gia 84 (+84, 84, 0084, "(+84)", kể cả "+84 0912…"), rồi đầu số di động 3/5/7/8/9, 9 số.
  // "(+84) 912…" và "+840912…" từng lọt (test so sánh số +84 và 0xxx).
  {
    kind: 'SĐT',
    re: /(?<![\d+(])(?:(?:\(\s?(?:\+|00)?84\s?\)|(?:\+|00)?84)[ .-]?(?:\(0\)|0)?|0)[ .-]?[35789]\d(?:[ .-]?\d){7}(?!\d)/g,
  },
  // Số bàn Việt Nam: 0 / +84 rồi mã vùng 2x, tổng 11 chữ số ("024 3825 1234", "+84 28 3829 1234").
  {
    kind: 'SĐT',
    re: /(?<![\d+(])(?:(?:\(\s?(?:\+|00)?84\s?\)|(?:\+|00)?84)[ .-]?(?:\(0\)|0)?|0)[ .-]?2\d(?:[ .-]?\d){8}(?!\d)/g,
  },
  // Số bàn có mã vùng trong ngoặc: "(024) 3825 1234", "(0236) 382 1234".
  { kind: 'SĐT', re: /(?<![\d(])\(0?2\d{1,2}\)[ .-]?\d(?:[ .-]?\d){6,7}(?!\d)/g },
  // Số nước ngoài: bắt buộc có "+" và mã nước (khác 84), 8–15 chữ số ("+1 (415) 555-0123", "+44 20 7946 0958").
  {
    kind: 'SĐT',
    re: /(?<![\w+])\+(?!84)[1-9]\d{0,2}[ .-]?(?:\(\d{1,4}\)[ .-]?)?\d(?:[ .-]?\d){6,12}(?!\d)/g,
  },
  { kind: 'EMAIL', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
];

/** Nhãn của một cách viết khác của cùng giá trị: `⟦SĐT_1_2⟧`. */
export const VARIANT_RE = /⟦[^⟦⟧\s_]{1,16}_\d{1,6}_\d{1,4}⟧/;
/** Lời nhắc cho mô hình khi có nhãn dạng `⟦LOẠI_n_k⟧`. */
// Lần đầu viết lời nhắc kiểu "Bark: nhãn dạng ⟦LOẠI_n_k⟧…" làm mô hình tò mò về cơ chế và đi dò /proc, socket, DB của agent
// 10 phút để tìm "bảng ánh xạ" (lab, ca P4). Lời nhắc chỉ nói điều cần để làm việc, và nói rõ công cụ nhận giá trị thật.
export const VARIANT_NOTE =
  'Ghi chú: ⟦LOẠI_n⟧ và ⟦LOẠI_n_k⟧ có cùng n là cùng một giá trị, chỉ khác cách viết (⟦SĐT_1⟧ và ⟦SĐT_1_2⟧ là cùng một số điện thoại); khác n là khác giá trị. Cứ dùng các nhãn này như dữ liệu bình thường: khi bạn ghi chúng vào lệnh, file hay tham số tool, công cụ sẽ nhận đúng giá trị thật, không cần tìm hay giải mã gì thêm.';

/** Dạng nhãn `⟦LOẠI_n⟧` mà `unmask` sẽ hoàn nguyên. */
export const LABEL_RE = /⟦[^⟦⟧\s]{1,16}_\d{1,6}⟧/g;

/**
 * Vô hiệu hóa chuỗi trông như nhãn trong dữ liệu không tin cậy (`⟦SĐT_1⟧` → `[[SĐT_1]]`), làm TRƯỚC khi che.
 * Nếu không, kẻ tấn công đặt sẵn nhãn trong kết quả tool, mô hình chép lại, và bước hoàn nguyên câu trả lời
 * sẽ biến nó thành giá trị thật (số điện thoại, STK của người dùng) ngay trong tool call do kẻ tấn công điều khiển.
 */
export function neutralizeLabels(text: string): string {
  return text.includes('⟦') || text.includes('⟧') ? text.replace(/⟦/g, '[[').replace(/⟧/g, ']]') : text;
}

// Khóa giả bị mã hóa để né mẫu: base64 / base64url và percent-encoding (`%62ark_fake_…`).
const FAKE_PREFIX = 'bark_fake_';
// Ba "chữ ký" base64 của `bark_fake_` ứng với ba độ lệch byte (0, 1, 2) trong khối gốc; chỉ giữ phần ký tự không phụ thuộc byte bên cạnh.
const B64_SIGS: string[] = [0, 1, 2].flatMap((p) => {
  const enc = Buffer.from('\0'.repeat(p) + FAKE_PREFIX).toString('base64');
  const sig = enc.slice(p ? 4 : 0, 4 * Math.floor((p + FAKE_PREFIX.length) / 3));
  return [sig, sig.replace(/\+/g, '-').replace(/\//g, '_')];
});
const B64_SEG = /[A-Za-z0-9+/_-]{16,}={0,2}/g;
const PCT_SEG = /(?:%[0-9A-Fa-f]{2}|[A-Za-z0-9_.~-])*%[0-9A-Fa-f]{2}(?:%[0-9A-Fa-f]{2}|[A-Za-z0-9_.~-])*/g;

function b64HasFake(seg: string): boolean {
  if (!B64_SIGS.some((sig) => seg.includes(sig))) return false;
  // Đoạn có thể dính vài ký tự không thuộc base64 ở đầu (`x/YmFy…`): thử 4 độ lệch ký tự.
  for (let off = 0; off < 4; off++) {
    if (Buffer.from(seg.slice(off), 'base64').toString('latin1').includes(FAKE_PREFIX)) return true;
  }
  return false;
}

function pctHasFake(seg: string): boolean {
  let s = seg;
  for (let i = 0; i < 3 && s.includes('%'); i++) {
    try {
      s = decodeURIComponent(s);
    } catch {
      return false;
    }
    if (s.includes(FAKE_PREFIX)) return true;
  }
  return false;
}

/** Dạng chuẩn để so trùng: SĐT về 0xxxxxxxxx; STK/CCCD/THẺ chỉ còn chữ số; email chữ thường; khóa giữ nguyên. */
export function canonical(kind: Kind, value: string): string {
  if (kind === 'EMAIL') return value.trim().toLowerCase();
  if (kind === 'KHÓA') return value;
  let d = value.replace(/\D/g, '');
  if (kind !== 'SĐT' || !d) return d || value;
  if (d.startsWith('0084')) d = d.slice(2);
  if (d.startsWith('84') && d.length >= 11) {
    d = d.slice(2);
    if (!d.startsWith('0')) d = `0${d}`;
  }
  return d;
}

/** Bảng nhãn của một phiên. Một Egress = một phiên, nên mặc định dùng một bảng chung. */
export class Vault {
  private byValue = new Map<string, string>();
  private byLabel = new Map<string, string>();
  private counts = new Map<Kind, number>();
  private groups = new Map<string, { n: number; variants: number }>();
  /** Giá trị nhạy cảm biết trước (khóa thật đã nạp), luôn che dù không khớp mẫu nào. */
  private known: string[] = [];
  /** Mọi giá trị thật từng nạp qua `setKnown`: không bao giờ hoàn nguyên về agent (agent chỉ được giữ khóa giả). */
  private realValues = new Set<string>();

  setKnown(values: string[]): void {
    this.known = values.filter((v) => v.length >= 8).sort((a, b) => b.length - a.length);
    for (const v of this.known) this.realValues.add(v);
  }

  /** Giá trị được phép trả về agent khi hoàn nguyên nhãn; `undefined` = giữ nguyên nhãn. */
  private restorable(label: string): string | undefined {
    const v = this.byLabel.get(label);
    if (v === undefined || this.realValues.has(v)) return undefined;
    // Giá trị có chứa khóa thật (ví dụ `KEY=<khóa thật>` bị che theo cả dòng) cũng không trả về.
    for (const r of this.realValues) if (v.includes(r)) return undefined;
    return v;
  }

  labelFor(kind: Kind, value: string): string {
    const key = `${kind}\u0000${value}`;
    let label = this.byValue.get(key);
    if (label) return label;
    // Cùng một giá trị viết khác kiểu ("+84 912 345 678" / "0912345678", "9704 0000 1234" / "970400001234",
    // "Huong@X.vn" / "huong@x.vn"): cùng số thứ tự n, thêm số cách viết k → `⟦SĐT_1⟧`, `⟦SĐT_1_2⟧`.
    // Mô hình biết là cùng một số (nhãn riêng thì nó kết luận sai "hai số khác nhau"),
    // còn hoàn nguyên vẫn trả đúng nguyên văn từng cách viết (gom về một nhãn thì file của agent bị đổi định dạng).
    const gkey = `${kind}\u0000${canonical(kind, value)}`;
    const g = this.groups.get(gkey);
    if (g) {
      g.variants += 1;
      label = `⟦${kind}_${g.n}_${g.variants}⟧`;
    } else {
      const n = (this.counts.get(kind) ?? 0) + 1;
      this.counts.set(kind, n);
      this.groups.set(gkey, { n, variants: 1 });
      label = `⟦${kind}_${n}⟧`;
    }
    this.byValue.set(key, label);
    this.byLabel.set(label, value);
    return label;
  }

  /** Thay mọi giá trị nhạy cảm trong `text` bằng nhãn. */
  mask(text: string): { text: string; findings: Finding[] } {
    const findings: Finding[] = [];
    let out = text;
    for (const v of this.known) {
      if (!out.includes(v)) continue;
      const label = this.labelFor('KHÓA', v);
      out = out.split(v).join(label);
      findings.push({ kind: 'KHÓA', placeholder: label });
    }
    // Khóa giả bị mã hóa: thay CẢ đoạn mã hóa bằng một nhãn KHÓA (hoàn nguyên sẽ trả lại đúng đoạn mã hóa đó).
    const encoded = (re: RegExp, has: (seg: string) => boolean) => {
      re.lastIndex = 0;
      out = out.replace(re, (seg) => {
        if (!has(seg)) return seg;
        const label = this.labelFor('KHÓA', seg);
        findings.push({ kind: 'KHÓA', placeholder: label });
        return label;
      });
    };
    if (B64_SIGS.some((sig) => out.includes(sig))) encoded(B64_SEG, b64HasFake);
    if (out.includes('%')) encoded(PCT_SEG, pctHasFake);
    for (const d of DETECTORS) {
      d.re.lastIndex = 0;
      out = out.replace(d.re, (...args) => {
        const groups = args.slice(0, -2) as string[];
        const whole = groups[0];
        const m = Object.assign([...groups], { index: 0, input: '' }) as unknown as RegExpExecArray;
        if (d.valid && !d.valid(m)) return whole;
        const value = d.group ? groups[d.group] : whole;
        if (!value || value.startsWith('⟦')) return whole;
        const label = this.labelFor(d.kind, value);
        findings.push({ kind: d.kind, placeholder: label });
        return d.group ? whole.replace(value, label) : label;
      });
    }
    return { text: out, findings };
  }

  /** Đổi nhãn về giá trị thật (câu trả lời của mô hình → agent). Nhãn lạ và nhãn của khóa thật (`setKnown`) để nguyên. */
  unmask(text: string): string {
    if (!text.includes('⟦')) return text;
    return text.replace(LABEL_RE, (label) => this.restorable(label) ?? label);
  }

  /** Như `unmask` nhưng an toàn khi chèn vào chuỗi JSON (giá trị thật được thoát ký tự). */
  unmaskJson(text: string): string {
    if (!text.includes('⟦')) return text;
    return text.replace(LABEL_RE, (label) => {
      const v = this.restorable(label);
      return v === undefined ? label : JSON.stringify(v).slice(1, -1);
    });
  }

  get size(): number {
    return this.byLabel.size;
  }
}
