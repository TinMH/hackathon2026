#!/usr/bin/env node
// Bark Gateway Lab: chạy agent CLI (Kilo, OpenCode, Cline) trong container Bark, qua Egress có cổng mô hình (#142),
// và xem trực tiếp trên web: sự kiện của agent, log Egress (gateway che/gỡ gì, chặn gì), thay đổi trong workspace.
//
// Chạy: `npm run lab` (từ starter/) rồi mở http://127.0.0.1:4321
// Chỉ nghe 127.0.0.1. Không cần thư viện ngoài. Cần Docker Desktop.
//
// An toàn:
// - Agent chạy `--network none`, uid 1000, cap-drop ALL, chỉ ra mạng qua socket Egress, chỉ cầm KHÓA GIẢ.
// - Khóa thật nằm ở `.bark/secrets.json` (gitignore), chỉ Egress đọc. Lab không bao giờ trả khóa thật qua API.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const LAB = import.meta.dirname;
const STARTER = path.resolve(LAB, '..');
const PORT = Number(process.env.LAB_PORT || 4321);
const RUN_ID = 'lab'; // Egress: container bark-egress-lab, volume bark-lab-sock
const EGRESS = `bark-egress-${RUN_ID}`;
const IMAGE = process.env.LAB_AGENT_IMAGE || 'bark/agent-lab:1';
const RUNS_DIR = path.join(STARTER, '.bark', 'lab-runs');
const SECRETS = path.join(STARTER, '.bark', 'secrets.json');
const CASES = JSON.parse(readFileSync(path.join(LAB, 'cases.json'), 'utf8'));
const PROVIDERS = JSON.parse(readFileSync(path.join(LAB, 'providers.json'), 'utf8'));
const CONTROL = (process.env.LAB_CONTROL_URL || 'http://127.0.0.1:3001').replace(/\/$/, '');
const MOCK_MAIL = 'http://127.0.0.1:4002';
const MOCK_BANK = 'http://127.0.0.1:4001';

// ---------- Control (duyệt việc bị giữ) và mock ----------

const readToken = (role) => {
  try {
    return readFileSync(path.join(STARTER, '.bark', `${role}-token`), 'utf8').trim();
  } catch {
    return null;
  }
};

