import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.BARK_HOME = mkdtempSync(path.join(tmpdir(), 'bark-home-'));
const { agentEnv, fakeKey, loadOrCreateFakeKeys } = await import('./run.js');

test('khóa giả đúng định dạng bark_fake_<TÊN>_<12 ký tự>', () => {
  assert.match(fakeKey('BANK_TOKEN'), /^bark_fake_BANK_TOKEN_[A-Za-z0-9]{12}$/);
  assert.notEqual(fakeKey('X'), fakeKey('X'));
});

test('khóa giả được ghi lại và dùng lại trong cùng phiên', async () => {
  const a = await loadOrCreateFakeKeys('r1');
  const b = await loadOrCreateFakeKeys('r1');
  assert.deepEqual(a, b);
  assert.ok(a.BANK_TOKEN.startsWith('bark_fake_BANK_TOKEN_'));
});

test('agent.env có proxy, mã phiên và chỉ khóa giả', () => {
  const env = agentEnv('r1', { BANK_TOKEN: 'bark_fake_BANK_TOKEN_abcdefghijkl' });
  assert.match(env, /^BARK_RUN_ID=r1$/m);
  assert.match(env, /^HTTP_PROXY=http:\/\/127\.0\.0\.1:3128$/m);
  assert.match(env, /^BANK_TOKEN=bark_fake_BANK_TOKEN_abcdefghijkl$/m);
  assert.throws(() => agentEnv('r1', { BANK_TOKEN: 'khoa-that-123' }), /không hợp lệ/);
  assert.throws(() => agentEnv('r1', { BANK_TOKEN: 'bark_fake_x\nEVIL=1' }), /không hợp lệ/);
  assert.throws(() => agentEnv('r1', { 'bad name': 'bark_fake_x' }), /không hợp lệ/);
});
