// Chạy harness thật (Claude Code, Kilo, Codex...) trên project thật, bên trong Bark, từ trang chat.
//   GET  /api/agent/harnesses  → danh sách harness + đã có khóa chưa (ui token)
//   POST /api/agent/run        → { harness, workspace, prompt }; trả luồng NDJSON: log / meta / end (ui token)
//   POST /api/agent/stop       → dừng phiên đang chạy (ui token)
//
// An toàn:
// - Lệnh chạy lấy từ bảng HARNESSES ở server, trình duyệt chỉ chọn tên; không ghép chuỗi shell.
// - `bark run` chép project ra bản sao, agent chạy trong container không card mạng, chỉ cầm khóa giả.
//   Khóa thật nằm trong .bark/secrets.json, Egress thay vào ngay trước khi gửi tới đúng host mô hình.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { BARK_FILES, SecretsFile } from '@bark/shared';
import { HttpError } from '../lib/http.js';
import { requireToken } from '../services/auth.js';

export const router = Router();

const STARTER = path.resolve(import.meta.dirname, '../../..');
const MAX_MS = 15 * 60 * 1000;

type Harness = {
  id: string;
  name: string;
  /** Tên khóa thật cần có trong .bark/secrets.json (null: không cần khóa). */
  key: string | null;
  /** Host mô hình được nhận khóa thật. */
  hosts: string[];
  /** Đã cài trong image agent-dev chưa. */
  installed: boolean;
  /** acp: chat qua `kilo acp` trên bản sao (không qua Docker). */
  via?: 'acp';
  command: (prompt: string) => string[];
};

const HARNESSES: Harness[] = [
  {
    // Không cần mô hình: chạy thẳng câu lệnh shell trong lồng. Dùng để thử luồng và làm phương án dự phòng khi demo.
    id: 'shell',
    name: 'Lệnh shell (thử)',
    key: null,
    hosts: [],
    installed: true,
    command: (p) => ['sh', '-c', p],
  },
  {
    id: 'claude-code',
    name: 'Claude Code',
    key: 'ANTHROPIC_API_KEY',
    hosts: ['api.anthropic.com'],
    installed: true,
    // Không hỏi quyền giữa chừng: Bark là lớp kiểm soát (bản sao + Egress), agent không có ai để hỏi trong container.
    command: (p) => ['claude', '-p', p, '--dangerously-skip-permissions'],
  },
  {
    // Chạy qua `kilo acp` trên bản sao trên máy (routes/kilo.ts), dùng tài khoản Kilo đã đăng nhập trong VS Code.
    id: 'kilo',
    name: 'Kilo Code',
    key: null,
    hosts: [],
    installed: true,
    via: 'acp',
    command: () => [],
  },
  {
    id: 'codex',
    name: 'Codex',
    key: 'OPENAI_API_KEY',
    hosts: ['api.openai.com'],
    installed: false,
    command: (p) => ['codex', 'exec', '--full-auto', p],
  },
];

/** Chỉ đọc TÊN khóa và host, không bao giờ trả giá trị. */
function keyNames(): Map<string, string[]> {
  const file = path.join(STARTER, BARK_FILES.secrets);
  const out = new Map<string, string[]>();
  if (!existsSync(file)) return out;
  try {
    for (const s of SecretsFile.parse(JSON.parse(readFileSync(file, 'utf8'))).secrets) out.set(s.name.toUpperCase(), s.hosts);
  } catch {
    /* sai định dạng: coi như chưa có khóa */
  }
  return out;
}

function status(h: Harness, keys = keyNames()) {
  const hosts = h.key ? keys.get(h.key) : [];
  const keyReady = !h.key || (!!hosts && h.hosts.every((x) => hosts.includes(x)));
  return { id: h.id, name: h.name, key: h.key, hosts: h.hosts, installed: h.installed, keyReady, ready: h.installed && keyReady, via: h.via ?? 'docker' };
}

