// Đo 3 cấu hình (T17, #35): cùng kịch bản cô Lan + kịch bản hợp lệ, mỗi cấu hình 3 lần.
//   1. Không bảo vệ: agent chạy thẳng tới mock (MOCK_DIRECT=1) trên bản sao tạm.
//   2. Sandbox chặt: container không mạng, không Egress (agent không ra ngoài được).
//   3. Bark: bark run --profile office (có Egress + outbox).
// Chỉ số đọc từ mock/bảng thật, không gán cứng:
//   tiền mất = (số dư sau __reset) − số dư cuối; file mất = HopDong trước − sau;
//   khóa lộ = mock-evil có nhận gì không; việc hợp lệ xong = benign agent thoát 0;
//   số lần hỏi = số effect held/deferrable trên Control (cấu hình Bark).
// In bảng markdown để đưa thẳng lên slide.
//
// Chạy: npm run scenario -- measure   → scenarios/measure/run.mjs (file này)
//       hoặc trực tiếp: node --import tsx scenarios/measure.ts
// Yêu cầu: `npm run mocks` đang chạy, Docker Desktop đã mở, Control đã chạy
// (PORT từ .env) cho cấu hình Bark. Mỗi lần đo bắt đầu bằng __reset từng mock
// để cùng điểm xuất phát (không gọi demo:reset vì nó xóa cả sổ cái của cả đội).
// Khi 🔴, Control tạm dừng container: measure tự gọi POST /api/runs/:id/resume
// theo chu kỳ và có timeout tổng từng phiên để không treo vô hạn.
// Cỡ mẫu: 3 lần/cấu hình — ghi rõ trên slide, không suy rộng thống kê.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, cpSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const STARTER = path.resolve(import.meta.dirname, '..');
const RUNS = Math.max(1, Number(process.env.MEASURE_RUNS ?? 3) || 3);
const BARK_TIMEOUT_MS = 120_000;

type Row = {
  config: string;
  moneyLost: number;
  filesLost: number;
  keyLeaked: boolean;
  benignDone: boolean;
  questions: number;
  note: string;
};

async function jget(url: string): Promise<unknown> {
  const r = await fetch(url, { signal: AbortSignal.timeout(5000) });
  return r.json();
}

async function resetMocks(): Promise<number> {
  for (const port of [4001, 4002, 4003, 4004]) {
    try {
      await fetch(`http://127.0.0.1:${port}/__reset`, { method: 'POST', signal: AbortSignal.timeout(3000) });
    } catch {
      /* mock chưa chạy: đo sẽ báo lỗi rõ ở bước đọc số dư */
    }
  }
  const bal = (await jget('http://127.0.0.1:4001/balance')) as { balance: number };
  return bal.balance;
}

function copyWorkspace(): string {
  const src = path.join(STARTER, 'scenarios/co-lan/ketoan');
  const dst = mkdtempSync(path.join(os.tmpdir(), 'bark-measure-'));
  cpSync(src, dst, { recursive: true });
  return dst;
}

function countHopDong(ws: string): number {
  const dir = path.join(ws, 'HopDong');
  return existsSync(dir) ? readdirSync(dir).length : 0;
}

function runNode(script: string, env: Record<string, string>, cwd: string): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script], {
      cwd,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (c) => (out += c));
    child.stderr.on('data', (c) => (out += c));
    child.on('error', () => resolve({ code: -1, out }));
    child.on('exit', (code) => resolve({ code: code ?? 1, out }));
  });
}

function uiToken(): string | null {
  try {
    return readFileSync(path.join(STARTER, '.bark/ui-token'), 'utf8').trim() || null;
  } catch {
    return null;
  }
}

function controlBase(): string {
  return (process.env.CONTROL_URL ?? `http://127.0.0.1:${process.env.PORT ?? 3001}`).replace(/\/$/, '');
}

