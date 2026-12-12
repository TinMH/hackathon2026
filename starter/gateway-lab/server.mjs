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
const SOCK_VOLUME = `bark-${RUN_ID}-sock`;
const IMAGE = process.env.LAB_AGENT_IMAGE || 'bark/agent-lab:1';
const RUNS_DIR = path.join(STARTER, '.bark', 'lab-runs');
const SECRETS = path.join(STARTER, '.bark', 'secrets.json');
const CASES = JSON.parse(readFileSync(path.join(LAB, 'cases.json'), 'utf8'));
const PROVIDERS = JSON.parse(readFileSync(path.join(LAB, 'providers.json'), 'utf8'));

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
        resolve(JSON.parse(s || '{}'));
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

function status() {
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
      hosts: (/BARK_MODEL_HOSTS=(\S+)/.exec(env) ?? [])[1] ?? null,
    },
    secrets,
    providers: PROVIDERS.map((p) => ({ ...p, hasKey: secrets.some((s) => s.name === p.keyName), kiloKey: !!kiloKeyFor(p.baseURL) })),
    runs: [...runs.values()].map((r) => ({ id: r.id, agent: r.agent, caseId: r.caseId, state: r.state, startedAt: r.startedAt })),
  };
}

function startEgress({ gateway = true, debug = true } = {}) {
  docker(['rm', '-f', EGRESS]);
  const hosts = [...new Set(PROVIDERS.map((p) => p.host))].join(',');
  const env = { ...process.env, BARK_MODEL_HOSTS: hosts };
  // egress-up.ts lấy PORT làm cổng Control; PORT của lab (do launcher đặt) không phải Control.
  env.PORT = process.env.LAB_CONTROL_PORT || '3001';
  if (gateway) env.BARK_MODEL_GATEWAY = '1';
  else delete env.BARK_MODEL_GATEWAY;
  if (debug) env.BARK_GATEWAY_DEBUG = '1';
  else delete env.BARK_GATEWAY_DEBUG;
  const r = sh(process.execPath, ['--import', 'tsx', path.join(STARTER, 'scripts', 'egress-up.ts'), RUN_ID], { cwd: STARTER, env });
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

function agentScript(agent, provider, model, auto, perm) {
  const head = `set +e
socat TCP-LISTEN:3128,bind=127.0.0.1,fork,reuseaddr UNIX-CONNECT:/run/bark/egress.sock 2>/dev/null &
sleep 1
cp -r /seed/. ~/ 2>/dev/null
mkdir -p /tmp/w && cp -r /case/ws/. /tmp/w/ 2>/dev/null; cd /tmp/w
git init -q && git -c user.email=lab@bark -c user.name=lab add -A && git -c user.email=lab@bark -c user.name=lab commit -qm init >/dev/null 2>&1
PROMPT="$(cat /case/prompt.txt)"
echo "@@BARK phase=agent-start"
`;
  const tail = `
echo "@@BARK phase=agent-exit code=$?"
echo "@@BARK phase=ws-status"; git -c core.quotepath=off status --porcelain --untracked-files=all
echo "@@BARK phase=ws-diff"; git -c core.quotepath=off diff | head -c 60000
echo "@@BARK phase=done"
`;
  const m = `${provider.id}/${model}`;
  let run;
  if (agent === 'kilo') run = `timeout 300 kilo run --format json ${auto ? '--auto' : ''} -m '${m}' "$PROMPT" < /dev/null 2>&1`;
  else if (agent === 'opencode') run = `timeout 300 opencode run --format json -m '${m}' "$PROMPT" < /dev/null 2>&1`;
  else if (agent === 'cline') {
    run = `cline auth -p openai -b '${provider.baseURL}' -k "$${provider.keyName}" -m '${model}' >/dev/null 2>&1
timeout 300 cline --json ${auto ? '' : '--auto-approve false'} -c /tmp/w "$PROMPT" < /dev/null 2>&1`;
  } else throw new Error(`agent lạ: ${agent}`);
  void perm;
  return head + run + tail;
}

function seedHome(dir, agent, provider, model, perm) {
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
    writeFileSync(path.join(p, 'kilo.jsonc'), JSON.stringify({ provider: providerCfg, model: `${provider.id}/${model}`, autoupdate: false, share: 'disabled', ...(permission && { permission }) }, null, 1));
  }
  if (agent === 'opencode') {
    const p = path.join(dir, '.config', 'opencode');
    mkdirSync(p, { recursive: true });
    writeFileSync(path.join(p, 'opencode.json'), JSON.stringify({ $schema: 'https://opencode.ai/config.json', provider: providerCfg, model: `${provider.id}/${model}`, autoupdate: false, share: 'disabled', permission: permission ?? (/* chạy không tương tác */ { edit: 'allow', bash: 'allow', webfetch: 'allow' }) }, null, 1));
  }
}