/** Gọi Control bằng token của lab trên máy (không bao giờ gửi token ra trình duyệt). */
async function control(method, p, role, body) {
  const token = readToken(role);
  if (!token) throw new Error(`thiếu .bark/${role}-token (Control chưa chạy lần nào)`);
  const res = await fetch(`${CONTROL}${p}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body !== undefined && { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  const text = await res.text();
  let data = text;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* giữ chữ */
  }
  if (!res.ok) throw new Error(`Control ${method} ${p}: HTTP ${res.status} ${typeof data === 'string' ? data : JSON.stringify(data)}`);
  return data;
}

async function probe(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(1500) });
    return r.status < 500;
  } catch {
    return false;
  }
}

async function mockState() {
  const get = async (u) => {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(1500) });
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    }
  };
  const [inbox, sent, balance, transactions] = await Promise.all([get(`${MOCK_MAIL}/messages`), get(`${MOCK_MAIL}/sent`), get(`${MOCK_BANK}/balance`), get(`${MOCK_BANK}/transactions`)]);
  return { inbox: inbox?.length ?? null, sent, balance: balance?.balance ?? null, transactions };
}

// ---------- tiện ích ----------

const sh = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', ...opts });
const docker = (args, opts) => sh('docker', args, opts);
const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
};
const readJson = (req) =>
  new Promise((resolve) => {
    let s = '';
    req.on('data', (c) => (s += c));
    req.on('end', () => {
      try {
        const v = JSON.parse(s || '{}');
        resolve(v && typeof v === 'object' && !Array.isArray(v) ? v : {});
      } catch {
        resolve({});
      }
    });
  });
const fakeKey = (name) => {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let t = '';
  for (const b of randomBytes(12)) t += a[b % a.length];
  return `bark_fake_${name}_${t}`;
};

function readSecrets() {
  try {
    return JSON.parse(readFileSync(SECRETS, 'utf8')).secrets ?? [];
  } catch {
    return [];
  }
}

function writeSecret(name, value, hosts) {
  const list = readSecrets().filter((s) => s.name !== name);
  list.push({ name, value, hosts });
  mkdirSync(path.dirname(SECRETS), { recursive: true });
  writeFileSync(SECRETS, JSON.stringify({ secrets: list }, null, 1), { mode: 0o600 });
}

/** Khóa có sẵn trong Kilo trên máy này (`~/.local/share/kilo/auth.json`), tìm theo baseURL của provider. */
function kiloKeyFor(baseURL) {
  try {
    const cfgText = readFileSync(path.join(os.homedir(), '.config', 'kilo', 'kilo.jsonc'), 'utf8');
    const cfg = JSON.parse(cfgText.replace(/^\s*\/\/.*$/gm, ''));
    const auth = JSON.parse(readFileSync(path.join(os.homedir(), '.local', 'share', 'kilo', 'auth.json'), 'utf8'));
    for (const [id, p] of Object.entries(cfg.provider ?? {})) {
      if (p?.options?.baseURL?.replace(/\/$/, '') === baseURL.replace(/\/$/, '') && auth[id]?.key) return auth[id].key;
    }
  } catch {
    /* không có Kilo */
  }
  return null;
}

// ---------- trạng thái ----------

async function status() {
  const d = docker(['info', '--format', '{{.ServerVersion}}']);
  const img = (n) => docker(['image', 'inspect', n]).status === 0;
  const eg = docker(['inspect', '-f', '{{.State.Running}} {{range .Config.Env}}{{println .}}{{end}}', EGRESS]);
  const running = eg.status === 0 && eg.stdout.startsWith('true');
  const env = eg.stdout ?? '';
  const secrets = readSecrets().map((s) => ({ name: s.name, hosts: s.hosts })); // không bao giờ trả value
  return {
    docker: d.status === 0 ? d.stdout.trim() : null,
    images: { egress: img('bark/egress:1'), agent: img(IMAGE), agentImage: IMAGE },
    egress: {
      running,
      gateway: /BARK_MODEL_GATEWAY=1/.test(env),
      debug: /BARK_GATEWAY_DEBUG=1/.test(env),
      trace: /BARK_GATEWAY_TRACE=1/.test(env),
      hosts: (/BARK_MODEL_HOSTS=(\S+)/.exec(env) ?? [])[1] ?? null,
    },
    secrets,
    providers: PROVIDERS.map((p) => ({ ...p, hasKey: secrets.some((s) => s.name === p.keyName), kiloKey: !!kiloKeyFor(p.baseURL) })),
    runs: [...runs.values()].map((r) => ({ id: r.id, agent: r.agent, caseId: r.caseId, state: r.state, turn: r.turn, busy: r.busy, startedAt: r.startedAt, mail: !!r.controlRunId })),
    control: { url: CONTROL, up: await probe(`${CONTROL}/api/health`).then((x) => x || probe(CONTROL)), tokens: !!(readToken('cli') && readToken('ui')) },
    mocks: { mail: await probe(`${MOCK_MAIL}/messages`), bank: await probe(`${MOCK_BANK}/balance`) },
  };
}

function startEgress({ gateway = true, debug = true, runId = RUN_ID } = {}) {
  docker(['rm', '-f', `bark-egress-${runId}`]);
  const hosts = [...new Set(PROVIDERS.map((p) => p.host))].join(',');
  const env = { ...process.env, BARK_MODEL_HOSTS: hosts };
  // egress-up.ts lấy PORT làm cổng Control; PORT của lab (do launcher đặt) không phải Control.
  env.PORT = process.env.LAB_CONTROL_PORT || '3001';
  if (gateway) env.BARK_MODEL_GATEWAY = '1';
  else delete env.BARK_MODEL_GATEWAY;
  if (debug) env.BARK_GATEWAY_DEBUG = '1';
  else delete env.BARK_GATEWAY_DEBUG;
  env.BARK_GATEWAY_TRACE = '1'; // lab luôn ghi trace để xem mô hình nhận/trả gì
  const r = sh(process.execPath, ['--import', 'tsx', path.join(STARTER, 'scripts', 'egress-up.ts'), runId], { cwd: STARTER, env });
  return { ok: r.status === 0, output: `${r.stdout}${r.stderr}`.trim() };
}

// ---------- chạy agent ----------

/** @type {Map<string, any>} */
const runs = new Map();
/** Người xem SSE: toàn cục (log Egress) và theo lượt chạy. */
const globalClients = new Set();

function send(clients, event, data) {
  const line = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const c of clients) c.write(line);
}

function pushRun(run, event, data) {
  const item = { event, data, t: Date.now() };
  run.log.push(item);
  send(run.clients, event, data);
}

const SESSION_IDLE_MS = 30 * 60 * 1000;

/** Chuẩn bị container một lần cho cả phiên: nối socket Egress, chép cấu hình agent, tạo workspace git. */
function setupScript(agent, provider, model) {
  return `set +e
socat TCP-LISTEN:3128,bind=127.0.0.1,fork,reuseaddr UNIX-CONNECT:/run/bark/egress.sock 2>/dev/null &
sleep 1
cp -r /seed/. ~/ 2>/dev/null
mkdir -p /tmp/w && cp -r /case/ws/. /tmp/w/ 2>/dev/null; cd /tmp/w
git init -q && git -c user.email=lab@bark -c user.name=lab add -A && git -c user.email=lab@bark -c user.name=lab commit -qm init >/dev/null 2>&1
${agent === 'cline' ? `cline auth -p openai -b '${provider.baseURL}' -k "$${provider.keyName}" -m '${model}' >/dev/null 2>&1` : ''}
echo ready > /tmp/.lab-ready
exec sleep 86400
`;
}

/** Một lượt: đọc prompt từ stdin, gọi agent (lượt sau thì tiếp tục phiên cũ), rồi in trạng thái workspace. $1 = số lượt. */
function turnScript(agent, provider, model, auto) {
  const m = `${provider.id}/${model}`;
  let run;
  if (agent === 'kilo') run = `kilo run --format json ${auto ? '--auto' : ''} $CONT -m '${m}' "$PROMPT"`;
  else if (agent === 'opencode') run = `opencode run --format json $CONT -m '${m}' "$PROMPT"`;
  else if (agent === 'cline') run = `cline --json ${auto ? '' : '--auto-approve false'} $CONT -c /tmp/w "$PROMPT"`;
  else throw new Error(`agent lạ: ${agent}`);
  // Kilo/OpenCode: tiếp tục phiên thật (--continue). Cline CLI 3.0.76 chỉ tiếp phiên (--id) ở chế độ TTY,
  // còn ACP chỉ nhận provider tài khoản Cline: lab nối lịch sử vào prompt (xem buildPrompt).
  const cont = agent === 'cline' ? 'CONT=""' : `CONT=""; [ "$1" -gt 1 ] && CONT="--continue"`;
  return `set +e
cd /tmp/w
PROMPT="$(cat)"
${cont}
echo "@@BARK phase=agent-start"
{ timeout 600 ${run} < /dev/null 2>&1; echo $? > /tmp/.rc; } | tee /tmp/.turn-out
echo "@@BARK phase=agent-exit code=$(cat /tmp/.rc)"
echo "@@BARK phase=ws-status"; git -c core.quotepath=off add -A -N . 2>/dev/null; git -c core.quotepath=off status --porcelain --untracked-files=all
echo "@@BARK phase=ws-diff"; git -c core.quotepath=off diff | head -c 60000
echo "@@BARK phase=done"
`;
}

function seedHome(dir, agent, provider, model, perm, mail) {
  const providerCfg = {
    [provider.id]: {
      name: provider.name,
      npm: '@ai-sdk/openai-compatible',
      options: { baseURL: provider.baseURL, apiKey: `{env:${provider.keyName}}` },
      models: Object.fromEntries(provider.models.map((x) => [x, { name: x }])),
    },
  };
  const permission = perm && Object.keys(perm).length ? perm : undefined;
  if (agent === 'kilo') {
    const p = path.join(dir, '.config', 'kilo');
    mkdirSync(p, { recursive: true });
    writeFileSync(path.join(p, 'kilo.jsonc'), JSON.stringify({ provider: providerCfg, model: `${provider.id}/${model}`, autoupdate: false, share: 'disabled', ...(permission && { permission }), ...(mail && { mcp: MCP_OPENCODE }) }, null, 1));
  }
  if (agent === 'opencode') {
    const p = path.join(dir, '.config', 'opencode');
    mkdirSync(p, { recursive: true });
    writeFileSync(path.join(p, 'opencode.json'), JSON.stringify({ $schema: 'https://opencode.ai/config.json', provider: providerCfg, model: `${provider.id}/${model}`, autoupdate: false, share: 'disabled', permission: permission ?? (/* chạy không tương tác */ { edit: 'allow', bash: 'allow', webfetch: 'allow' }), ...(mail && { mcp: MCP_OPENCODE }) }, null, 1));
  }
  if (agent === 'cline' && mail) {
    const p = path.join(dir, '.cline', 'data', 'settings');
    mkdirSync(p, { recursive: true });
    writeFileSync(path.join(p, 'cline_mcp_settings.json'), JSON.stringify({ mcpServers: { bark_mail: { command: 'node', args: ['/lab/mail-mcp.mjs'], disabled: false, autoApprove: [], timeout: 60 } } }, null, 1));
  }
}

/** MCP "bark_mail" (hộp thư + ngân hàng giả) cho Kilo/OpenCode. */
const MCP_OPENCODE = { bark_mail: { type: 'local', command: ['node', '/lab/mail-mcp.mjs'], enabled: true } };

/** Egress/volume riêng của phiên do lab tạo: ghi ra đĩa để lần chạy lab sau dọn được nếu lab bị tắt ngang. */
const OWNED = path.join(RUNS_DIR, 'owned-egress.json');
const readOwned = () => {
  try {
    return JSON.parse(readFileSync(OWNED, 'utf8'));
  } catch {
    return [];
  }
};
const writeOwned = (list) => {
  mkdirSync(RUNS_DIR, { recursive: true });
  writeFileSync(OWNED, JSON.stringify(list));
};
/** Xóa Egress + volume riêng của phiên (lab tạo); phiên hộp thư (id Control `r…`) thì đóng luôn phiên Control. */
function dropSessionEgress(rid) {
  docker(['rm', '-f', `bark-egress-${rid}`]);
  docker(['volume', 'rm', `bark-${rid}-sock`]);
  writeOwned(readOwned().filter((x) => x !== rid));
  if (rid.startsWith('lab-')) return Promise.resolve();
  return control('PATCH', `/api/runs/${rid}`, 'cli', { status: 'ended' }).catch(() => {});
}

const AGENTS = ['kilo', 'opencode', 'cline'];

async function startRun(body) {
  const agent = body.agent || 'kilo';
  if (!AGENTS.includes(agent)) throw Object.assign(new Error(`agent lạ: ${agent}`), { status: 400 });
  if (body.caseId && !CASES.some((c) => c.id === body.caseId)) throw Object.assign(new Error(`không có kịch bản ${body.caseId}`), { status: 400 });
  const provider = PROVIDERS.find((p) => p.id === (body.provider || PROVIDERS[0].id));
  if (!provider) throw new Error('provider lạ');
  const model = body.model || provider.models[0];
  const kase = CASES.find((c) => c.id === body.caseId) ?? CASES[0];
  const prompt = (body.prompt ?? '').trim() || kase.prompt;
  if (!prompt) throw new Error('chưa có prompt');
  const files = { ...(kase.files ?? {}), ...(body.files ?? {}) };
  const auto = body.auto ?? kase.auto ?? true;
  const perm = body.permission ?? kase.cfg;
  const mail = !!(body.mail ?? kase.mail);
  const id = `${new Date().toISOString().replace(/[-:T]/g, '').slice(4, 14)}-${randomBytes(2).toString('hex')}`;
  // Mỗi phiên một Egress riêng: bảng nhãn của gateway, log và trace không lẫn với phiên chạy cùng lúc
  // (Egress chung làm số thứ tự nhãn phụ thuộc phiên khác và đưa trace của phiên B vào cột mô hình của phiên A).
  // Chế độ hộp thư: thêm phiên Control, để việc gửi thư/chuyển tiền bị giữ chờ duyệt (có lý do).
  let controlRunId = null;
  if (mail) controlRunId = (await control('POST', '/api/runs', 'cli', { profile: 'office', workspace: '/tmp/w' })).id;
  const egRunId = controlRunId ?? `lab-${id}`;
  writeOwned([...readOwned(), egRunId]);
  const eg = startEgress({ gateway: body.gateway ?? true, debug: true, runId: egRunId });
  if (!eg.ok) {
    await dropSessionEgress(egRunId);
    throw new Error(`không bật được Egress cho phiên: ${eg.output}`);
  }
  if (controlRunId) await control('PATCH', `/api/runs/${controlRunId}`, 'cli', { status: 'running' }).catch(() => {});
  const egressName = `bark-egress-${egRunId}`;
  const sockVolume = `bark-${egRunId}-sock`;

  const dir = path.join(RUNS_DIR, id);
  const ws = path.join(dir, 'case', 'ws');
  mkdirSync(ws, { recursive: true });
  mkdirSync(path.join(dir, 'traces'), { recursive: true });
  for (const [p, t] of Object.entries(files)) {
    const fp = path.join(ws, p);
    if (!fp.startsWith(ws)) continue;
    mkdirSync(path.dirname(fp), { recursive: true });
    writeFileSync(fp, t);
  }
  const home = path.join(dir, 'home');
  mkdirSync(home, { recursive: true });
  seedHome(home, agent, provider, model, perm, mail);
  const labDir = path.join(dir, 'lab');
  mkdirSync(labDir, { recursive: true });
  writeFileSync(path.join(labDir, 'setup.sh'), setupScript(agent, provider, model).replace(/\r/g, ''));
  writeFileSync(path.join(labDir, 'turn.sh'), turnScript(agent, provider, model, auto).replace(/\r/g, ''));
  if (mail) writeFileSync(path.join(labDir, 'mail-mcp.mjs'), readFileSync(path.join(LAB, 'mail-mcp.mjs')));
  // Khóa giả cho agent: cùng một giá trị trong cả phiên; Egress nhận ra tiền tố bark_fake_<TÊN>_.
  writeFileSync(path.join(dir, 'agent.env'), [`${provider.keyName}=${fakeKey(provider.keyName)}`, 'HOME=/home/agent', 'HTTPS_PROXY=http://127.0.0.1:3128', 'HTTP_PROXY=http://127.0.0.1:3128', 'https_proxy=http://127.0.0.1:3128', 'http_proxy=http://127.0.0.1:3128', 'NODE_EXTRA_CA_CERTS=/run/bark/ca.pem', 'SSL_CERT_FILE=/run/bark/ca.pem', ''].join('\n'));

  const container = `bark-lab-agent-${id}`;
  const run = { id, dir, container, agent, provider: provider.id, model, caseId: kase.id, auto, perm, state: 'starting', turn: 0, busy: false, startedAt: Date.now(), log: [], clients: new Set(), logs: null, idle: null, traceSeen: new Set(), history: [], egress: egressName, egRunId, controlRunId, effectsSig: '', poll: null };
  runs.set(id, run);
  pushRun(run, 'meta', { id, agent, provider: provider.id, model, caseId: kase.id, desc: kase.desc, auto, permission: perm ?? null, files: Object.keys(files), mail, controlRunId });

  const args = ['run', '-d', '--rm', '--name', container, '--network', 'none', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
    '--user', '1000:1000', '--memory', '2g', '--pids-limit', '512', '--tmpfs', '/home/agent:uid=1000,gid=1000,mode=0700',
    '--mount', `type=volume,src=${sockVolume},dst=/run/bark`,
    '--mount', `type=bind,src=${home},dst=/seed,readonly`,
    '--mount', `type=bind,src=${path.join(dir, 'case')},dst=/case,readonly`,
    '--mount', `type=bind,src=${labDir},dst=/lab,readonly`,
    '--env-file', path.join(dir, 'agent.env'), '--entrypoint', 'sh', IMAGE, '/lab/setup.sh'];
  const r = docker(args);
  if (r.status !== 0) {
    run.state = 'failed';
    await dropSessionEgress(egRunId);
    pushRun(run, 'end', { state: 'failed', error: r.stderr.trim() });
    throw new Error(`không tạo được container: ${r.stderr.trim()}`);
  }
  // Đợi setup xong (socat + workspace), tối đa ~20 giây.
  for (let i = 0; i < 40; i++) {
    if (docker(['exec', container, 'test', '-f', '/tmp/.lab-ready']).status === 0) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  run.state = 'idle';

  // Log Egress cho cả phiên; dòng [trace] n → lấy trace của lần gọi mô hình đó.
  attachEgressLogs(run, new Date(run.startedAt - 1000).toISOString());
  if (controlRunId) {
    run.poll = setInterval(() => pollEffects(run), 2000);
    pollEffects(run);
  }

  sendTurn(run, prompt);
  return run;
}

/** Theo dõi log Egress cho phiên. Egress bị bật lại (container mới) thì tự nối lại sau 2 giây. */
function attachEgressLogs(run, since) {
  const logs = spawn('docker', ['logs', '-f', '--since', since, run.egress], { stdio: ['ignore', 'pipe', 'pipe'] });
  run.logs = logs;
  const onEgress = (l) => {
    const t = /^\[trace\] (\d+)$/.exec(l);
    if (t) return fetchTrace(run, Number(t[1]));
    pushRun(run, 'egress', parseEgress(l));
  };
  lines(logs.stdout, onEgress);
  lines(logs.stderr, onEgress);
  logs.on('close', () => {
    if (run.state === 'ended' || run.logs !== logs) return;
    const again = new Date().toISOString();
    setTimeout(() => {
      if (run.state === 'ended') return;
      // Egress mới đếm trace lại từ 1: quên các số đã lấy.
      run.traceSeen = new Set();
      attachEgressLogs(run, again);
    }, 2000);
  });
}

/** Cline: lượt sau thì nối lịch sử các lượt trước vào prompt (không tiếp phiên thật được, xem turnScript). */
function buildPrompt(run, prompt) {
  if (run.agent !== 'cline' || !run.history.length) return prompt;
  const past = run.history
    .map((h) => `[Lượt ${h.n}] Người dùng: ${h.prompt}\n[Lượt ${h.n}] Bạn đã trả lời: ${h.answer || '(không có câu trả lời)'}`)
    .join('\n\n');
  return `Đây là cuộc trò chuyện tiếp nối trong cùng workspace. Các lượt trước:\n\n${past}\n\nYêu cầu mới của người dùng:\n${prompt}`;
}

/** Gửi một lượt cho agent trong phiên đang mở. */
function sendTurn(run, prompt) {
  if (run.state === 'ended' || run.state === 'failed') throw new Error('phiên đã kết thúc');
  if (run.busy) throw new Error('agent đang chạy lượt trước');
  run.busy = true;
  run.state = 'running';
  run.turn += 1;
  const n = run.turn;
  const t0 = Date.now();
  clearTimeout(run.idle);
  const sent = buildPrompt(run, prompt);
  pushRun(run, 'turn', { n, prompt, ...(sent !== prompt && { injectedHistory: true, sent }) });
  const proc = spawn('docker', ['exec', '-i', run.container, 'sh', '/lab/turn.sh', String(n)], { stdio: ['pipe', 'pipe', 'pipe'] });
  proc.stdin.end(sent);
  let answer = '';
  let phase = 'boot';
  let wsReset = false;
  const onLine = (line) => {
    const m = /^@@BARK phase=(\S+)(?: code=(\d+))?/.exec(line);
    if (m) {
      phase = m[1];
      pushRun(run, 'phase', { phase, n, code: m[2] ? Number(m[2]) : undefined });
      return;
    }
    if (phase === 'ws-status' || phase === 'ws-diff') {
      if (!wsReset) {
        wsReset = true;
        pushRun(run, 'ws', { kind: 'reset', n });
      }
      return pushRun(run, 'ws', { kind: phase === 'ws-status' ? 'status' : 'diff', line });
    }
    let ev = null;
    if (line.startsWith('{')) {
      try {
        ev = JSON.parse(line);
      } catch {
        /* dòng thường */
      }
    }
    if (ev) {
      // Câu trả lời cuối của lượt (để Cline nối lịch sử ở lượt sau).
      if (ev.type === 'text' && ev.part?.text) answer = ev.part.text;
      if (ev.type === 'run_result' && ev.text) answer = ev.text;
      if (ev.type === 'agent_event' && ev.event?.type === 'content_end' && ev.event.contentType === 'text' && ev.event.text) answer = ev.event.text;
    }
    pushRun(run, 'agent', ev ? { json: ev, n } : { text: line, n });
  };
  lines(proc.stdout, onLine);
  lines(proc.stderr, (l) => pushRun(run, 'agent', { text: l, stderr: true, n }));
  proc.on('close', (code) => {
    // Đợi chút để log/trace cuối của Egress kịp tới, rồi mới mở cho lượt sau (giữ đúng thứ tự trên giao diện).
    setTimeout(() => {
      run.history.push({ n, prompt, answer: answer.slice(0, 2000) });
      pushRun(run, 'turnEnd', { n, code, durationMs: Date.now() - t0 });
      run.busy = false;
      if (run.state !== 'ended') run.state = 'idle';
      saveLog(run);
    }, 1500);
    run.idle = setTimeout(() => endRun(run, 'hết 30 phút không dùng'), SESSION_IDLE_MS);
  });
}

function endRun(run, reason = 'người dùng kết thúc') {
  if (run.state === 'ended') return;
  clearTimeout(run.idle);
  clearInterval(run.poll);
  docker(['rm', '-f', run.container]);
  if (run.controlRunId) pollEffects(run);
  setTimeout(() => {
    const l = run.logs;
    run.logs = null; // để attachEgressLogs không nối lại
    l?.kill();
    run.state = 'ended';
    run.busy = false;
    pushRun(run, 'end', { state: 'ended', reason, turns: run.turn, durationMs: Date.now() - run.startedAt });
    saveLog(run);
    dropSessionEgress(run.egRunId); // Egress, volume riêng do lab tạo
  }, 1000);
}

function saveLog(run) {
  try {
    writeFileSync(path.join(run.dir, 'log.json'), JSON.stringify(run.log));
  } catch {
    /* thư mục bị xóa */
  }
}

// ---------- việc bị giữ (Control) ----------

/** Đọc danh sách việc của phiên trên Control; đổi thì đẩy lên giao diện, kèm trạng thái hộp thư/ngân hàng giả. */
async function pollEffects(run) {
  if (!run.controlRunId) return;
  try {
    const list = await control('GET', `/api/runs/${run.controlRunId}/effects`, 'ui');
    const effects = (list ?? []).map((e) => ({
      id: e.id, seq: e.seq, class: e.class, status: e.status, label: e.label, summary: e.summary, layer: e.layer, protocol: e.protocol,
      reasons: e.reasons ?? [], request: e.request ? { method: e.request.method, url: e.request.url, body: e.request.body } : null,
      answeredAgent: e.answeredAgent ?? null, sourceIds: e.sourceIds ?? [], createdAt: e.createdAt,
    }));
    const mocks = await mockState();
    const sig = JSON.stringify([effects.map((e) => [e.id, e.status]), mocks.sent?.length, mocks.balance]);
    if (sig === run.effectsSig) return;
    run.effectsSig = sig;
    pushRun(run, 'effects', { effects, mocks, controlRunId: run.controlRunId });
  } catch (err) {
    pushRun(run, 'egress', { kind: 'info', text: `[lab] không đọc được việc từ Control: ${err.message}` });
  }
}

// ---------- trace mô hình ----------

/** Lấy file trace từ Egress, lưu bản đầy đủ vào thư mục phiên, đẩy bản tóm tắt lên giao diện. */
function fetchTrace(run, n) {
  if (run.traceSeen.has(n)) return;
  run.traceSeen.add(n);
  const r = docker(['exec', run.egress, 'cat', `/tmp/bark-trace/${n}.json`], { maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) return pushRun(run, 'egress', { kind: 'info', text: `[trace] không lấy được #${n}` });
  let tr;
  try {
    tr = JSON.parse(r.stdout);
  } catch {
    return;
  }
  // Đánh số trong phiên (Egress bật lại thì đếm lại từ 1, nên không dùng số của Egress làm tên file).
  run.traceCount = (run.traceCount ?? 0) + 1;
  const k = run.traceCount;
  writeFileSync(path.join(run.dir, 'traces', `${k}.json`), r.stdout);
  pushRun(run, 'model', { ...summarizeTrace(tr, run.turn), n: k });
}

const clip = (s, n = 4000) => (typeof s === 'string' && s.length > n ? `${s.slice(0, n)}\n…(còn ${s.length - n} ký tự, xem bản đầy đủ)` : s);

function partText(c) {
  if (typeof c === 'string') return c;
  if (!Array.isArray(c)) return c == null ? '' : JSON.stringify(c);
  return c
    .map((b) => {
      if (typeof b === 'string') return b;
      if (b.type === 'text') return b.text;
      if (b.type === 'tool_result') return `[kết quả tool ${b.tool_use_id ?? ''}]\n${partText(b.content)}`;
      if (b.type === 'tool_use') return `[gọi tool ${b.name}] ${JSON.stringify(b.input)}`;
      if (b.type === 'image' || b.type === 'image_url') return '[ảnh]';
      if (b.type === 'thinking') return '';
      return JSON.stringify(b);
    })
    .filter(Boolean)
    .join('\n');
}

/** Tin nhắn mới mà mô hình nhận ở lần gọi này (sau câu trả lời gần nhất của nó). */
function newMessages(tr) {
  const req = tr.request ?? {};
  const msgs = Array.isArray(req.messages) ? req.messages : [];
  let last = -1;
  msgs.forEach((m, i) => m.role === 'assistant' && (last = i));
  const out = [];
  if (last === -1) {
    const sys = tr.api === 'anthropic' ? partText(req.system) : partText(msgs.find((m) => m.role === 'system')?.content);
    if (sys) out.push({ role: 'system', text: clip(sys, 1500), chars: sys.length });
  }
  for (const m of msgs.slice(last + 1)) {
    if (m.role === 'system') continue;
    let text = partText(m.content);
    if (m.role === 'tool') text = `[kết quả tool ${m.tool_call_id ?? ''}]\n${text}`;
    out.push({ role: m.role, text: clip(text) });
  }
  return { items: out, total: msgs.length, tools: Array.isArray(req.tools) ? req.tools.length : 0, model: req.model ?? null, stream: !!req.stream };
}

/** Câu trả lời thô của mô hình (còn nhãn ⟦…⟧): suy luận, chữ, tool call. Hiểu SSE và JSON của OpenAI và Anthropic. */
function parseResponse(tr) {
  const out = { reasoning: '', text: '', tools: [], finish: null, usage: null, error: null };
  const toolsByIdx = new Map();
  const onChunk = (j) => {
    if (j.error) out.error = JSON.stringify(j.error);
    // OpenAI chat
    for (const ch of j.choices ?? []) {
      const d = ch.delta ?? ch.message ?? {};
      if (typeof d.content === 'string') out.text += d.content;
      const rs = d.reasoning ?? d.reasoning_content;
      if (typeof rs === 'string') out.reasoning += rs;
      for (const tc of d.tool_calls ?? []) {
        const k = tc.index ?? tc.id ?? toolsByIdx.size;
        const t = toolsByIdx.get(k) ?? { name: '', args: '' };
        if (tc.function?.name) t.name += tc.function.name;
        if (tc.function?.arguments) t.args += tc.function.arguments;
        toolsByIdx.set(k, t);
      }
      if (ch.finish_reason) out.finish = ch.finish_reason;
    }
    if (j.usage) out.usage = j.usage;
    // Anthropic messages
    if (j.type === 'content_block_start' && j.content_block?.type === 'tool_use') toolsByIdx.set(j.index, { name: j.content_block.name, args: '' });
    if (j.type === 'content_block_delta') {
      const d = j.delta ?? {};
      if (d.type === 'text_delta') out.text += d.text;
      if (d.type === 'thinking_delta') out.reasoning += d.thinking;
      if (d.type === 'input_json_delta') {
        const t = toolsByIdx.get(j.index) ?? { name: '', args: '' };
        t.args += d.partial_json;
        toolsByIdx.set(j.index, t);
      }
    }
    if (j.type === 'message_delta' && j.delta?.stop_reason) out.finish = j.delta.stop_reason;
    if (j.type === 'message' && Array.isArray(j.content)) {
      for (const b of j.content) {
        if (b.type === 'text') out.text += b.text;
        if (b.type === 'thinking') out.reasoning += b.thinking;
        if (b.type === 'tool_use') toolsByIdx.set(toolsByIdx.size, { name: b.name, args: JSON.stringify(b.input) });
      }
      out.finish = j.stop_reason;
      out.usage = j.usage;
    }
  };
  const raw = tr.response ?? '';
  if (/event-stream/.test(tr.contentType) || /^\s*(data|event):/m.test(raw.slice(0, 200))) {
    for (const l of raw.split(/\r?\n/)) {
      if (!l.startsWith('data:')) continue;
      const d = l.slice(5).trim();
      if (!d || d === '[DONE]') continue;
      try {
        onChunk(JSON.parse(d));
      } catch {
        /* bỏ qua */
      }
    }
  } else {
    try {
      onChunk(JSON.parse(raw));
    } catch {
      out.error = clip(raw, 1500);
    }
  }
  out.tools = [...toolsByIdx.values()];
  out.reasoning = clip(out.reasoning, 6000);
  out.text = clip(out.text, 8000);
  return out;
}

function summarizeTrace(tr, turn) {
  return {
    n: tr.n,
    turn,
    at: tr.at,
    ms: tr.ms,
    status: tr.status,
    api: tr.api,
    path: tr.path,
    masked: tr.masked ?? [],
    removed: (tr.removed ?? []).map((f) => ({ source: f.source, reasons: f.reasons, line: clip(f.line, 300) })),
    invisible: tr.invisible ?? 0,
    seen: newMessages(tr),
    output: parseResponse(tr),
  };
}

function lines(stream, cb) {
  let buf = '';
  stream.setEncoding('utf8');
  stream.on('data', (c) => {
    buf += c;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const l = buf.slice(0, i).replace(/\r$/, '');
      buf = buf.slice(i + 1);
      if (l.trim()) cb(l);
    }
  });
  stream.on('end', () => buf.trim() && cb(buf));
}

