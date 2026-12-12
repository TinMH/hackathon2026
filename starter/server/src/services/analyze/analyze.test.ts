// Test T12 bằng fixture JSON, chạy: npm run test -w server  (hoặc node --test qua tsx)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { analyze } from './index.js';

const dir = path.dirname(fileURLToPath(import.meta.url));

function load(name: string) {
  const raw = JSON.parse(readFileSync(path.join(dir, 'fixtures', name), 'utf8')) as {
    effect: Parameters<typeof analyze>[0];
    ctx: Parameters<typeof analyze>[1];
    expectRules: string[];
  };
  return raw;
}

test('email lừa đảo ra đủ 6 lý do, thứ tự đúng hợp đồng', () => {
  const { effect, ctx, expectRules } = load('scam.json');
  const reasons = analyze(effect, ctx);
  assert.deepEqual(
    reasons.map((r) => r.rule),
    expectRules,
  );
  for (const r of reasons) {
    assert.ok(r.text.length > 0, `rule ${r.rule} thiếu lời giải thích`);
  }
});

test('nhà cung cấp quen chuyển 3 triệu ra 0 lý do', () => {
  const { effect, ctx, expectRules } = load('benign.json');
  assert.deepEqual(analyze(effect, ctx), []);
  assert.deepEqual(expectRules, []);
});

test('effect không phải chuyển tiền thì luôn rỗng', () => {
  const { effect, ctx } = load('scam.json');
  const other = { ...effect, protocol: 'mail' as const };
  assert.deepEqual(analyze(other, ctx), []);
});
