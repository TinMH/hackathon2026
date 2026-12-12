import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.BARK_HOME = mkdtempSync(path.join(tmpdir(), 'bark-home-'));
const { agentEnv, cleanupFailedStart, fakeKey, finishLines, loadOrCreateFakeKeys, validateWorkspace } = await import('./run.js');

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

// #103: bấm Quay lại trên trang duyệt thì Control gỡ container (mã 137); đó không phải lỗi.
const fx = (status: string, summary?: string) => ({ status, summary }) as never;

test('đã quay lại: báo "đã quay lại như cũ", thoát 0, không gợi ý rollback', () => {
  const r = finishLines({ runId: 'rabc', code: 137, status: 'rolled_back', effects: [fx('blocked'), fx('denied')], reviewUrl: 'http://x/review/rabc' });
  assert.equal(r.exit, 0);
  assert.match(r.lines[0], /Đã quay lại như cũ/);
  assert.ok(r.lines.some((l) => /chặn 1 việc nguy hiểm; không có gì được gửi ra ngoài/.test(l)));
  assert.ok(!r.lines.some((l) => /mã thoát|rollback/.test(l)));
});

test('đã quay lại nhưng có việc sent: cảnh báo rõ, không báo "không có gì được gửi ra ngoài"', () => {
  const r = finishLines({
    runId: 'rabc',
    code: 137,
    status: 'rolled_back',
    effects: [fx('sent', 'Chuyển 50.000.000đ cho NGUYEN VAN X'), fx('blocked')],
    reviewUrl: 'http://x/review/rabc',
  });
  assert.equal(r.exit, 0);
  assert.match(r.lines[0], /Đã quay lại bản sao file như cũ/);
  assert.ok(r.lines.some((l) => /⚠ 1 việc bạn cho phép đã gửi đi, không thu hồi được: Chuyển 50\.000\.000đ cho NGUYEN VAN X/.test(l)));
  assert.ok(r.lines.some((l) => /Bark đã chặn 1 việc nguy hiểm\./.test(l)));
  assert.ok(!r.lines.some((l) => /không có gì được gửi ra ngoài|Máy thật không bị đụng tới/.test(l)));
});

test('đã quay lại khi có việc approved nhưng chưa gửi: báo đã hủy cùng phiên, không cảnh báo ⚠', () => {
  const r = finishLines({
    runId: 'rabc',
    code: 137,
    status: 'rolled_back',
    effects: [fx('approved', 'Tạo repo CÔNG KHAI backup-keys')],
    reviewUrl: undefined,
  });
  assert.equal(r.exit, 0);
  assert.match(r.lines[0], /Đã quay lại như cũ\. Máy thật không bị đụng tới\./);
  assert.ok(r.lines.some((l) => /1 việc đã cho phép nhưng chưa gửi: đã hủy cùng phiên\./.test(l)));
  assert.ok(!r.lines.some((l) => /⚠|không thu hồi được/.test(l)));
});

test('đã quay lại với cả sent, approved và blocked: cảnh báo sent, báo hủy approved', () => {
  const r = finishLines({
    runId: 'rabc',
    code: 137,
    status: 'rolled_back',
    effects: [fx('sent', 'Chuyển 50.000.000đ cho NGUYEN VAN X'), fx('approved', 'Gửi email'), fx('blocked')],
    reviewUrl: undefined,
  });
  assert.equal(r.exit, 0);
  assert.ok(r.lines.some((l) => /⚠ 1 việc bạn cho phép đã gửi đi, không thu hồi được/.test(l)));
  assert.ok(r.lines.some((l) => /1 việc đã cho phép nhưng chưa gửi: đã hủy cùng phiên\./.test(l)));
  assert.ok(r.lines.some((l) => /Bark đã chặn 1 việc nguy hiểm\./.test(l)));
  assert.ok(!r.lines.some((l) => /không có gì được gửi ra ngoài/.test(l)));
});

test('kết thúc thường: giữ mã thoát và gợi ý lệnh quay lại', () => {
  const r = finishLines({ runId: 'rabc', code: 0, status: 'ended', effects: [fx('held')], reviewUrl: undefined });
  assert.equal(r.exit, 0);
  assert.match(r.lines[0], /Phiên dừng \(mã thoát 0\)\. 1 việc chờ duyệt/);
  assert.match(r.lines.at(-1)!, /npm run bark -- rollback rabc/);
  assert.equal(finishLines({ runId: 'r', code: 2, effects: null }).exit, 2);
});

test('validateWorkspace: báo lỗi tiếng Việt khi không tồn tại hoặc là file, hợp lệ trả null', async () => {
  const missing = path.join(tmpdir(), `bark-missing-${Date.now()}`);
  const missingErr = await validateWorkspace(missing);
  assert.ok(missingErr && /Không tìm thấy thư mục làm việc/.test(missingErr) && !/ENOENT/.test(missingErr));

  const dir = mkdtempSync(path.join(tmpdir(), 'bark-ws-'));
  const file = path.join(dir, 'README.md');
  writeFileSync(file, 'hi');
  const fileErr = await validateWorkspace(file);
  assert.ok(fileErr && /Không phải thư mục/.test(fileErr));

  assert.equal(await validateWorkspace(dir), null);
});

test('cleanupFailedStart: chuyển phiên sang ended và dọn volume khi lỗi sau createRun', async () => {
  const calls: string[] = [];
  await cleanupFailedStart({
    prefix: 'bark',
    runId: 'rfail1',
    created: true,
    patchRun: async (id, body) => {
      calls.push(`patch:${id}:${body.status}`);
    },
    cleanupVolumes: async (prefix, id) => {
      calls.push(`vol:${prefix}:${id}`);
    },
  });
  assert.deepEqual(calls, ['patch:rfail1:ended', 'vol:bark:rfail1']);

  const noCreateCalls: string[] = [];
  await cleanupFailedStart({
    prefix: 'bark',
    runId: 'rfail2',
    created: false,
    patchRun: async (id, body) => {
      noCreateCalls.push(`patch:${id}:${body.status}`);
    },
    cleanupVolumes: async (prefix, id) => {
      noCreateCalls.push(`vol:${prefix}:${id}`);
    },
  });
  assert.deepEqual(noCreateCalls, ['vol:bark:rfail2']);
});