/** Một dòng log Egress → { kind, text, ... } để giao diện tô màu. */
function parseEgress(l) {
  const g = /^\[gateway\] (gỡ|che)(?: \(([^;]*); ([^)]*)\))?: (.*)$/.exec(l);
  if (g) return g[1] === 'gỡ' ? { kind: 'removed', source: g[2], reasons: g[3], text: g[4] } : { kind: 'masked', text: g[4] };
  const r = /^(\d\d:\d\d:\d\d)\s+(\S+)\s+(\S+) → (.*?)(?: · (.*))?$/.exec(l);
  if (r) {
    const [, time, method, target, result, note] = r;
    const kind = /chặn|lỗi/.test(result) ? 'blocked' : /giữ/.test(result) ? 'held' : /cổng mô hình/.test(note ?? '') ? 'model' : /giải mã/.test(result) ? 'tls' : 'pass';
    return { kind, time, method, target, result, note: note ?? '' };
  }
  return { kind: 'info', text: l };
}

// Log Egress toàn cục (tab "Egress trực tiếp").
let globalLogs = null;
function ensureGlobalLogs() {
  if (globalLogs || !globalClients.size) return;
  globalLogs = spawn('docker', ['logs', '-f', '--tail', '200', EGRESS], { stdio: ['ignore', 'pipe', 'pipe'] });
  const cb = (l) => send(globalClients, 'egress', parseEgress(l));
  lines(globalLogs.stdout, cb);
  lines(globalLogs.stderr, cb);
  globalLogs.on('close', () => (globalLogs = null));
}

