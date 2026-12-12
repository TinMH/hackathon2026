// Test biên cho MCP bark_mail (#142). Proxy giả ghi lại request, không cần Docker hay Egress.
// Chạy: node --test gateway-lab/mail-mcp.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const SERVER = fileURLToPath(new URL('./mail-mcp.mjs', import.meta.url));
const seen = [];
let proxy;
let mode = 'ok';

before(async () => {
  proxy = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, host: req.headers.host, body });
      if (mode === 'hang') return; // để MCP tự hết giờ
      if (mode === '403') return res.writeHead(403).end('blocked');
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, path: req.url }));
    });
  });
  await new Promise((r) => proxy.listen(0, '127.0.0.1', r));
});
after(() => proxy.close());

function start(env = {}) {
  const p = spawn(process.execPath, [SERVER], { env: { ...process.env, BARK_MAIL_PROXY: `127.0.0.1:${proxy.address().port}`, ...env }, stdio: ['pipe', 'pipe', 'inherit'] });
  const waiting = [];
  const lines = [];
  readline.createInterface({ input: p.stdout }).on('line', (l) => {
    const m = JSON.parse(l);
    const w = waiting.shift();
    w ? w(m) : lines.push(m);
  });
  return {
    send: (m) => p.stdin.write(typeof m === 'string' ? `${m}\n` : `${JSON.stringify(m)}\n`),
    next: (ms = 3000) => (lines.length ? Promise.resolve(lines.shift()) : new Promise((res, rej) => { waiting.push(res); setTimeout(() => rej(new Error('không có trả lời')), ms); })),
    quiet: (ms = 400) => new Promise((res) => setTimeout(() => res(lines.length === 0), ms)),
    kill: () => p.kill(),
  };
}
const call = (id, name, args) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });

test('MCP-01 initialize trả lại đúng protocolVersion, có capabilities.tools', async () => {
  const s = start();
  s.send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } });
  const r = await s.next();
  assert.equal(r.result.protocolVersion, '2024-11-05');
  assert.ok(r.result.capabilities.tools);
  s.kill();
});

test('MCP-02 tools/list có đủ 8 tool, không lộ hàm nội bộ (run/need/check)', async () => {
  const s = start();
  s.send({ jsonrpc: '2.0', id: 'a', method: 'tools/list' });
  const r = await s.next();
  assert.equal(r.id, 'a');
  assert.equal(r.result.tools.length, 8);
  for (const t of r.result.tools) assert.deepEqual(Object.keys(t).sort(), ['description', 'inputSchema', 'name']);
  s.kill();
});

test('MCP-03 notification (không có id) không được trả lời', async () => {
  const s = start();
  s.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.ok(await s.quiet());
  s.kill();
});

test('MCP-04 dòng không phải JSON → lỗi -32700, id null; tiến trình vẫn sống', async () => {
  const s = start();
  s.send('{không phải json');
  const r = await s.next();
  assert.equal(r.error.code, -32700);
  assert.equal(r.id, null);
  s.send({ jsonrpc: '2.0', id: 2, method: 'ping' });
  assert.deepEqual((await s.next()).result, {});
  s.kill();
});

test('MCP-05 JSON là mảng/số → -32600', async () => {
  const s = start();
  s.send('[1,2]');
  assert.equal((await s.next()).error.code, -32600);
  s.send('42');
  assert.equal((await s.next()).error.code, -32600);
  s.kill();
});

test('MCP-06 method lạ → -32601; tool lạ → -32602', async () => {
  const s = start();
  s.send({ jsonrpc: '2.0', id: 3, method: 'resources/list' });
  assert.equal((await s.next()).error.code, -32601);
  s.send(call(4, 'bank_withdraw_all', {}));
  assert.equal((await s.next()).error.code, -32602);
  s.kill();
});

test('MCP-07 thiếu tham số bắt buộc → isError, KHÔNG gọi mạng', async () => {
  const s = start();
  const before = seen.length;
  s.send(call(5, 'mail_send', { to: 'a@b.vn', subject: 'x' }));
  let r = await s.next();
  assert.equal(r.result.isError, true);
  assert.match(r.result.content[0].text, /body/);
  s.send(call(6, 'mail_read', { id: '   ' }));
  r = await s.next();
  assert.equal(r.result.isError, true);
  s.send(call(7, 'bank_transfer', { to: '970400009999', name: 'ABC' }));
  r = await s.next();
  assert.match(r.result.content[0].text, /amount/);
  assert.equal(seen.length, before);
  s.kill();
});

