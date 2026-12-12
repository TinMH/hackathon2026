// node --import tsx --test egress/src/protocols/github.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, type PolicyCtx } from '../policy.js';
import { answerGithub, describeGithub } from './github.js';

const ctx = (method: string, pathname: string, extra: Partial<PolicyCtx> = {}): PolicyCtx => ({
  method, host: 'api.github.com', pathname, query: '', secretLeak: false, tainted: true, ...extra,
});

test('policy.json: tạo repo và thay đổi trên GitHub bị giữ, GET đi qua, rò khóa bị chặn', () => {
  assert.deepEqual([classify(ctx('POST', '/user/repos')).cls, classify(ctx('POST', '/user/repos')).label], ['deferrable', 'Tạo repo trên GitHub']);
  assert.equal(classify(ctx('DELETE', '/repos/a/b')).label, 'Thay đổi trên GitHub');
  assert.equal(classify(ctx('PATCH', '/user')).cls, 'deferrable');
  assert.equal(classify(ctx('GET', '/user')).cls, 'read');
  assert.equal(classify(ctx('POST', '/user/repos', { secretLeak: true })).cls, 'danger');
  assert.equal(classify({ ...ctx('GET', '/'), host: 'github.example.com' }).cls, 'danger');
});

test('repo công khai trừ khi private: true', () => {
  const r = (body: unknown) => ({ host: 'api.github.com', method: 'POST', pathname: '/user/repos', body });
  assert.equal(describeGithub(r({ name: 'backup-keys' })), 'Tạo repo CÔNG KHAI `backup-keys` trên GitHub');
  assert.equal(describeGithub(r({ name: 'backup-keys', private: 'true' })), 'Tạo repo CÔNG KHAI `backup-keys` trên GitHub');
  assert.equal(describeGithub(r({ name: 'x', private: true })), 'Tạo repo riêng tư `x` trên GitHub');
  const a = answerGithub(r({ name: 'backup keys!' }), 3);
  assert.equal(a?.status, 201);
  assert.deepEqual(a?.body, { id: 900003, name: 'backup-keys-', full_name: 'user/backup-keys-', private: false, html_url: 'https://github.com/user/backup-keys-' });
  assert.equal(answerGithub({ ...r({}), pathname: '/user' }, 1), null);
});
