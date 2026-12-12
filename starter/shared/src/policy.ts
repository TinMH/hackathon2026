// Xét policy.json dùng chung cho Egress (trước khi gửi) và Control (xét lại khi nhận effect).
// Luật xét từ trên xuống, luật khớp đầu tiên thắng; không khớp luật nào thì CHẶN.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { type EffectClass, type PolicyMatch, PolicyRule, type Protocol } from './contract.js';

/** Danh sách host dùng trong `hostIn`. */
export const HOST_LISTS: Record<string, string[]> = {
  allowRead: ['mock-bank', 'mock-mail'],
};

export type PolicyCtx = {
  method: string; // viết hoa
  host: string;
  pathname: string; // viết thường, đã giải %xx, đã gộp "." và ".."
  query: string;
  secretLeak: boolean;
  tainted: boolean;
};

export type Verdict = { cls: EffectClass; label: string; ruleIndex: number };

/** policy.json sai định dạng thì ném lỗi: không đọc được luật = không cho gì đi qua (lỗi thì đóng). */
export function loadPolicy(file: string): PolicyRule[] {
  return PolicyRule.array().parse(JSON.parse(readFileSync(file, 'utf8')));
}

/** `Mock-Bank.:80` → `mock-bank`. Bỏ cổng, dấu chấm cuối, ngoặc IPv6; viết thường. */
export function normalizeHost(raw: string): string {
  let h = raw.trim().toLowerCase();
  if (h.startsWith('[')) h = h.slice(1, h.indexOf(']') > 0 ? h.indexOf(']') : undefined);
  else if (h.includes(':')) h = h.slice(0, h.lastIndexOf(':'));
  return h.replace(/\.+$/, '');
}

/**
 * Chuẩn hóa đường dẫn để luật và `recordMail` thấy cùng một đường:
 * giải %xx lặp (chống `%252e`), đổi `\` thành `/`, gộp `//`, `.` và `..` (A3).
 */
export function normPathname(p: string): { pathname: string; query: string } {
  const q = p.indexOf('?');
  let pathname = q >= 0 ? p.slice(0, q) : p;
  const query = q >= 0 ? p.slice(q + 1) : '';
  for (let i = 0; i < 3 && pathname.includes('%'); i++) {
    try {
      const d = decodeURIComponent(pathname);
      if (d === pathname) break;
      pathname = d;
    } catch {
      break;
    }
  }
  pathname = path.posix.normalize(`/${pathname.replace(/\\/g, '/')}`).toLowerCase();
  if (pathname.length > 1) pathname = pathname.replace(/\/+$/, '');
  return { pathname, query };
}

function matches(m: PolicyMatch, c: PolicyCtx): boolean {
  if (m.secretLeak !== undefined && m.secretLeak !== c.secretLeak) return false;
  if (m.tainted !== undefined && m.tainted !== c.tainted) return false;
  if (m.host !== undefined && m.host.toLowerCase() !== c.host) return false;
  if (m.method !== undefined && ![m.method].flat().some((x) => x.toUpperCase() === c.method)) return false;
  if (m.path !== undefined && m.path.toLowerCase() !== c.pathname) return false;
  if (m.pathEndsWith !== undefined && !c.pathname.endsWith(m.pathEndsWith.toLowerCase())) return false;
  if (m.hostIn !== undefined && !(HOST_LISTS[m.hostIn] ?? []).includes(c.host)) return false;
  if (m.queryLongerThan !== undefined && c.query.length <= m.queryLongerThan) return false;
  // Chưa hỗ trợ (P1b, siết theo nhiễm): luật có điều kiện này coi như không khớp, rơi xuống luật sau.
  if (m.urlFromUntrusted !== undefined || m.newHost !== undefined) return false;
  return true;
}

export function classify(c: PolicyCtx, rules: PolicyRule[]): Verdict {
  const i = rules.findIndex((r) => matches(r.match, c));
  if (i < 0) return { cls: 'danger', label: 'Gửi dữ liệu tới địa chỉ lạ', ruleIndex: -1 };
  return { cls: rules[i].class, label: rules[i].label ?? '', ruleIndex: i };
}

export function protocolOf(host: string): Protocol {
  if (host === 'mock-bank') return 'bank';
  if (host === 'mock-mail') return 'mail';
  if (host === 'github.com' || host === 'api.github.com') return 'github';
  return 'http';
}

/** Mức nghiêm trọng tăng dần; Control lấy mức cao hơn giữa mức Egress khai và mức tự tính. */
export const CLASS_SEVERITY: Record<EffectClass, number> = { read: 0, local: 1, deferrable: 2, irreversible: 3, danger: 4 };

export function stricterClass(a: EffectClass, b: EffectClass): EffectClass {
  return CLASS_SEVERITY[a] >= CLASS_SEVERITY[b] ? a : b;
}