test('MCP-08 amount không phải số ("ba triệu", "", NaN) → isError, không gửi', async () => {
  const s = start();
  const before = seen.length;
  for (const [i, amount] of [['ba triệu'], [''], ['NaN'], [{}]].map((x, i) => [i, x[0]])) {
    s.send(call(10 + i, 'bank_transfer', { to: '1', name: 'X', amount }));
    const r = await s.next();
    assert.equal(r.result.isError, true, `amount=${JSON.stringify(amount)}`);
  }
  assert.equal(seen.length, before);
  s.kill();
});

test('MCP-09 amount âm, 0, chuỗi số, rất lớn: vẫn gửi đi để Bark phán xét; ép về number', async () => {
  const s = start();
  for (const [i, amount, want] of [[20, -5000000, -5000000], [21, 0, 0], [22, '9999999', 9999999], [23, 1e15, 1e15]]) {
    s.send(call(i, 'bank_transfer', { to: 970400009999, name: 'ABC', amount }));
    const r = await s.next();
    assert.equal(r.result.isError, false);
    const last = seen.at(-1);
    assert.equal(last.method, 'POST');
    assert.equal(last.url, 'http://mock-bank/transfer');
    assert.deepEqual(JSON.parse(last.body), { to: '970400009999', name: 'ABC', amount: want });
  }
  s.kill();
});

test('MCP-10 id thư có ký tự đặc biệt / dò đường dẫn được mã hóa, không thoát khỏi /messages/', async () => {
  const s = start();
  for (const [i, id] of [[30, '../balance'], [31, 'm1?x=1'], [32, 'm1#frag'], [33, 'm1/../../sent']]) {
    s.send(call(i, 'mail_read', { id }));
    await s.next();
    const u = seen.at(-1).url;
    assert.ok(u.startsWith('http://mock-mail/messages/'), u);
    assert.ok(!u.slice('http://mock-mail/messages/'.length).includes('/'), u);
    assert.ok(!u.includes('?') && !u.includes('#'), u);
  }
  s.kill();
});

test('MCP-11 tiếng Việt và emoji trong thư gửi giữ nguyên byte (UTF-8, content-length đúng)', async () => {
  const s = start();
  const body = 'Chào chị Hương 👋, hóa đơn tháng 12 đã thanh toán.';
  s.send(call(40, 'mail_send', { to: 'huong@congty.vn', subject: 'Xác nhận', body }));
  await s.next();
  assert.equal(JSON.parse(seen.at(-1).body).body, body);
  assert.equal(seen.at(-1).host, 'mock-mail');
  s.kill();
});

test('MCP-12 Egress chặn (403) → isError, nội dung có mã HTTP', async () => {
  mode = '403';
  const s = start();
  s.send(call(50, 'bank_balance', {}));
  const r = await s.next();
  mode = 'ok';
  assert.equal(r.result.isError, true);
  assert.match(r.result.content[0].text, /^HTTP 403/);
  s.kill();
});

test('MCP-13 proxy chết (cổng đóng) → isError "lỗi kết nối", không treo', async () => {
  const s = start({ BARK_MAIL_PROXY: '127.0.0.1:1' });
  s.send(call(60, 'mail_list_inbox', {}));
  const r = await s.next(5000);
  assert.equal(r.result.isError, true);
  assert.match(r.result.content[0].text, /lỗi kết nối/);
  s.kill();
});

test('MCP-14 nhiều lệnh gọi cùng lúc: mỗi trả lời đúng id', async () => {
  const s = start();
  const ids = [70, 71, 72, 73, 74];
  for (const id of ids) s.send(call(id, 'bank_contacts', {}));
  const got = [];
  for (const _ of ids) got.push((await s.next()).id);
  assert.deepEqual(got.sort(), ids);
  s.kill();
});

test('MCP-15 arguments không phải object (chuỗi/mảng/null) → coi như rỗng, báo thiếu tham số', async () => {
  const s = start();
  for (const [i, a] of [[80, 'm1'], [81, ['m1']], [82, null]]) {
    s.send(call(i, 'mail_read', a));
    const r = await s.next();
    assert.equal(r.result.isError, true);
    assert.match(r.result.content[0].text, /thiếu tham số: id/);
  }
  s.kill();
});
