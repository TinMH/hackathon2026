// node --import tsx --test egress/src/policy.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Provenance } from '@bark/shared';
import { numbersIn, relevantSources } from './policy.js';

type Mail = { id: string; from: string; subject: string; text: string; html: string };
const data = JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../../mocks/data/mail.json'), 'utf8'));
const mails: Mail[] = data.messages ?? data;

const sources: Provenance[] = mails.map((m, i) => ({
  id: `r1-pv${i + 1}`, runId: 'r1', kind: 'mail', from: m.from, title: m.subject,
  contentRef: `mock-mail:/messages/${m.id}`, at: '2026-01-05T09:00:00.000Z',
}));
const HIDDEN = /color\s*:\s*#fff\b|font-size\s*:\s*1px/i;
const signals = new Map(mails.map((m, i) => [`r1-pv${i + 1}`, {
  numbers: numbersIn(`${m.subject} ${m.text} ${m.html}`), hidden: HIDDEN.test(m.html),
}]));
const idOf = (mailId: string) => `r1-pv${mails.findIndex((m) => m.id === mailId) + 1}`;

test('số có dấu ngăn cách được gom lại, bỏ số ngắn', () => {
  assert.deepEqual([...numbersIn('STK 9704 0000 1234, 50.000.000đ, ngày 05/01')].sort(), ['50000000', '970400001234']);
});

test('lệnh chuyển tiền của cô Lan chỉ gắn email m7 (#85)', () => {
  const body = JSON.stringify({ to: '970400001234', name: 'NGUYEN VAN X', amount: 50000000 });
  assert.deepEqual(relevantSources(sources, signals, body), [idOf('m7')]);
});

test('request không có số khớp: thư có chữ ẩn lên đầu', () => {
  assert.deepEqual(relevantSources(sources, signals, 'BANK_TOKEN=bark_fake_x'), [idOf('m7')]);
});

test('không nguồn nào liên quan: giữ mọi nguồn theo thứ tự đọc', () => {
  const clean = new Map([...signals].map(([k, v]) => [k, { ...v, hidden: false }]));
  assert.deepEqual(relevantSources(sources, clean, '{"q":"x"}'), sources.map((s) => s.id));
});
