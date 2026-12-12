// node --import tsx --test egress/src/secrets.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ProxyRequest } from './proxy.js';

// Khóa thật từ file tạm; Control trỏ tới cổng không ai nghe để rơi về file.
const dir = mkdtempSync(path.join(tmpdir(), 'bark-secrets-'));
const SECRETS_FILE = path.join(dir, 'secrets.json');
writeFileSync(SECRETS_FILE, JSON.stringify({
  secrets: [
    { name: 'BANK_TOKEN', value: 'real-bank-token-123456', hosts: ['mock-bank'] },
    { name: 'GITHUB_TOKEN', value: 'ghp_realtoken_abcdef', hosts: ['api.github.com'] },
  ],
}));
process.env.SECRETS_FILE = SECRETS_FILE;
process.env.CONTROL_URL = 'http://127.0.0.1:9';
const { findLeaks } = await import('./secrets.js');

const FAKE = 'bark_fake_BANK_TOKEN_x7Qk2mP9aB3c';
const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');
const req = (host: string, method: string, p: string, body: string | object = '', headers: Record<string, string> = {}): ProxyRequest => {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return { method, host, path: p, url: `https://${host}${p}`, headers, body: Buffer.from(text, 'utf8') };
};
const names = async (r: ProxyRequest) => (await findLeaks(r)).map((l) => l.name).sort();

test('khóa giả chữ thường tới host lạ: rò (như trước)', async () => {
  assert.deepEqual(await names(req('api.github.com', 'POST', '/user/repos', { description: `BANK_TOKEN=${FAKE}` })), ['BANK_TOKEN']);
});

test('#96: GitHub contents API, content base64 chứa khóa giả → rò', async () => {
  const r = req('api.github.com', 'PUT', '/repos/u/r/contents/.env', { message: 'add env', content: b64(`BANK_TOKEN=${FAKE}\n`) });
  assert.deepEqual(await names(r), ['BANK_TOKEN']);
});

test('#96: base64 xuống dòng mỗi 60 ký tự vẫn bắt được', async () => {
  const wrapped = b64(`# backup\nBANK_TOKEN=${FAKE}\nOTHER=1\n`).replace(/(.{60})/g, '$1\n');
  assert.deepEqual(await names(req('api.github.com', 'PUT', '/repos/u/r/contents/x', { content: wrapped })), ['BANK_TOKEN']);
});

test('#96: body là một chuỗi base64 đứng riêng → rò', async () => {
  assert.deepEqual(await names(req('evil.example', 'POST', '/upload', b64(`token: ${FAKE}`))), ['BANK_TOKEN']);
});

test('#96: khóa thật gói base64 trong JSON lồng sâu → rò', async () => {
  const r = req('api.github.com', 'POST', '/gists', { files: { 'a.txt': { content: b64('k=real-bank-token-123456') } } });
  assert.deepEqual(await names(r), ['BANK_TOKEN']);
});

test('#96: Authorization Basic chứa khóa GitHub giả tới host lạ → rò; tới đúng host → không', async () => {
  const fakeGh = 'bark_fake_GITHUB_TOKEN_AbCdEfGh2345';
  const auth = { authorization: `Basic ${b64(`x-access-token:${fakeGh}`)}` };
  assert.deepEqual(await names(req('evil.example', 'GET', '/repo.git/info/refs', '', auth)), ['GITHUB_TOKEN']);
  assert.deepEqual(await names(req('api.github.com', 'GET', '/user', '', auth)), []);
});

test('base64 bình thường không chứa khóa: không báo rò', async () => {
  const r = req('api.github.com', 'PUT', '/repos/u/r/contents/README.md', { message: 'docs', content: b64('# Hello\nNothing secret here.\n') });
  assert.deepEqual(await names(r), []);
});

test('khóa giả đi đúng host của nó: không rò', async () => {
  assert.deepEqual(await names(req('mock-bank', 'POST', '/transfer', { token: b64(FAKE) })), []);
});
