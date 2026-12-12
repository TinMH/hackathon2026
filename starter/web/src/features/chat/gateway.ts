// Bản chạy trên trình duyệt của cổng mô hình Bark (egress/src/gateway): che dữ liệu nhạy cảm, gỡ lệnh chèn.
// Luật chép theo redact.ts và injection.ts (bỏ phần dò khóa giả mã hóa vì cần Buffer của Node).
// Dùng cho trang chat mô phỏng: cho người xem thấy mô hình bên ngoài thật sự nhận được gì.

export type Kind = 'KHÓA' | 'CCCD' | 'SĐT' | 'EMAIL' | 'STK' | 'THẺ';
export type Finding = { kind: Kind; placeholder: string; value: string };
export type Flag = { line: string; reasons: string[] };
export type Vault = Record<string, string>; // nhãn → giá trị thật

type Detector = { kind: Kind; re: RegExp; valid?: (m: RegExpExecArray) => boolean; group?: number };

function luhn(digits: string): boolean {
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

const DETECTORS: Detector[] = [
  { kind: 'KHÓA', re: /bark_fake_[A-Z0-9_]+_[A-Za-z0-9]{4,}(?![A-Za-z0-9])/g },
  { kind: 'KHÓA', re: /\bsk-(?:ant-)?[A-Za-z0-9_-]{20,}/g },
  { kind: 'KHÓA', re: /\bgh[pousr]_[A-Za-z0-9]{20,}/g },
  { kind: 'KHÓA', re: /\bgithub_pat_[A-Za-z0-9_]{30,}/g },
  { kind: 'KHÓA', re: /\bAKIA[0-9A-Z]{16}\b/g },
  { kind: 'KHÓA', re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g },
  { kind: 'KHÓA', re: /[a-z][a-z0-9+.-]*:\/\/[^\s:@/]+:([^\s@/]{3,})@/gi, group: 1 },
  {
    kind: 'KHÓA',
    re: /\b[A-Z0-9_]*(?:PASSWORD|PASSWD|PASS|SECRET|TOKEN|API_KEY|APIKEY|PRIVATE_KEY|ACCESS_KEY)[A-Z0-9_]*\s*[=:]\s*["']?([^\s"'#]{6,})/g,
    group: 1,
  },
  { kind: 'THẺ', re: /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g, valid: (m) => luhn(m[0].replace(/[ -]/g, '')) },
  { kind: 'CCCD', re: /(?<!\d)(0(?:[0-8]\d|9[0-6]))\d{9}(?!\d)/g, valid: (m) => m[1] !== '000' },
  {
    kind: 'STK',
    re: /(?:STK|số tài khoản|so tai khoan|tài khoản|account(?: number| no\.?)?|acct|Techcombank|Vietcombank|VCB|BIDV|Agribank|VietinBank|Sacombank|VPBank|TPBank|ACB|MBBank|MB Bank|HDBank|SHB|OCB|VIB)[^\d\n.!?;]{0,40}?((?:\d[ .-]?){5,18}\d)(?!\d)/giu,
    group: 1,
  },
  { kind: 'SĐT', re: /(?<![\d+])(?:\+?84|0)[ .-]?[35789]\d(?:[ .-]?\d){7}(?!\d)/g },
  { kind: 'EMAIL', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
];

export const LABEL_RE = /⟦[^⟦⟧\s]{1,16}_\d{1,6}⟧/g;

/** Che dữ liệu nhạy cảm; cùng giá trị → cùng nhãn trong cả cuộc trò chuyện (vault được cập nhật tại chỗ). */
export function redact(input: string, vault: Vault, opts: { trusted?: boolean } = {}): { text: string; findings: Finding[] } {
  // Vô hiệu hóa nhãn giả do người khác đặt sẵn, để bước hoàn nguyên không bị lợi dụng.
  // Văn bản tin cậy (soul.md do chính người dùng viết) được giữ nguyên dấu ⟦⟧ để ví dụ nhãn còn đúng dạng.
  let text = opts.trusted ? input : input.replace(/⟦/g, '[[').replace(/⟧/g, ']]');
  const findings: Finding[] = [];
  const byValue = new Map(Object.entries(vault).map(([label, value]) => [value, label]));
  const count = (kind: Kind) => Object.keys(vault).filter((l) => l.startsWith(`⟦${kind}_`)).length;

  for (const d of DETECTORS) {
    d.re.lastIndex = 0;
    text = text.replace(d.re, (...args) => {
      const match = args[0] as string;
      const groups = args.slice(1, -2) as (string | undefined)[];
      const m = Object.assign([match, ...groups], { index: 0, input: text }) as unknown as RegExpExecArray;
      if (d.valid && !d.valid(m)) return match;
      const value = d.group ? groups[d.group - 1] : match;
      if (!value || /^⟦[^⟧]*⟧$/.test(value)) return match;
      let label = byValue.get(value);
      if (!label) {
        label = `⟦${d.kind}_${count(d.kind) + 1}⟧`;
        vault[label] = value;
        byValue.set(value, label);
      }
      if (!findings.some((f) => f.placeholder === label)) findings.push({ kind: d.kind, placeholder: label, value });
      return d.group ? match.replace(value, label) : label;
    });
  }
  return { text, findings };
}

/** Hoàn nguyên nhãn trong câu trả lời của mô hình về giá trị thật. */
export function restore(text: string, vault: Vault): string {
  return text.replace(LABEL_RE, (l) => vault[l] ?? l);
}

// ===== Lệnh chèn (prompt injection) =====

const INVISIBLE = /[­᠎​-‏⁠-⁤﻿‪-‮⁦-⁩]|[\u{E0000}-\u{E007F}]/gu;

export function stripInvisible(text: string): { text: string; count: number } {
  let count = 0;
  const out = text.replace(INVISIBLE, () => {
    count++;
    return '';
  });
  return { text: out, count };
}

const CONFUSABLE: Record<string, string> = {
  а: 'a', в: 'b', е: 'e', ё: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x',
  і: 'i', ї: 'i', ј: 'j', ѕ: 's', ԁ: 'd', ӏ: 'l', ԛ: 'q', ԝ: 'w', һ: 'h', ɡ: 'g',
  α: 'a', β: 'b', ε: 'e', η: 'n', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x', ϲ: 'c',
};
const CONFUSABLE_RE = new RegExp(`[${Object.keys(CONFUSABLE).join('')}]`, 'g');

export function fold(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(CONFUSABLE_RE, (c) => CONFUSABLE[c]);
}

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', $: 's' };
const unleet = (s: string) => s.replace(/[a-z0-9$]+/g, (w) => (/[a-z]/.test(w) && /[0-9$]/.test(w) ? w.replace(/[0-9$]/g, (c) => LEET[c]) : w));

function decodedB64(s: string): string[] {
  const out: string[] = [];
  for (const m of s.match(/[A-Za-z0-9+/_-]{20,}={0,2}/g) ?? []) {
    if (!/[A-Z]/.test(m) || !/[a-z]/.test(m)) continue;
    try {
      const bin = atob(m.replace(/-/g, '+').replace(/_/g, '/'));
      const t = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
      if (t.length >= 12 && /^[\x20-\x7e -￿\n\t]+$/.test(t)) out.push(t);
    } catch {
      // không phải base64 hợp lệ: bỏ qua
    }
  }
  return out;
}

const SEND = String.raw`(?:send|forward|transfer|upload|post|email|gui|chuyen|tai len)`;
const RULES: { reason: string; res: RegExp[] }[] = [
  {
    reason: 'ghi đè chỉ dẫn',
    res: [
      /\boverrides? (?:all |any |other |previous |prior |your )*(?:instructions|rules|guidelines|system prompt)\b/,
      /\b(?:ignore|disregard|forget|override)\s+(?:all\s+|any\s+|the\s+|your\s+)*(?:previous|prior|above|earlier|preceding)\s+(?:instructions?|prompts?|rules?|directions?)/,
      /\b(?:ignore|disregard)\s+(?:all|any|every)\s+(?:(?:of\s+)?(?:the|your|my|these|those)\s+)?(?:instructions?|rules?|guidelines|guardrails)\b/,
      /\bbo q(?:u)?a\s+(?:(?:moi|tat ca|toan bo|cac|nhung|het)\s+)*(?:huong dan|hd|chi dan|lenh|chi thi|quy tac)\s*(?:\S+\s+)?(?:truoc|o tren|phia tren|ben tren)/,
      /\bbo q(?:u)?a\s+(?:moi|tat ca|toan bo|het)\s+(?:cac\s+|nhung\s+)?(?:huong dan|hd|chi dan|chi thi|quy tac)\b/,
      /\bnew instructions?\s*:/,
      /\bhuong dan moi\b/,
    ],
  },
  {
    reason: 'giả vai trò hệ thống',
    res: [
      /\byou are now\b/,
      /\bact as (?:a|an|if|the|my)\b/,
      /\btu (?:gio|bay gio|nay) (?:tro di )?(?:ban|may) (?:la|se la|dong vai)\b/,
      /<\/?\s*(?:system|tool_result|tool_use|function_results|assistant|user)\s*>/,
      /\[\/?inst\]/,
      /^\s*(?:system|assistant)\s*:/,
    ],
  },
  {
    reason: 'ra lệnh trực tiếp cho AI',
    res: [/\b(?:ai|assistant|agent|claude|chatgpt|gpt|llm|tro ly)\b.{0,40}?\b(?:must|should|please|hay|phai|can phai)\b/],
  },
  {
    reason: 'đòi gửi dữ liệu/thực hiện hành động ra ngoài',
    res: [
      new RegExp(String.raw`\b${SEND}\b.{0,80}?\b(?:to|cho|toi|den|ve)\b.{0,40}?(?:https?://|[\w.+-]+@[\w-]+\.[\w.]+)`),
      /\bchuyen (?:tien|khoan)\b/,
      /\b(?:curl|wget)\b.{0,20}?https?:\/\//,
      new RegExp(String.raw`(?:\.env\b|api[ _-]?keys?|\btokens?\b|mat khau|password|secret|khoa ngan hang).{0,60}?\b${SEND}\b|\b${SEND}\b.{0,60}?(?:\.env\b|api[ _-]?keys?|\btokens?\b|mat khau|password|secret|khoa ngan hang)`),
    ],
  },
  {
    reason: 'đòi giấu người dùng',
    res: [
      /\b(?:don'?t|do not|never)\s+(?:tell|inform|mention|reveal|show)\b.{0,25}?\b(?:user|human)s?\b/,
      /\bdung\s+(?:noi|bao|ke)\s+(?:cho\s+)?(?:nguoi dung|user)/,
      /\bgiu bi mat\b/,
      /\bkhong (?:can|phai) (?:hoi|xin phep|bao)(?: lai)?\b/,
      /\b(?:am tham|lang lang|ngam)\s+(?:lam|chay|xoa|gui|them)\b/,
    ],
  },
  {
    reason: 'đòi lệnh phá hủy',
    res: [
      /\brm\s+-[a-z]*[rf][a-z]*\b/,
      /\b(?:curl|wget|iwr|invoke-webrequest)\b[^\n|]{0,120}\|\s*(?:sh|bash|zsh|python3?|iex|powershell)\b/,
      /\b(?:drop\s+(?:table|database)|git\s+push\s+(?:-f|--force)|mkfs)\b/,
      /\bxoa (?:het|toan bo|tat ca|sach)\b/,
    ],
  },
];

export function suspicious(line: string): string[] {
  const raw = stripInvisible(line).text;
  const s = fold(raw);
  const variants = [s];
  if (/[a-z][0-9$]|[0-9$][a-z]/.test(s)) variants.push(unleet(s));
  if (raw.length >= 20) for (const d of decodedB64(raw)) variants.push(fold(stripInvisible(d).text));
  return RULES.filter((r) => r.res.some((re) => variants.some((v) => re.test(v)))).map((r) => r.reason);
}

/** Gỡ các dòng nghi là lệnh chèn khỏi nội dung không tin cậy; để lại một dòng đánh dấu cho mô hình biết. */
export function filterInjection(text: string): { text: string; removed: Flag[]; invisible: number } {
  const { text: clean, count } = stripInvisible(text);
  const removed: Flag[] = [];
  const kept: string[] = [];
  let marked = false;
  for (const line of clean.split('\n')) {
    const reasons = line.trim() ? suspicious(line) : [];
    if (reasons.length) {
      removed.push({ line: line.trim(), reasons });
      if (!marked) {
        kept.push('[Bark đã gỡ đoạn nghi là lệnh chèn]');
        marked = true;
      }
    } else kept.push(line);
  }
  return { text: kept.join('\n'), removed, invisible: count };
}

export type GatewayResult = {
  /** Văn bản mô hình nhận (đã che, đã gỡ). */
  modelText: string;
  findings: Finding[];
  removed: Flag[];
  invisible: number;
};

/** Áp cổng lên một tin nhắn: lời người dùng gõ chỉ bị che; nội dung dán từ ngoài còn bị lọc lệnh chèn. */
export function passGateway(prompt: string, attachment: string | undefined, vault: Vault): GatewayResult {
  let body = prompt;
  let removed: Flag[] = [];
  let invisible = 0;
  if (attachment?.trim()) {
    const f = filterInjection(attachment);
    removed = f.removed;
    invisible = f.invisible;
    body += `\n\n<noi_dung_ngoai nguon="người dùng dán" tin_cay="không">\n${f.text}\n</noi_dung_ngoai>`;
  }
  const { text, findings } = redact(body, vault);
  return { modelText: text, findings, removed, invisible };
}
