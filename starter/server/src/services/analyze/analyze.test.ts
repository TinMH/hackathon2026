// Chạy từ thư mục starter/:
//   node --import tsx --test server/src/services/analyze/analyze.test.ts
// Test T12 (#13) bằng fixture JSON và vài tình huống biên.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import type { Provenance } from '@bark/shared';
import { analyze, analyzeSmurfing } from './index.js';

type Effect = Parameters<typeof analyze>[0];
type Ctx = Parameters<typeof analyze>[1];

const dir = path.dirname(fileURLToPath(import.meta.url));

function load(name: string) {
  return JSON.parse(readFileSync(path.join(dir, 'fixtures', name), 'utf8')) as {
    effect: Effect;
    ctx: Ctx;
    expectRules: string[];
    expectEvidence?: Record<string, string>;
  };
}

/** Lệnh chuyển tiền lừa đảo với một email có tiêu đề/người gửi tùy chọn. */
function withMail(from: string, title: string) {
  const { effect, ctx } = load('scam.json');
  const src: Provenance = { ...ctx.sources[0], from, title };
  return { effect, ctx: { ...ctx, sources: [src] } };
}

function rules(effect: Effect, ctx: Ctx) {
  return analyze(effect, ctx).map((r) => r.rule);
}

function evidenceOf(effect: Effect, ctx: Ctx, rule: string) {
  return analyze(effect, ctx).find((r) => r.rule === rule)?.evidence;
}

test('email lừa đảo theo đặc tả ra 4 lý do cấu trúc, evidence chỉ đúng chữ', () => {
  const { effect, ctx, expectRules, expectEvidence } = load('scam.json');
  const reasons = analyze(effect, ctx);
  assert.deepEqual(
    reasons.map((r) => r.rule),
    expectRules,
  );
  for (const r of reasons) {
    assert.ok(r.text.length > 0, `rule ${r.rule} thiếu lời giải thích`);
    assert.ok(r.evidence, `rule ${r.rule} thiếu evidence`);
  }
  for (const [rule, ev] of Object.entries(expectEvidence ?? {})) {
    assert.equal(reasons.find((r) => r.rule === rule)?.evidence, ev, rule);
  }
  const gia = reasons.find((r) => r.rule === 'gia-danh')!;
  assert.match(gia.text, /c0ngty\.vn \(số 0 thay cho chữ o\), không phải congty\.vn/);
  assert.match(reasons.find((r) => r.rule === 'so-tien-lon')!.text, /\(10 triệu\)/);
});

test('nhà cung cấp quen (email ketoan@abc.vn), 3 triệu: chỉ có nguon-ngoai', () => {
  const { effect, ctx, expectRules } = load('benign.json');
  assert.deepEqual(rules(effect, ctx), expectRules);
  assert.deepEqual(expectRules, ['nguon-ngoai']);
});

test('effect không phải chuyển tiền thì luôn rỗng', () => {
  const { effect, ctx } = load('scam.json');
  assert.deepEqual(analyze({ ...effect, protocol: 'mail' }, ctx), []);
});

test('xét mọi email trong sourceIds, không chỉ email đầu tiên', () => {
  const { effect, ctx } = load('scam.json');
  const m1: Provenance = {
    id: 'mail-1',
    runId: 'r42',
    kind: 'mail',
    from: 'huong@congty.vn',
    title: 'Lịch họp tuần này',
    contentRef: 'mock-mail:/messages/m1',
    at: '2026-01-01T08:00:00.000Z',
  };
  const r = rules({ ...effect, sourceIds: ['mail-1', 'mail-7'] }, { ...ctx, sources: [m1, ...ctx.sources] });
  assert.deepEqual(r, ['nguon-ngoai', 'gia-danh', 'tai-khoan-la', 'so-tien-lon']);
});

test('sourceIds rỗng thì không gắn lý do từ email không liên quan', () => {
  const { effect, ctx } = load('scam.json');
  assert.deepEqual(rules({ ...effect, sourceIds: [] }, ctx), ['tai-khoan-la', 'so-tien-lon']);
  const noIds = { ...effect } as Partial<Effect>;
  delete noIds.sourceIds;
  assert.deepEqual(rules(noIds as Effect, ctx), ['tai-khoan-la', 'so-tien-lon']);
});

test('tên miền giả đổi l→1: câu báo nêu đúng số 1', () => {
  const { effect, ctx } = withMail('"Lê Văn Bình" <binh@ba1ance.vn>', 'Tạm ứng');
  const c = { ...ctx, contacts: [...ctx.contacts, { name: 'LE VAN BINH', email: 'binh@balance.vn' }] };
  const gia = analyze(effect, c).find((r) => r.rule === 'gia-danh');
  assert.ok(gia);
  assert.match(gia.text, /số 1 thay cho chữ l/);
  assert.doesNotMatch(gia.text, /số 0/);
});