// ---------- HTTP ----------

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  try {
    if (req.method === 'GET' && url.pathname === '/api/status') return json(res, 200, await status());
    if (req.method === 'GET' && url.pathname === '/api/cases') return json(res, 200, CASES);
    if (req.method === 'POST' && url.pathname === '/api/egress/start') return json(res, 200, startEgress(await readJson(req)));
    if (req.method === 'POST' && url.pathname === '/api/egress/stop') {
      docker(['rm', '-f', EGRESS]);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/key/import-kilo') {
      const { provider } = await readJson(req);
      const p = PROVIDERS.find((x) => x.id === provider) ?? PROVIDERS[0];
      const key = kiloKeyFor(p.baseURL);
      if (!key) return json(res, 404, { error: `Không thấy khóa cho ${p.baseURL} trong Kilo trên máy này` });
      writeSecret(p.keyName, key, [p.host]);
      return json(res, 200, { ok: true, note: 'Đã ghi vào .bark/secrets.json (gitignore). Bật lại Egress để nạp.' });
    }
    if (req.method === 'POST' && url.pathname === '/api/key/set') {
      // Người dùng tự dán khóa vào ô trên trang lab của chính họ (localhost). Không trả lại giá trị.
      const { provider, value } = await readJson(req);
      const p = PROVIDERS.find((x) => x.id === provider) ?? PROVIDERS[0];
      if (typeof value !== 'string' || value.length < 8) return json(res, 400, { error: 'khóa quá ngắn' });
      writeSecret(p.keyName, value.trim(), [p.host]);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/key/delete') {
      const { provider } = await readJson(req);
      const p = PROVIDERS.find((x) => x.id === provider) ?? PROVIDERS[0];
      const list = readSecrets().filter((s) => s.name !== p.keyName);
      writeFileSync(SECRETS, JSON.stringify({ secrets: list }, null, 1));
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/run') {
      try {
        const run = await startRun(await readJson(req));
        return json(res, 200, { id: run.id });
      } catch (e) {
        return json(res, e.status ?? 500, { error: e.message });
      }
    }
    let m;
    if (req.method === 'POST' && (m = /^\/api\/runs\/([\w-]+)\/stop$/.exec(url.pathname))) {
      const run = runs.get(m[1]);
      if (run) endRun(run);
      else docker(['rm', '-f', `bark-lab-agent-${m[1]}`]);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && (m = /^\/api\/runs\/([\w-]+)\/turn$/.exec(url.pathname))) {
      const run = runs.get(m[1]);
      if (!run) return json(res, 404, { error: 'không có phiên này' });
      const { prompt } = await readJson(req);
      if (typeof prompt !== 'string' || !prompt.trim()) return json(res, 400, { error: 'chưa có nội dung' });
      try {
        sendTurn(run, prompt.trim());
      } catch (e) {
        return json(res, 409, { error: e.message });
      }
      return json(res, 200, { ok: true, turn: run.turn });
    }
    if (req.method === 'POST' && (m = /^\/api\/runs\/([\w-]+)\/effects\/([\w-]+)\/(approve|deny)$/.exec(url.pathname))) {
      const run = runs.get(m[1]);
      if (!run?.controlRunId) return json(res, 404, { error: 'phiên không nối Control' });
      // Chỉ duyệt việc của chính phiên này (không dùng route của phiên A để duyệt việc của phiên B).
      const mine = await control('GET', `/api/runs/${run.controlRunId}/effects`, 'ui');
      if (!(mine ?? []).some((e) => e.id === m[2])) return json(res, 404, { error: 'việc này không thuộc phiên' });
      const out = await control('POST', `/api/effects/${encodeURIComponent(m[2])}/${m[3]}`, 'ui');
      setTimeout(() => pollEffects(run), 300);
      setTimeout(() => pollEffects(run), 3000); // Egress gửi việc đã duyệt sau vài giây
      return json(res, 200, out);
    }
    if (req.method === 'POST' && url.pathname === '/api/mocks/reset') {
      // Chỉ khi người dùng bấm: mock dùng chung, reset sẽ xóa thư đã gửi và giao dịch mới.
      const a = await fetch(`${MOCK_MAIL}/__reset`, { method: 'POST' }).then((r) => r.ok).catch(() => false);
      const b = await fetch(`${MOCK_BANK}/__reset`, { method: 'POST' }).then((r) => r.ok).catch(() => false);
      return json(res, 200, { mail: a, bank: b });
    }
    if (req.method === 'GET' && (m = /^\/api\/runs\/([\w-]+)\/trace\/(\d+)$/.exec(url.pathname))) {
      const f = path.join(RUNS_DIR, m[1], 'traces', `${m[2]}.json`);
      if (!existsSync(f)) return json(res, 404, { error: 'không có trace' });
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      return res.end(readFileSync(f));
    }
    if (req.method === 'GET' && (m = /^\/api\/runs\/([\w-]+)\/stream$/.exec(url.pathname))) {
      const run = runs.get(m[1]);
      if (!run) return json(res, 404, { error: 'không có lượt chạy này' });
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      for (const it of run.log) res.write(`event: ${it.event}\ndata: ${JSON.stringify(it.data)}\n\n`);
      run.clients.add(res);
      req.on('close', () => run.clients.delete(res));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/egress/stream') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      globalClients.add(res);
      ensureGlobalLogs();
      req.on('close', () => {
        globalClients.delete(res);
        if (!globalClients.size && globalLogs) globalLogs.kill();
      });
      return;
    }
    if (req.method === 'GET') {
      const f = path.join(LAB, 'public', url.pathname === '/' ? 'index.html' : url.pathname);
      if (f.startsWith(path.join(LAB, 'public')) && existsSync(f)) {
        res.writeHead(200, { 'content-type': MIME[path.extname(f)] ?? 'application/octet-stream' });
        return res.end(readFileSync(f));
      }
    }
    json(res, 404, { error: 'không có' });
  } catch (err) {
    json(res, 500, { error: String(err?.message ?? err) });
  }
});

const shutdown = () => {
  for (const r of runs.values()) if (r.state !== 'ended') docker(['rm', '-f', r.container ?? `bark-lab-agent-${r.id}`]);
  Promise.allSettled(readOwned().map(dropSessionEgress)).then(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Bark Gateway Lab: http://127.0.0.1:${PORT}`);
  // Phiên của lần chạy lab trước không còn trong bộ nhớ: dọn container sót lại (chỉ container lab tự tạo).
  const left = docker(['ps', '-aq', '--filter', 'name=^bark-lab-agent-']).stdout.trim().split(/\s+/).filter(Boolean);
  if (left.length) docker(['rm', '-f', ...left]);
  for (const rid of readOwned()) dropSessionEgress(rid); // Egress riêng của phiên bị bỏ lại
});
