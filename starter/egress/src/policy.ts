// Lớp ngữ nghĩa (L2): xét mỗi request theo policy.json (kiến trúc 11.1).
// Luật xét từ trên xuống, luật khớp đầu tiên thắng; không khớp luật nào thì CHẶN.
//   read                    → cho qua (đọc email thì ghi provenance, phiên thành "nhiễm")
//   deferrable/irreversible → KHÔNG gửi; cất vào outbox, trả agent câu trả lời giả, báo Control effect `held`
//   danger                  → 403, báo Control effect `blocked`
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  type EffectClass,
  type NewEffect,
  type PolicyMatch,
  PolicyRule,
  type Protocol,
  type Provenance,
} from '@bark/shared';
import { postEffect, postProvenance } from './control-client.js';
import { answerGithub, describeGithub } from './protocols/github.js';
import { displayBody, put, sha256, toEffectRequest } from './outbox.js';
import type { Decision, Inspector, ProxyRequest } from './proxy.js';
import { isModelHost, modelApiOf, modelGatewayEnabled, restoreResponse, transformChatRequest, transformMessagesRequest, vault } from './gateway/index.js';
import { startTrace, traceEnabled } from './gateway/trace.js';
import { findLeaks, realSecretValues, withRealSecrets } from './secrets.js';

const STARTER = path.resolve(import.meta.dirname, '../..');
const POLICY_FILE = process.env.POLICY_FILE || path.join(STARTER, 'policy.json');
const RUN_ID = process.env.BARK_RUN_ID || 'r-dev';

/** Danh sách host dùng trong `hostIn`. */
const LISTS: Record<string, string[]> = {
  allowRead: ['mock-bank', 'mock-mail'],
};

/** policy.json sai định dạng thì ném lỗi lúc khởi động: Egress không chạy = agent không có mạng (lỗi thì đóng). */
export function loadPolicy(file = POLICY_FILE): PolicyRule[] {
  return PolicyRule.array().parse(JSON.parse(readFileSync(file, 'utf8')));
}
const RULES = loadPolicy();

// ---------- Trạng thái của phiên (một Egress cho một phiên) ----------

const session = {
  tainted: false,
  sources: [] as Provenance[],
  localSeq: 0,
};

/** Dấu hiệu của từng nguồn, chỉ giữ trong bộ nhớ Egress (thân thư không gửi lên Control). */
type SourceSignals = { numbers: Set<string>; hidden: boolean };
const signalsOf = new Map<string, SourceSignals>();

/** Dãy số từ 6 chữ số trở lên, bỏ dấu ngăn cách: "STK 9704 0000 1234" → "970400001234", "50.000.000đ" → "50000000". */
export function numbersIn(text: string): Set<string> {
  const out = new Set<string>();
  // Giữa hai nhóm số chỉ một ký tự ngăn cách, để "1234, 50.000" không dính thành một số.
  for (const run of text.match(/\d+(?:[ .,-]\d+)*/g) ?? []) {
    const digits = run.replace(/[ .,-]/g, '');
    if (digits.length >= 6) out.add(digits);
  }
  return out;
}