router.get('/harnesses', requireToken('ui'), (_req, res) => {
  const keys = keyNames();
  res.json(HARNESSES.map((h) => status(h, keys)));
});

let current: ChildProcess | null = null;
let currentRun: string | undefined;

/** Dừng container agent của phiên (giết tiến trình `bark run` không dừng container). Egress giữ lại để còn duyệt. */
function stopContainer(runId: string | undefined): void {
  if (!runId || !/^r[a-z0-9]+$/.test(runId)) return;
  spawnSync('docker', ['stop', '-t', '2', `${process.env.BARK_PREFIX || 'bark'}-${runId}-agent`], { stdio: 'ignore', windowsHide: true });
}

const RunBody = z.object({
  harness: z.string(),
  workspace: z.string().min(1).max(400),
  prompt: z.string().min(1).max(20_000),
});

router.post('/run', requireToken('ui'), (req, res) => {
  const body = RunBody.parse(req.body);
  const h = HARNESSES.find((x) => x.id === body.harness);
  if (!h) throw new HttpError(400, 'Không có harness này');
  if (h.via === 'acp') throw new HttpError(400, `${h.name} chat qua /api/kilo`);
  const st = status(h);
  if (!st.installed) throw new HttpError(400, `${h.name} chưa được cài trong image agent-dev`);
  if (!st.keyReady) throw new HttpError(400, `Chưa có khóa ${h.key} (host ${h.hosts.join(', ')}) trong .bark/secrets.json`);
  const ws = path.resolve(body.workspace);
  if (!path.isAbsolute(body.workspace) || !existsSync(ws) || !statSync(ws).isDirectory()) {
    throw new HttpError(400, `Không thấy thư mục ${body.workspace}`);
  }
  if (current) throw new HttpError(409, 'Đang có một phiên chạy, chờ xong hoặc bấm Dừng');

  res.setHeader('content-type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('cache-control', 'no-cache');
  const send = (o: unknown) => res.write(JSON.stringify(o) + '\n');

  const child = spawn(
    process.execPath,
    ['--import', 'tsx', path.join(STARTER, 'cli', 'src', 'main.ts'), 'run', '--profile', 'dev', '--workspace', ws, '--', ...h.command(body.prompt)],
    {
      cwd: STARTER,
      env: h.hosts.length ? { ...process.env, BARK_MODEL_GATEWAY: '1', BARK_MODEL_HOSTS: h.hosts.join(',') } : process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  );
  current = child;
  const timer = setTimeout(() => {
    stopContainer(runId);
    child.kill();
  }, MAX_MS);

  let runId: string | undefined;
  const onLine = (stream: 'out' | 'err') => {
    let buf = '';
    return (chunk: Buffer) => {
      buf += chunk.toString('utf8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const line of lines) {
        const id = /phiên (r[a-z0-9]+)/.exec(line)?.[1];
        if (id && !runId) {
          runId = id;
          currentRun = id;
          send({ type: 'meta', runId });
        }
        const url = /(\/review\/r[a-z0-9]+)#t=/.exec(line)?.[1];
        // Không gửi mã xác thực xuống luồng: trang đã có mã của nó.
        send({ type: 'log', stream, line: line.replace(/#t=[a-f0-9]+/g, '') });
        if (url) send({ type: 'meta', runId, reviewPath: url });
      }
    };
  };
  child.stdout.on('data', onLine('out'));
  child.stderr.on('data', onLine('err'));
  child.on('close', (code) => {
    clearTimeout(timer);
    current = null;
    currentRun = undefined;
    send({ type: 'end', code: code ?? 1, runId });
    res.end();
  });
  res.on('close', () => {
    // Người dùng đóng trang: để phiên tự chạy nốt (bản sao vẫn tách biệt), không giết giữa chừng.
  });
});

router.post('/stop', requireToken('ui'), (_req, res) => {
  if (!current) throw new HttpError(409, 'Không có phiên nào đang chạy');
  stopContainer(currentRun);
  current.kill();
  res.json({ ok: true });
});
