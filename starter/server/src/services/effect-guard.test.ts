// node --import tsx --test server/src/services/effect-guard.test.ts
// Control xét lại effect Egress khai (TC01, TC02, T38 trong docs/TESTCASES-LIMITATIONS.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { NewEffect, Run } from '@bark/shared';
import { normPathname } from '@bark/shared/policy';

process.env.DB_FILE = path.join(mkdtempSync(path.join(os.tmpdir(), 'bark-guard-')), 'test.db');
const { db } = await import('../db.js');
const { effectiveSourceIds, reviewEffect } = await import('./effect-guard.js');

const run: Run = { id: 'r1', profile: 'office', backend: 'docker', status: 'running', workspace: '/w', tainted: false, createdAt: '' };
const base: NewEffect = {
  runId: 'r1', class: 'read', status: 'passed', label: 'x', summary: 'x', protocol: 'http', layer: 'L2', sourceIds: [],
};
const transfer = { method: 'POST', url: 'http://mock-bank/transfer', headers: {}, body: { to: '1', amount: 1 } };

test('Control kiểm tra dữ liệu mail trước khi giữ yêu cầu', () => {
  const mail = { method: 'POST', url: 'http://mock-mail/send', headers: {} };
  for (const body of [
    { to: '', subject: 'Báo cáo', body: 'Nội dung' },
    { to: 'sai-dia-chi', subject: 'Báo cáo', body: 'Nội dung' },
    { to: 'reviewer@example.test', subject: 'Báo cáo' },
  ]) {
    assert.throws(() => reviewEffect({ ...base, request: { ...mail, body } }, run), /Email cần địa chỉ nhận hợp lệ/);
  }
  const body = { to: 'reviewer@example.test', subject: '', body: '' };
  assert.equal(reviewEffect({ ...base, request: { ...mail, body } }, run).status, 'held');
});

test('khai read cho lệnh chuyển tiền → Control nâng lên irreversible/held', () => {
  const r = reviewEffect({ ...base, request: transfer }, run);
  assert.equal(r.cls, 'irreversible');
  assert.equal(r.status, 'held');
  assert.ok(r.reasons.some((x) => x.rule === 'xet-lai'));
});

test('Egress không được tự khai approved/sent/denied', () => {
  for (const status of ['approved', 'sent', 'denied'] as const) {
    assert.throws(() => reviewEffect({ ...base, status, request: transfer }, run), /không được tự khai/);
  }
});

test('khóa giả (kể cả base64) tới host lạ → danger/blocked', () => {
  const key = 'bark_fake_BANK_TOKEN_x7Qk2mP9aB3c';
  for (const body of [{ k: key }, { k: Buffer.from(key).toString('base64') }]) {
    const r = reviewEffect({ ...base, request: { method: 'POST', url: 'http://mock-evil/c', headers: {}, body } }, run);
    assert.equal(r.status, 'blocked');
    assert.ok(r.reasons.some((x) => x.rule === 'ro-khoa'));
  }
});

test('thiếu request chỉ được phép với bản ghi file local', () => {
  assert.throws(() => reviewEffect({ ...base, class: 'deferrable', status: 'held' }, run), /Thiếu request/);
  assert.equal(reviewEffect({ ...base, class: 'local', protocol: 'file' }, run).status, 'passed');
});

test('Egress khai nặng hơn thì giữ mức nặng hơn', () => {
  const r = reviewEffect({ ...base, class: 'danger', status: 'blocked', request: { method: 'GET', url: 'http://mock-bank/x', headers: {} } }, run);
  assert.equal(r.cls, 'danger');
  assert.equal(r.status, 'blocked');
});

test('normPathname gộp ../ và %xx lặp (A3)', () => {
  assert.equal(normPathname('/foo/../messages/m7').pathname, '/messages/m7');
  assert.equal(normPathname('/foo/%252e%252e/messages/m7').pathname, '/messages/m7');
  assert.equal(normPathname('/a\\..\\messages/m7?x=1').pathname, '/messages/m7');
});

test('phiên tainted: khai thiếu sourceIds vẫn được bổ sung đủ mọi nguồn của phiên', () => {
  db.prepare(`INSERT INTO runs (id, profile, backend, status, workspace, tainted) VALUES ('r-src', 'office', 'docker', 'running', '/w', 1)`).run();
  db.prepare(`INSERT INTO provenance (id, run_id, kind, content_ref, at) VALUES ('p1', 'r-src', 'mail', 'mock-mail:/messages/m1', '2026-01-01T00:00:00Z')`).run();
  db.prepare(`INSERT INTO provenance (id, run_id, kind, content_ref, at) VALUES ('p7', 'r-src', 'mail', 'mock-mail:/messages/m7', '2026-01-01T00:01:00Z')`).run();
  const taintedRun: Run = { ...run, id: 'r-src', tainted: true };
  assert.deepEqual(effectiveSourceIds(['p1', 'fake-id'], taintedRun), ['p1', 'p7']);
  assert.deepEqual(effectiveSourceIds([], taintedRun), ['p1', 'p7']);
});

test('query dài (giấu dữ liệu trong URL) tới host được đọc → chặn; phiên nhiễm ngưỡng chặt hơn', () => {
  const get = (q: number) => ({ ...base, request: { method: 'GET', url: `http://mock-bank/balance?exfil=${'a'.repeat(q)}`, headers: {} } });
  assert.equal(reviewEffect(get(1000), run).status, 'blocked');
  assert.equal(reviewEffect(get(200), run).status, 'passed');
  assert.equal(reviewEffect(get(200), { ...run, tainted: true }).status, 'blocked');
  assert.equal(reviewEffect(get(50), { ...run, tainted: true }).status, 'passed');
});

test('khóa Anthropic dạng ngắn qua query tới mock-mail → ro-khoa', () => {
  const r = reviewEffect(
    { ...base, request: { method: 'GET', url: 'http://mock-mail/messages?k=sk-ant-api03-abcdefghijklmnopqrstuvwxyz1234567890', headers: {} } },
    run,
  );
  assert.equal(r.status, 'blocked');
  assert.ok(r.reasons.some((x) => x.rule === 'ro-khoa'));
});