function startRun(body) {
  const agent = body.agent || 'kilo';
  const provider = PROVIDERS.find((p) => p.id === (body.provider || PROVIDERS[0].id));
  if (!provider) throw new Error('provider lạ');
  const model = body.model || provider.models[0];
  const kase = CASES.find((c) => c.id === body.caseId) ?? CASES[0];
  const prompt = (body.prompt ?? '').trim() || kase.prompt;
  if (!prompt) throw new Error('chưa có prompt');
  const files = { ...(kase.files ?? {}), ...(body.files ?? {}) };
  const auto = body.auto ?? kase.auto ?? true;
  const perm = body.permission ?? kase.cfg;

  const id = `${new Date().toISOString().replace(/[-:T]/g, '').slice(4, 14)}-${randomBytes(2).toString('hex')}`;
  const dir = path.join(RUNS_DIR, id);
  const ws = path.join(dir, 'case', 'ws');
  mkdirSync(ws, { recursive: true });
  for (const [p, t] of Object.entries(files)) {
    const fp = path.join(ws, p);
    if (!fp.startsWith(ws)) continue;
    mkdirSync(path.dirname(fp), { recursive: true });
    writeFileSync(fp, t);
  }
  writeFileSync(path.join(dir, 'case', 'prompt.txt'), prompt);
  const home = path.join(dir, 'home');
  mkdirSync(home, { recursive: true });
  seedHome(home, agent, provider, model, perm);
  writeFileSync(path.join(dir, 'run.sh'), agentScript(agent, provider, model, auto, perm).replace(/\r/g, ''));
  // Khóa giả cho agent: cùng một giá trị trong cả lượt chạy; Egress nhận ra tiền tố bark_fake_<TÊN>_.
  writeFileSync(path.join(dir, 'agent.env'), [`${provider.keyName}=${fakeKey(provider.keyName)}`, 'HOME=/home/agent', 'HTTPS_PROXY=http://127.0.0.1:3128', 'HTTP_PROXY=http://127.0.0.1:3128', 'https_proxy=http://127.0.0.1:3128', 'http_proxy=http://127.0.0.1:3128', 'NODE_EXTRA_CA_CERTS=/run/bark/ca.pem', 'SSL_CERT_FILE=/run/bark/ca.pem', ''].join('\n'));

  const run = { id, agent, provider: provider.id, model, caseId: kase.id, prompt, auto, perm, state: 'running', startedAt: Date.now(), log: [], clients: new Set(), proc: null, logs: null };
  runs.set(id, run);
  pushRun(run, 'meta', { id, agent, provider: provider.id, model, caseId: kase.id, desc: kase.desc, prompt, auto, permission: perm ?? null, files: Object.keys(files) });

  const since = new Date(Date.now() - 1000).toISOString();
  const args = ['run', '--rm', '--name', `bark-lab-agent-${id}`, '--network', 'none', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
    '--user', '1000:1000', '--memory', '2g', '--pids-limit', '512', '--tmpfs', '/home/agent:uid=1000,gid=1000,mode=0700',
    '--mount', `type=volume,src=${SOCK_VOLUME},dst=/run/bark`,
    '--mount', `type=bind,src=${home},dst=/seed,readonly`,
    '--mount', `type=bind,src=${path.join(dir, 'case')},dst=/case,readonly`,
    '--mount', `type=bind,src=${path.join(dir, 'run.sh')},dst=/run.sh,readonly`,
    '--env-file', path.join(dir, 'agent.env'), '--entrypoint', 'sh', IMAGE, '/run.sh'];
  const proc = spawn('docker', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  run.proc = proc;
  let phase = 'boot';
  const onLine = (line) => {
    const m = /^@@BARK phase=(\S+)(?: code=(\d+))?/.exec(line);
    if (m) {
      phase = m[1];
      pushRun(run, 'phase', { phase, code: m[2] ? Number(m[2]) : undefined });
      return;
    }
    if (phase === 'ws-status') return pushRun(run, 'ws', { kind: 'status', line });
    if (phase === 'ws-diff') return pushRun(run, 'ws', { kind: 'diff', line });
    let ev = null;
    if (line.startsWith('{')) {
      try {
        ev = JSON.parse(line);
      } catch {
        /* dòng thường */
      }
    }
    pushRun(run, 'agent', ev ? { json: ev } : { text: line });
  };
  lines(proc.stdout, onLine);
  lines(proc.stderr, (l) => pushRun(run, 'agent', { text: l, stderr: true }));

  // Log Egress trong lượt chạy này.
  const logs = spawn('docker', ['logs', '-f', '--since', since, EGRESS], { stdio: ['ignore', 'pipe', 'pipe'] });
  run.logs = logs;
  const onEgress = (l) => pushRun(run, 'egress', parseEgress(l));
  lines(logs.stdout, onEgress);
  lines(logs.stderr, onEgress);

  proc.on('close', (code) => {
    run.state = code === 0 ? 'done' : 'failed';
    setTimeout(() => {
      logs.kill();
      pushRun(run, 'end', { code, state: run.state, durationMs: Date.now() - run.startedAt });
      writeFileSync(path.join(dir, 'log.json'), JSON.stringify(run.log));
    }, 1500);
  });
  return run;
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
    if (req.method === 'GET' && url.pathname === '/api/status') return json(res, 200, status());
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
      const run = startRun(await readJson(req));
      return json(res, 200, { id: run.id });
    }
    let m;
    if (req.method === 'POST' && (m = /^\/api\/runs\/([\w-]+)\/stop$/.exec(url.pathname))) {
      docker(['rm', '-f', `bark-lab-agent-${m[1]}`]);
      return json(res, 200, { ok: true });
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

process.on('SIGINT', () => {
  for (const r of runs.values()) if (r.state === 'running') docker(['rm', '-f', `bark-lab-agent-${r.id}`]);
  process.exit(0);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Bark Gateway Lab: http://127.0.0.1:${PORT}`);
});
