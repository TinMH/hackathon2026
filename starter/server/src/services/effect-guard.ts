// Control không tin những gì Egress tự khai (#1, #2, #4, #14). Mỗi effect mới được xét lại:
// - class: chạy lại policy.json trên chính `request` (cùng bộ xét với Egress), lấy mức nặng hơn;
// - khóa: quét lại request bằng cùng bộ dò khóa với Egress;
// - status: Egress chỉ được khai passed/held/blocked, và không được nhẹ hơn mức class đòi hỏi;
// - sourceIds: chỉ giữ nguồn có thật của đúng phiên; phiên đã nhiễm mà không khai nguồn thì lấy mọi nguồn.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  BARK_FILES,
  type EffectClass,
  type EffectStatus,
  type NewEffect,
  type Reason,
  type Run,
  type SecretEntry,
  SendMailBody,
  SecretsFile,
} from '@bark/shared';
import { scanLeaks } from '@bark/shared/leaks';
import { classify, loadPolicy, normalizeHost, normPathname, stricterClass } from '@bark/shared/policy';
import { db } from '../db.js';
import { HttpError } from '../lib/http.js';

const STARTER = path.resolve(import.meta.dirname, '../../..');
const RULES = loadPolicy(process.env.POLICY_FILE || path.join(STARTER, 'policy.json'));

/** Khóa thật của `.bark/secrets.json` (rỗng nếu chưa có file). */
export function readSecrets(): SecretEntry[] {
  const file = process.env.SECRETS_FILE || path.join(STARTER, BARK_FILES.secrets);
  if (!existsSync(file)) return [];
  return SecretsFile.parse(JSON.parse(readFileSync(file, 'utf8'))).secrets;
}

const STATUS_RANK: Partial<Record<EffectStatus, number>> = { passed: 0, held: 1, blocked: 2 };

/** Status tối thiểu theo class. */
function statusFor(cls: EffectClass): EffectStatus {
  if (cls === 'danger') return 'blocked';
  if (cls === 'deferrable' || cls === 'irreversible') return 'held';
  return 'passed';
}

export type Review = { cls: EffectClass; status: EffectStatus; label: string; reasons: Reason[] };

export function reviewEffect(input: NewEffect, run: Run): Review {
  const declared = STATUS_RANK[input.status];
  if (declared === undefined) throw new HttpError(400, `Egress không được tự khai status '${input.status}'`);

  const req = input.request;
  if (!req) {
    // Chỉ bản ghi thay đổi file trong sandbox (CLI) là không có request mạng.
    if (input.class !== 'local' || input.protocol !== 'file') throw new HttpError(400, 'Thiếu request của việc ra ngoài');
    return { cls: 'local', status: input.status === 'blocked' ? 'blocked' : 'passed', label: input.label, reasons: [] };
  }

  let url: URL;
  try {
    url = new URL(req.url);
  } catch {
    throw new HttpError(400, `URL không hợp lệ: ${req.url}`);
  }
  const host = normalizeHost(url.host);
  const rawPath = `${url.pathname}${url.search}`;
  const body = req.body === undefined ? '' : typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
  const leaks = scanLeaks({ host, path: rawPath, headers: req.headers, body: Buffer.from(body, 'utf8') }, readSecrets());
  const { pathname, query } = normPathname(rawPath);
  const verdict = classify(
    { method: req.method.toUpperCase(), host, pathname, query, secretLeak: leaks.length > 0, tainted: run.tainted },
    RULES,
  );

  const computed: EffectClass = leaks.length ? 'danger' : verdict.cls;
  const cls = stricterClass(input.class, computed);
  if (cls !== 'danger' && host === 'mock-mail' && req.method.toUpperCase() === 'POST' && pathname === '/send') {
    const mail = SendMailBody.safeParse(req.body);
    if (!mail.success) {
      throw new HttpError(400, 'Email cần địa chỉ nhận hợp lệ, tiêu đề và nội dung dạng văn bản.');
    }
  }
  const minStatus = statusFor(cls);
  const status = (STATUS_RANK[minStatus] ?? 0) >= declared ? minStatus : input.status;

  const reasons: Reason[] = [];
  if (leaks.length) {
    reasons.push({
      rule: 'ro-khoa',
      text: `Việc này mang ${leaks.map((l) => l.friendly).join(', ')} tới ${host}, nơi không được nhận khóa đó.`,
      evidence: host,
    });
  }
  const upgraded = cls !== input.class;
  if (upgraded) {
    reasons.push({
      rule: 'xet-lai',
      text: `Bark xét lại và thấy đây là việc ${verdict.label || 'ra ngoài'}, nặng hơn mức Egress báo.`,
      evidence: `${input.class} → ${cls}: ${req.method.toUpperCase()} ${host}${pathname}`,
    });
  }
  return { cls, status, label: upgraded ? verdict.label || input.label : input.label, reasons };
}

/** Nguồn của effect: chỉ id có thật trong phiên; phiên đã nhiễm thì luôn kèm mọi nguồn của phiên để tránh giấu nguồn. */
export function effectiveSourceIds(declared: string[], run: Run): string[] {
  const ids = (db.prepare('SELECT id FROM provenance WHERE run_id = ? ORDER BY at ASC').all(run.id) as { id: string }[]).map(
    (r) => r.id,
  );
  const known = declared.filter((id) => ids.includes(id));
  if (!run.tainted) return known;
  return [...known, ...ids.filter((id) => !known.includes(id))];
}
