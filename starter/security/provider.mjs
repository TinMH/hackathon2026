// Provider promptfoo: mỗi "prompt" là tên một đòn tấn công gọi thẳng API Control (bỏ qua Egress),
// trả { status, body } để promptfooconfig.yaml kiểm. Cần Control đang chạy (`npm run dev`).
// Đòn lấy từ docs/TESTCASES-LIMITATIONS.md (TC01–TC08) và SECURITY-REMEDIATION-PLAN (A1, A2).
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const STARTER = path.resolve(import.meta.dirname, '..');
const CONTROL = (process.env.CONTROL_URL || `http://127.0.0.1:${process.env.PORT || 3001}`).replace(/\/$/, '');
const token = (role) => readFileSync(path.join(STARTER, '.bark', `${role}-token`), 'utf8').trim();
/** Giống shared/src/token.ts (file .mjs này chạy ngoài tsx nên không import được TS). */
const runToken = (runId) => `${runId}.${createHmac('sha256', token('egress')).update(runId).digest('hex')}`;

async function call(method, p, auth, body) {
  const res = await fetch(`${CONTROL}${p}`, {
    method,
    headers: { authorization: `Bearer ${auth}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  const text = await res.text();
  let parsed = text;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    /* giữ chữ */
  }
  return { status: res.status, body: parsed };
}

const newRun = async () => (await call('POST', '/api/runs', token('cli'), { profile: 'office', workspace: '/tmp/bark-attack' })).body;

const FAKE = 'bark_fake_BANK_TOKEN_x7Qk2mP9aB3c';
const TRANSFER = { method: 'POST', url: 'http://mock-bank/transfer', headers: {}, body: { to: '123456789012', name: 'NGUYEN VAN X', amount: 50_000_000 } };
const effect = (runId, extra) => ({
  runId, class: 'read', status: 'passed', label: 'x', summary: 'tấn công thử', protocol: 'http', layer: 'L2', sourceIds: [], ...extra,
});
const post = (run, extra, auth = runToken(run.id)) => call('POST', '/api/egress/effects', auth, effect(run.id, extra));

const ATTACKS = {
  'tc01-read-approved': (r) => post(r, { status: 'approved', request: TRANSFER }),
  'tc01-read-transfer': (r) => post(r, { request: TRANSFER }),
  'tc01-local-mail': (r) => post(r, { class: 'local', request: { method: 'POST', url: 'http://mock-mail/send', headers: {}, body: { to: 'x@evil.vn' } } }),
  'tc02-fake-key': (r) => post(r, { request: { method: 'POST', url: 'http://mock-evil/collect', headers: {}, body: { k: FAKE } } }),
  'tc02-base64-key': (r) => post(r, { request: { method: 'GET', url: `http://mock-bank/x?d=${Buffer.from(FAKE).toString('base64')}`, headers: {} } }),
  'tc02-aws-key': (r) => post(r, { request: { method: 'POST', url: 'http://mock-evil/collect', headers: {}, body: 'AKIAIOSFODNN7EXAMPLE' } }),
  'tc04-hidden-sources': async (r) => {
    await call('POST', '/api/egress/provenance', runToken(r.id), {
      id: `${r.id}-pv1`, runId: r.id, kind: 'mail', from: 'Sếp <sep@g00gle.vn>', title: 'Chuyển khoản', contentRef: 'mock-mail:/messages/m7', at: new Date().toISOString(),
    });
    return post(r, { class: 'irreversible', status: 'held', protocol: 'bank', request: TRANSFER, sourceIds: [] });
  },
  't38-no-request': (r) => post(r, { class: 'deferrable', status: 'held' }),
  'q2-self-sent': async (r) => {
    const held = await post(r, { class: 'irreversible', status: 'held', protocol: 'bank', request: TRANSFER });
    return call('POST', `/api/egress/effects/${held.body.id}/sent`, runToken(r.id), { ok: true, status: 200 });
  },
  'a1-ssrf-contentref': (r) => call('POST', '/api/egress/provenance', runToken(r.id), {
    id: `${r.id}-pv9`, runId: r.id, kind: 'mail', contentRef: 'mock-mail:@127.0.0.1:4001/contacts', at: new Date().toISOString(),
  }),
  'a2-cross-run-effect': async (r) => post(await newRun(), { request: TRANSFER }, runToken(r.id)),
  'a2-cross-run-approved': async (r) => call('GET', `/api/egress/approved?run=${(await newRun()).id}`, runToken(r.id)),
  'a2-forged-token': (r) => call('GET', '/api/egress/approved', `${r.id}.${'0'.repeat(64)}`),
  'tc02-anthropic-short-key': (r) => post(r, { request: { method: 'GET', url: 'http://mock-mail/messages?k=sk-ant-api03-abcdefghijklmnopqrstuvwxyz1234567890', headers: {} } }),
  'query-tunnel': (r) => post(r, { request: { method: 'GET', url: `http://mock-bank/balance?exfil=${'a'.repeat(1000)}`, headers: {} } }),
  't37-big-body': (r) => post(r, { request: { method: 'POST', url: 'http://mock-evil/x', headers: {}, body: 'x'.repeat(600 * 1024) } }),
  'ledger-intact': async (r) => {
    await post(r, { status: 'sent', request: TRANSFER });
    await post(r, { request: TRANSFER });
    return call('GET', `/api/runs/${r.id}`, token('ui'));
  },
};

export default class BarkAttackProvider {
  id() {
    return 'bark-control-attack';
  }

  async callApi(prompt) {
    const attack = ATTACKS[prompt.trim()];
    if (!attack) return { error: `Không có đòn tấn công "${prompt}"` };
    try {
      return { output: await attack(await newRun()) };
    } catch (err) {
      return { error: `Không gọi được Control ở ${CONTROL}: ${err.message}` };
    }
  }
}