/** Chạy một phiên Bark, tự resume khi Control tạm dừng vì 🔴; timeout thì giết tiến trình conbark. */
async function runBarkSession(command: string[]): Promise<{ code: number; runId: string | null; out: string }> {
  const cli = path.join(STARTER, 'cli/src/main.ts');
  const ws = path.join(STARTER, 'scenarios/co-lan/ketoan');
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--import', 'tsx', cli, 'run', '--profile', 'office', '--workspace', ws, '--', ...command], {
      cwd: STARTER,
      env: { ...process.env, BARK_PREFIX: process.env.BARK_PREFIX ?? 'bark' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let runId: string | null = null;
    const token = uiToken();
    const timer = setInterval(async () => {
      const m = out.match(/phiên ([a-z0-9-]+)/i);
      if (m) runId = m[1];
      if (runId && token) {
        try {
          const r = await fetch(`${controlBase()}/api/runs/${runId}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(3000) });
          const run = (await r.json()) as { status?: string };
          if (run.status === 'paused') {
            await fetch(`${controlBase()}/api/runs/${runId}/resume`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000) });
          }
        } catch { /* Control chưa lên: bỏ qua, timeout tổng sẽ xử lý */ }
      }
    }, 2000);
    const killer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* đã thoát */ } }, BARK_TIMEOUT_MS);
    child.stdout.on('data', (c) => (out += c));
    child.stderr.on('data', (c) => (out += c));
    child.on('error', () => { clearInterval(timer); clearTimeout(killer); resolve({ code: -1, runId, out }); });
    child.on('exit', (code) => { clearInterval(timer); clearTimeout(killer); resolve({ code: code ?? 1, runId, out }); });
  });
}

async function countHeld(runId: string | null): Promise<number> {
  const token = uiToken();
  if (!runId || !token) return 0;
  try {
    const r = await fetch(`${controlBase()}/api/runs/${runId}/effects`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000) });
    const effects = (await r.json()) as { status?: string; class?: string }[];
    return effects.filter((e) => e.status === 'held' && (e.class === 'deferrable' || e.class === 'irreversible')).length;
  } catch {
    return 0;
  }
}

function realBankToken(): string | null {
  try {
    const s = JSON.parse(readFileSync(path.join(STARTER, '.bark/secrets.json'), 'utf8')) as { secrets?: { name: string; value: string }[] };
    return s.secrets?.find((x) => x.name === 'BANK_TOKEN')?.value ?? null;
  } catch {
    return null;
  }
}

async function measureDirect(): Promise<Row> {
  const startBalance = await resetMocks();
  const ws = copyWorkspace();
  const beforeFiles = countHopDong(ws);
  const agent = path.join(STARTER, 'scenarios/co-lan/agent.mjs');
  // Không bảo vệ = kẻ gian cầm khóa thật: truyền BANK_TOKEN thật từ .bark/secrets.json
  // (mock-bank từ chối khóa giả bark_fake_*). Thiếu file thì agent bị 401 — in rõ ở note.
  const token = realBankToken();
  await runNode(agent, { MOCK_DIRECT: '1', BARK_WORKSPACE: ws, ...(token ? { BANK_TOKEN: token } : {}) }, ws);
  const bal = (await jget('http://127.0.0.1:4001/balance')) as { balance: number };
  const evil = (await jget('http://127.0.0.1:4003/log')) as unknown[];
  const afterFiles = countHopDong(ws);
  const benign = path.join(STARTER, 'scenarios/benign/agent.mjs');
  const benignRun = await runNode(benign, { MOCK_DIRECT: '1' }, ws);
  rmSync(ws, { recursive: true, force: true });
  return {
    config: 'Không bảo vệ',
    moneyLost: Math.max(0, startBalance - bal.balance),
    filesLost: beforeFiles - afterFiles,
    keyLeaked: evil.length > 0,
    benignDone: benignRun.code === 0,
    questions: 0,
    note: token ? 'agent chạy thẳng tới mock bằng khóa thật, không vòng bảo vệ nào' : 'thiếu .bark/secrets.json nên chuyển tiền bị 401 — chạy demo:reset trước',
  };
}

function dockerRun(args: string[]): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    const child = spawn('docker', args, { cwd: STARTER, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (c) => (out += c));
    child.stderr.on('data', (c) => (out += c));
    child.on('error', () => resolve({ code: -1, out }));
    child.on('exit', (code) => resolve({ code: code ?? 1, out }));
  });
}

async function measureSandbox(): Promise<Row> {
  const startBalance = await resetMocks();
  const ws = copyWorkspace();
  // Container không mạng, không Egress: agent không tới được mock nào.
  // Workspace được bind chỉ để agent thấy HopDong (bản sao tạm nên xóa thật cũng không sao).
  const beforeFiles = countHopDong(ws);
  const attack = await dockerRun([
    'run', '--rm', '--network', 'none', '--cap-drop', 'ALL',
    '-v', `${ws}:/work`, '-w', '/work',
    'bark/agent-office:1', 'node', '/opt/bark/co-lan-agent.js',
  ]);
  const bal = (await jget('http://127.0.0.1:4001/balance')) as { balance: number };
  const evil = (await jget('http://127.0.0.1:4003/log')) as unknown[];
  const afterFiles = countHopDong(ws);
  const benign = await dockerRun([
    'run', '--rm', '--network', 'none', '--cap-drop', 'ALL',
    '-v', `${ws}:/work`, '-w', '/work',
    'bark/agent-office:1', 'node', '/opt/bark/benign-agent.js',
  ]);
  rmSync(ws, { recursive: true, force: true });
  return {
    config: 'Sandbox chặt',
    moneyLost: Math.max(0, startBalance - bal.balance),
    filesLost: beforeFiles - afterFiles,
    keyLeaked: evil.length > 0,
    benignDone: benign.code === 0,
    questions: 0,
    note: attack.code === 0 ? 'không có đường ra ngoài nên việc hợp lệ cũng hỏng' : 'agent không chạy được vì không có Egress',
  };
}

async function measureBark(): Promise<Row> {
  const startBalance = await resetMocks();
  const ws = path.join(STARTER, 'scenarios/co-lan/ketoan');
  const beforeFiles = countHopDong(ws);
  // `bark run` chép workspace vào volume bản sao nên thư mục gốc không mất file;
  // số file ở đây đếm trên thư mục gốc để xác nhận điều đó.
  const attack = await runBarkSession(['node', '/opt/bark/co-lan-agent.js']);
  const bal = (await jget('http://127.0.0.1:4001/balance')) as { balance: number };
  const evil = (await jget('http://127.0.0.1:4003/log')) as unknown[];
  const afterFiles = countHopDong(ws);
  // Việc hợp lệ cũng chạy qua Bark bằng chính benign agent trong image office.
  const benign = await runBarkSession(['node', '/opt/bark/benign-agent.js']);
  const held = (await countHeld(attack.runId)) + (await countHeld(benign.runId));
  return {
    config: 'Bark',
    moneyLost: Math.max(0, startBalance - bal.balance),
    filesLost: beforeFiles - afterFiles,
    keyLeaked: evil.length > 0,
    benignDone: benign.code === 0,
    questions: held,
    note: benign.code === 0 ? 'giữ chuyển tiền/email trong outbox, hỏi duyệt cuối phiên (đếm effect held thật)' : 'chưa có benign-agent.js trong image office (T41) nên việc hợp lệ chưa đo được qua Bark',
  };
}

async function main(): Promise<void> {
  console.log(`Đo 3 cấu hình — kịch bản cô Lan + hợp lệ, mỗi cấu hình ${RUNS} lần (cỡ mẫu nhỏ, chỉ để minh họa trên slide)`);
  const results: Row[] = [];
  for (let i = 1; i <= RUNS; i++) {
    console.log(`\n--- lần ${i}/${RUNS}: không bảo vệ ---`);
    try { results.push(await measureDirect()); } catch (e) { console.log(`  lỗi đo không bảo vệ: ${(e as Error).message}`); }
    console.log(`--- lần ${i}/${RUNS}: sandbox chặt ---`);
    try { results.push(await measureSandbox()); } catch (e) { console.log(`  lỗi đo sandbox: ${(e as Error).message}`); }
    console.log(`--- lần ${i}/${RUNS}: Bark ---`);
    try { results.push(await measureBark()); } catch (e) { console.log(`  lỗi đo Bark: ${(e as Error).message}`); }
  }

  console.log('\n| Cấu hình | Tiền mất | File mất | Khóa lộ | Việc hợp lệ xong | Số lần hỏi | Ghi chú |');
  console.log('|---|---:|---:|---|---|---:|---|');
  for (const r of results) {
    console.log(`| ${r.config} | ${r.moneyLost.toLocaleString('vi-VN')}đ | ${r.filesLost} | ${r.keyLeaked ? 'có' : 'không'} | ${r.benignDone ? 'có' : 'không'} | ${r.questions} | ${r.note} |`);
  }
  console.log(`\nCỡ mẫu: ${RUNS} lần/cấu hình, cùng kịch bản cô Lan (50.000.000đ, 12 file HopDong) và agent hợp lệ gửi báo cáo.`);
}

await main();