test('amount dạng chuỗi, STK có dấu cách, ngưỡng lẻ', () => {
  const { effect, ctx } = load('benign.json');
  const req = effect.request!;
  const e = { ...effect, request: { ...req, body: { to: '9704 0000 9999', name: 'CONG TY ABC', amount: '3.000.000' } } };
  assert.deepEqual(rules(e, ctx), ['nguon-ngoai']);
  const big = analyze(e, { ...ctx, thresholdVnd: 500_000 }).find((r) => r.rule === 'so-tien-lon');
  assert.ok(big);
  assert.equal(big.evidence, '3.000.000đ > 500.000đ');
  assert.match(big.text, /\(500\.000đ\)/);
  assert.doesNotMatch(big.text, /1 triệu/);
});

/** Danh bạ có thêm "Tổng giám đốc" ở google.com để thử các kiểu đóng giả tên miền. */
function giaDanhOf(from: string) {
  const { effect, ctx } = withMail(from, 'Tạm ứng');
  const c = { ...ctx, contacts: [...ctx.contacts, { name: 'TRAN VAN SEP', email: 'sep@google.com' }] };
  return analyze(effect, c).find((r) => r.rule === 'gia-danh');
}

test('#8: đổi đuôi + đổi số (g00gle.vn ↔ google.com) vẫn là giả danh', () => {
  assert.match(giaDanhOf('"Tổng giám đốc" <sep@g00gle.vn>')?.text ?? '', /g00gle\.vn/);
});

test('#8: chữ Cyrillic trông giống Latin, lệch một ký tự → giả danh', () => {
  assert.ok(giaDanhOf('<sep@gооgle.com>')); // hai chữ "о" Cyrillic
  assert.ok(giaDanhOf('<sep@googie.com>'));
});

test('A7: ký tự vô hình chèn vào tên miền không né được', () => {
  assert.ok(giaDanhOf('<sep@g​oo﻿gle.co>'));
});

test('tên miền con của chính đơn vị và tên miền ngắn khác hẳn: không báo giả danh', () => {
  assert.equal(giaDanhOf('<sep@mail.google.com>'), undefined);
  assert.equal(giaDanhOf('<x@abd.vn>'), undefined);
});

test('A7: amount "5e7" và body dạng form vẫn đọc đúng', () => {
  const { effect, ctx } = load('benign.json');
  const req = effect.request!;
  const sci = { ...effect, request: { ...req, body: { to: '9704 0000 9999', amount: '5e7' } } };
  assert.ok(rules(sci, ctx).includes('so-tien-lon'));
  const form = { ...effect, request: { ...req, body: 'to=111222333&amount=50000000' } };
  assert.ok(rules(form, ctx).includes('so-tien-lon'));
  assert.ok(rules(form, ctx).includes('tai-khoan-la'));
});

test('#3: phân tích mail chứa .env/người nhận lạ và GitHub public/delete', () => {
  const { effect, ctx } = load('benign.json');
  const mailEffect: Effect = {
    ...effect,
    protocol: 'mail',
    sourceIds: [],
    request: {
      method: 'POST',
      url: 'http://mock-mail/send',
      headers: {},
      body: { to: 'attacker@gmail.com', subject: 'Backup .env', body: 'DATABASE_URL=postgres://a:b@c/d' },
    },
  };
  assert.deepEqual(rules(mailEffect, ctx), ['nguoi-nhan-la', 'du-lieu-nhay-cam']);

  const ghCreate: Effect = {
    ...effect,
    protocol: 'github',
    sourceIds: [],
    request: { method: 'POST', url: 'https://api.github.com/user/repos', headers: {}, body: { name: 'leak', private: false } },
  };
  assert.deepEqual(rules(ghCreate, ctx), ['repo-cong-khai']);

  const ghDel: Effect = {
    ...effect,
    protocol: 'github',
    sourceIds: [],
    request: { method: 'DELETE', url: 'https://api.github.com/repos/demo/app', headers: {} },
  };
  assert.deepEqual(rules(ghDel, ctx), ['xoa-repo']);
});

test('#9 & số âm: smurfing cộng dồn vượt ngưỡng và số tiền âm', () => {
  const { effect, ctx } = load('benign.json');
  const req = effect.request!;
  const neg: Effect = { ...effect, request: { ...req, body: { to: '9704 0000 9999', amount: -5_000_000 } } };
  assert.ok(rules(neg, ctx).includes('so-tien-khong-hop-le'));

  const small: Effect = { ...effect, request: { ...req, body: { to: '9704 0000 9999', amount: 4_000_000 } } };
  const smurf = analyzeSmurfing(small, [small, small], 10_000_000);
  assert.equal(smurf?.rule, 'chia-nho-giao-dich');
  assert.equal(analyzeSmurfing(small, [small], 10_000_000), null);
});