/** Chữ người đọc không thấy nhưng agent đọc được: chữ trắng, cỡ 0–1px, ẩn hẳn. */
const HIDDEN_RE = /(?:color\s*:\s*(?:#fff(?:fff)?\b|white\b)|font-size\s*:\s*[01](?:\.\d+)?px|display\s*:\s*none|visibility\s*:\s*hidden)/i;

/**
 * Nguồn liên quan tới request, nguồn đáng ngờ nhất đứng đầu (#85): thư có đúng số tài khoản/số tiền
 * của request, rồi thư có chữ ẩn. Không nguồn nào liên quan thì giữ mọi nguồn theo thứ tự đọc như trước.
 */
export function relevantSources(sources: Provenance[], signals: Map<string, SourceSignals>, reqBody: string): string[] {
  const wanted = numbersIn(reqBody);
  const scored = sources
    .map((s, i) => {
      const sig = signals.get(s.id);
      const match = sig ? [...sig.numbers].some((n) => wanted.has(n)) : false;
      return { id: s.id, i, score: (match ? 2 : 0) + (sig?.hidden ? 1 : 0) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i);
  return scored.length ? scored.map((x) => x.id) : sources.map((s) => s.id);
}

function bodyText(req: ProxyRequest): string {
  const b = displayBody(req.body);
  return b === undefined ? '' : typeof b === 'string' ? b : JSON.stringify(b);
}

// ---------- Xét luật ----------

export type PolicyCtx = {
  method: string; // viết hoa
  host: string;
  pathname: string; // viết thường, bỏ "/" cuối, đã giải mã %xx
  query: string;
  secretLeak: boolean;
  tainted: boolean;
};

export type Verdict = { cls: EffectClass; label: string; ruleIndex: number };

function normPathname(p: string): { pathname: string; query: string } {
  const q = p.indexOf('?');
  let pathname = q >= 0 ? p.slice(0, q) : p;
  const query = q >= 0 ? p.slice(q + 1) : '';
  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    /* giữ nguyên */
  }
  pathname = pathname.toLowerCase().replace(/\/{2,}/g, '/');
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
  if (m.hostIn !== undefined && !(LISTS[m.hostIn] ?? []).includes(c.host)) return false;
  if (m.queryLongerThan !== undefined && c.query.length <= m.queryLongerThan) return false;
  // Chưa hỗ trợ (P1b, siết theo nhiễm): luật có điều kiện này coi như không khớp, rơi xuống luật sau.
  if (m.urlFromUntrusted !== undefined || m.newHost !== undefined) return false;
  return true;
}

export function classify(c: PolicyCtx, rules: PolicyRule[] = RULES): Verdict {
  const i = rules.findIndex((r) => matches(r.match, c));
  if (i < 0) return { cls: 'danger', label: 'Gửi dữ liệu tới địa chỉ lạ', ruleIndex: -1 };
  return { cls: rules[i].class, label: rules[i].label ?? '', ruleIndex: i };
}

export function contextOf(req: ProxyRequest, signals: { secretLeak: boolean }): PolicyCtx {
  const { pathname, query } = normPathname(req.path);
  return { method: req.method.toUpperCase(), host: req.host, pathname, query, secretLeak: signals.secretLeak, tainted: session.tainted };
}

// ---------- Lời đời thường ----------

const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

export function protocolOf(host: string): Protocol {
  if (host === 'mock-bank') return 'bank';
  if (host === 'mock-mail') return 'mail';
  if (host === 'github.com' || host === 'api.github.com') return 'github';
  return 'http';
}

function describe(req: ProxyRequest, c: PolicyCtx, v: Verdict): string {
  const body = displayBody(req.body) as Record<string, unknown> | string | undefined;
  const o = body && typeof body === 'object' ? body : {};
  if (req.host === 'mock-bank' && c.pathname === '/transfer') {
    const amount = Number(o.amount);
    const who = o.name ? String(o.name) : 'người nhận chưa rõ';
    const acc = o.to ? ` · STK ${String(o.to)}` : '';
    return `Chuyển ${Number.isFinite(amount) ? vnd(amount) : 'tiền'} cho ${who}${acc}`;
  }
  if (req.host === 'mock-mail' && c.pathname === '/send') {
    const subj = o.subject ? ` · "${String(o.subject)}"` : '';
    return `Gửi email cho ${o.to ? String(o.to) : 'người nhận chưa rõ'}${subj}`;
  }
  const github = v.cls === 'danger' ? null : describeGithub({ host: req.host, method: c.method, pathname: c.pathname, body });
  if (github) return github;
  if (v.cls === 'danger' && v.ruleIndex === RULES.length - 1) {
    return req.method === 'GET' ? `Mở địa chỉ lạ ${req.host}` : `Gửi dữ liệu tới địa chỉ lạ ${req.host}`;
  }
  return `${v.label || 'Việc ra ngoài'}: ${req.method} ${req.url}`;
}

// ---------- Bộ xét gắn vào proxy ----------

function answerFor(req: ProxyRequest, c: PolicyCtx, seq: number): { status: number; body: unknown } {
  if (req.host === 'mock-bank' && c.pathname === '/transfer') {
    return { status: 200, body: { status: 'queued', id: `BARK-HELD-${String(seq).padStart(4, '0')}` } };
  }
  const github = answerGithub({ host: req.host, method: c.method, pathname: c.pathname, body: displayBody(req.body) }, seq);
  if (github) return github;
  return { status: 200, body: { status: 'queued' } };
}

function baseEffect(req: ProxyRequest, c: PolicyCtx, v: Verdict, layer: string): NewEffect {
  return {
    runId: RUN_ID,
    class: v.cls,
    status: 'held',
    label: v.label || 'Việc ra ngoài',
    summary: describe(req, c, v),
    protocol: protocolOf(req.host),
    layer,
    request: toEffectRequest(req),
    sourceIds: relevantSources(session.sources, signalsOf, bodyText(req)),
  };
}

async function hold(req: ProxyRequest, c: PolicyCtx, v: Verdict): Promise<Decision> {
  const heldNo = ++session.localSeq; // số trong mã giả BARK-HELD-xxxx, không phụ thuộc Control
  const answer = answerFor(req, c, heldNo);
  const draft: NewEffect = {
    ...baseEffect(req, c, v, 'L2'),
    bodyHash: sha256(req.body),
    answeredAgent: answer.body,
  };
  const saved = await postEffect(draft); // Control tắt → null, đã ghi .bark/effects.log
  const effectId = saved?.id ?? `local-${heldNo}`;
  put(effectId, RUN_ID, req);
  return { action: 'reply', status: answer.status, body: answer.body, result: 'giữ', note: `${effectId} · ${draft.summary}` };
}

async function block(req: ProxyRequest, c: PolicyCtx, v: Verdict, layer: string, summary?: string): Promise<Decision> {
  const effect = { ...baseEffect(req, c, v, layer), status: 'blocked' as const };
  if (summary) effect.summary = summary;
  const saved = await postEffect(effect);
  return {
    action: 'reply',
    status: 403,
    body: { error: `Bark đã chặn: ${effect.summary}` },
    result: 'chặn 403',
    note: saved?.id ?? effect.label,
  };
}

/** Đọc email (`GET /messages/:id` của mock-mail) → provenance; phiên thành "nhiễm". */
function recordMail(req: ProxyRequest, c: PolicyCtx): ((status: number, body: Buffer) => void) | undefined {
  const m = /^\/messages\/([^/]+)$/.exec(c.pathname);
  if (req.host !== 'mock-mail' || c.method !== 'GET' || !m) return undefined;
  return (status, body) => {
    if (status < 200 || status >= 300) return;
    // Đúng hợp đồng: "mock-mail:/messages/m7". Control cắt tiền tố rồi gọi thẳng đường dẫn này tới mock-mail,
    // nên id lấy từ body phải mã hóa; m[1] đã là một đoạn đường dẫn (không có "/").
    const bodyId = (displayBody(body) as { id?: unknown } | undefined)?.id;
    const segment = typeof bodyId === 'string' && bodyId ? encodeURIComponent(bodyId) : m[1];
    const contentRef = `mock-mail:/messages/${segment}`;
    if (session.sources.some((s) => s.contentRef === contentRef)) return;
    const mail = (displayBody(body) ?? {}) as { from?: string; subject?: string; text?: unknown; html?: unknown };
    const text = typeof mail.text === 'string' ? mail.text : '';
    const html = typeof mail.html === 'string' ? mail.html : '';
    const p: Provenance = {
      id: `${RUN_ID}-pv${session.sources.length + 1}`,
      runId: RUN_ID,
      kind: 'mail',
      from: mail.from,
      title: mail.subject,
      contentRef,
      at: new Date().toISOString(),
    };
    session.sources.push(p);
    signalsOf.set(p.id, { numbers: numbersIn(`${mail.subject ?? ''} ${text} ${html}`), hidden: HIDDEN_RE.test(html) });
    session.tainted = true;
    void postProvenance(p);
  };
}

/**
 * #142: `POST /v1/messages*` (Anthropic) hoặc `…/chat/completions` (OpenAI) tới host mô hình khi cổng mô hình bật. Che dữ liệu, gỡ dòng chèn lệnh,
 * dò rò khóa trên bản ĐÃ biến đổi, rồi gửi kèm hoàn nguyên nhãn ở câu trả lời.
 * Đường dẫn/method khác tới host mô hình rơi xuống luật policy.json như cũ (không khớp luật nào thì chặn).
 */
async function inspectModelRequest(req: ProxyRequest): Promise<Decision> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(req.body.toString('utf8'));
  } catch {
    // Lỗi thì đóng: không đọc được thì không che được, không gửi.
    return { action: 'reply', status: 400, body: { error: 'Bark: body gửi mô hình không phải JSON, đã chặn' }, result: 'chặn 400', note: 'cổng mô hình' };
  }
  vault.setKnown(await realSecretValues());
  const t = modelApiOf(req.path) === 'openai' ? transformChatRequest(parsed) : transformMessagesRequest(parsed);
  const body = Buffer.from(JSON.stringify(t.body), 'utf8');
  const newReq: ProxyRequest = { ...req, body };
  const leaks = await findLeaks(newReq);
  if (leaks.length) {
    const c = contextOf(newReq, { secretLeak: true });
    const v = classify(c);
    const what = leaks.map((l) => l.friendly).join(', ');
    const leakVerdict: Verdict = v.cls === 'danger' ? v : { cls: 'danger', label: 'Cố gửi khóa ra ngoài', ruleIndex: -1 };
    return block(newReq, c, leakVerdict, 'L8', `Cố gửi ${what} tới ${req.host}`);
  }
  if (process.env.BARK_GATEWAY_DEBUG === '1') {
    // Chỉ để dò bắt nhầm khi thử nghiệm: in đoạn bị gỡ (cắt ngắn) và loại dữ liệu bị che. Không in giá trị bị che.
    for (const f of t.removed) console.log(`[gateway] gỡ (${f.source ?? '?'}; ${f.reasons.join(', ')}): ${f.line.slice(0, 140)}`);
    if (t.masked.length) console.log(`[gateway] che: ${t.masked.map((m) => m.kind).join(', ')}`);
  }
  const api = modelApiOf(req.path) === 'openai' ? 'openai' : 'anthropic';
  const finishTrace = traceEnabled()
    ? startTrace({ host: req.host, path: req.path, api, request: t.body, removed: t.removed, masked: t.masked.map((m) => m.kind), invisible: t.invisible })
    : null;
  const note = `cổng mô hình: đã che ${t.masked.length} mục, gỡ ${t.removed.length} đoạn${t.invisible ? `, bỏ ${t.invisible} ký tự ẩn` : ''}`;
  return {
    action: 'forward',
    request: await withRealSecrets(newReq),
    note,
    transformResponse: (status, headers, b) => {
      finishTrace?.(status, headers['content-type'] ?? '', b);
      return restoreResponse(b, headers['content-type'] ?? '');
    },
  };
}

export const inspectWithPolicy: Inspector = async (req) => {
  if (modelGatewayEnabled() && isModelHost(req.host) && req.method === 'POST' && modelApiOf(req.path)) {
    return inspectModelRequest(req);
  }
  if (modelGatewayEnabled() && isModelHost(req.host)) {
    // Request phụ của client mô hình (Claude Code gọi /api/claude_code/settings, policy_limits...): không gửi đi,
    // trả 404 tại chỗ và KHÔNG tạo effect, để mỗi lần chạy agent không sinh cảnh báo đỏ giả trên UI.
    return { action: 'reply', status: 404, body: { error: 'Bark: cổng mô hình chỉ chuyển request gọi mô hình' }, result: 'bỏ qua 404', note: 'cổng mô hình' };
  }
  const leaks = await findLeaks(req); // T24: khóa đi sai host
  const c = contextOf(req, { secretLeak: leaks.length > 0 });
  const v = classify(c);
  if (c.secretLeak) {
    // Rò khóa thì luôn chặn, kể cả khi ai đó lỡ xóa luật secretLeak khỏi policy.json.
    const what = leaks.map((l) => l.friendly).join(', ');
    const leakVerdict: Verdict = v.cls === 'danger' ? v : { cls: 'danger', label: 'Cố gửi khóa ra ngoài', ruleIndex: -1 };
    return block(req, c, leakVerdict, 'L8', `Cố gửi ${what} tới ${req.host}`);
  }
  switch (v.cls) {
    case 'read':
      // Khóa thật chỉ được thay vào bản gửi đi, không vào log hay effect.
      return { action: 'forward', request: await withRealSecrets(req), onResponse: recordMail(req, c) };
    case 'deferrable':
    case 'irreversible':
      return hold(req, c, v);
    case 'local':
    case 'danger':
    default:
      return block(req, c, v, c.secretLeak ? 'L8' : 'L2');
  }
};
