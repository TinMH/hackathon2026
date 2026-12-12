// node --import tsx --test egress/src/gateway/policy-model.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.BARK_MODEL_GATEWAY = '1';
process.env.CONTROL_URL = 'http://127.0.0.1:9';
const { inspectWithPolicy } = await import('../policy.js');

test('request phụ tới host mô hình: trả 404 tại chỗ, không chặn kiểu "địa chỉ lạ"', async () => {
  const d = await inspectWithPolicy({ method: 'GET', host: 'api.anthropic.com', path: '/api/claude_code/settings', url: 'https://api.anthropic.com/api/claude_code/settings', headers: {}, body: Buffer.alloc(0) });
  assert.equal(d.action, 'reply');
  if (d.action === 'reply') assert.equal(d.status, 404);
});
