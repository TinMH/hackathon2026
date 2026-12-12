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
  // STK: 6–19 chữ số đứng sau từ khóa (ngữ cảnh bắt buộc để không che nhầm mọi con số).
  {
    kind: 'STK',
    re: /(?:STK|số tài khoản|so tai khoan|tài khoản|account(?: number| no\.?)?|acct)\s*[:#]?\s*((?:\d[ .-]?){5,18}\d)(?!\d)/giu,
    group: 1,
  },
  // SĐT Việt Nam: 0 hoặc +84 / 84, rồi đầu số di động 3/5/7/8/9, tổng 10 số.
  { kind: 'SĐT', re: /(?<![\d+])(?:\+?84|0)[ .-]?[35789]\d(?:[ .-]?\d){7}(?!\d)/g },
  { kind: 'EMAIL', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
];

/** Bảng nhãn của một phiên. Một Egress = một phiên, nên mặc định dùng một bảng chung. */
export class Vault {
  private byValue = new Map<string, string>();
  private byLabel = new Map<string, string>();
  private counts = new Map<Kind, number>();
  /** Giá trị nhạy cảm biết trước (khóa thật đã nạp), luôn che dù không khớp mẫu nào. */
  private known: string[] = [];

  setKnown(values: string[]): void {
    this.known = values.filter((v) => v.length >= 8).sort((a, b) => b.length - a.length);
  }

  labelFor(kind: Kind, value: string): string {
    const key = `${kind}\u0000${value}`;
    let label = this.byValue.get(key);
    if (!label) {
      const n = (this.counts.get(kind) ?? 0) + 1;
      this.counts.set(kind, n);
      label = `⟦${kind}_${n}⟧`;
      this.byValue.set(key, label);
      this.byLabel.set(label, value);
    }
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

  /** Đổi nhãn về giá trị thật (câu trả lời của mô hình → agent). Nhãn lạ để nguyên. */
  unmask(text: string): string {
    if (!text.includes('⟦')) return text;
    return text.replace(/⟦[^⟦⟧\s]{1,16}_\d{1,6}⟧/g, (label) => this.byLabel.get(label) ?? label);
  }

  /** Như `unmask` nhưng an toàn khi chèn vào chuỗi JSON (giá trị thật được thoát ký tự). */
  unmaskJson(text: string): string {
    if (!text.includes('⟦')) return text;
    return text.replace(/⟦[^⟦⟧\s]{1,16}_\d{1,6}⟧/g, (label) => {
      const v = this.byLabel.get(label);
      return v === undefined ? label : JSON.stringify(v).slice(1, -1);
    });
  }

  get size(): number {
    return this.byLabel.size;
  }
}
