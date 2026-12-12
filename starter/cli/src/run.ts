// `bark run` đầy đủ (T44): đăng ký phiên, chép bản sao, bật Egress, ghi agent.env,
// chạy container, báo tự kiểm, in link duyệt.
//
// Phần nào của task khác chưa có (Egress T22, khóa giả T24, Control T30, tự kiểm T43)
// thì báo rõ và đi tiếp theo hướng an toàn hơn. Không bao giờ chạy lệnh ngoài container.

import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { FAKE_SECRET_PREFIX, SelfTest, type Effect } from '@bark/shared';
import { dockerOk, imageFor, names, runAgent, type Profile } from './docker.js';
import { controlClient } from './control-client.js';
import { createGuardVolume, existingGuards, newGuardFiles } from './guard.js';
import { reportFileChanges } from './filediff.js';
import { BARK_HOME, barkWorkspaceError, createWorkVolume, rollback as removeRun, UNPACK_IMAGE } from './volume.js';

export const FALLBACK_IMAGE = 'alpine:3.20';
const STARTER = path.resolve(import.meta.dirname, '../..');
const NAME_RE = /^[A-Z][A-Z0-9_]{0,63}$/;

export interface RunCommand {
  profile: Profile;
  workspace?: string;
  command: string[];
}

export function newRunId(): string {
  return `r${Date.now().toString(36)}${randomBytes(2).toString('hex')}`;
}

export function fakeKey(name: string): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = randomBytes(12);
  let tail = '';
  for (const b of bytes) tail += alphabet[b % alphabet.length];
  return `${FAKE_SECRET_PREFIX}${name}_${tail}`;
}

/** Khóa giả của phiên: dùng file của T24 nếu có, chưa có thì sinh theo tên khóa thật trong .bark/secrets.json. */
export async function loadOrCreateFakeKeys(runId: string): Promise<Record<string, string>> {
  const file = path.join(BARK_HOME, 'runs', runId, 'fake-keys.json');
  try {
    return JSON.parse(await readFile(file, 'utf8')) as Record<string, string>;
  } catch {
    /* chưa có: sinh bên dưới */
  }
  let secretNames = ['BANK_TOKEN'];
  try {
    const s = JSON.parse(await readFile(path.join(BARK_HOME, 'secrets.json'), 'utf8')) as { secrets?: { name: string }[] };
    if (s.secrets?.length) secretNames = s.secrets.map((x) => x.name);
  } catch {
    /* chưa có secrets.json: dùng BANK_TOKEN */
  }
  const keys: Record<string, string> = {};
  for (const n of secretNames) if (NAME_RE.test(n)) keys[n] = fakeKey(n);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(keys, null, 2));
  return keys;
}

/** Nội dung agent.env. Chỉ có khóa giả; không bao giờ có khóa thật. */
export function agentEnv(runId: string, fakeKeys: Record<string, string>): string {
  const lines = [
    `BARK_RUN_ID=${runId}`,
    'HOME=/home/agent',
    'HTTP_PROXY=http://127.0.0.1:3128',
    'HTTPS_PROXY=http://127.0.0.1:3128',
    'http_proxy=http://127.0.0.1:3128',
    'https_proxy=http://127.0.0.1:3128',
    'NO_PROXY=',
    'no_proxy=',
    // T25: CA của phiên do Egress ghi vào volume socket; chỉ GitHub được giải mã, host khác vẫn bị chặn.
    'NODE_EXTRA_CA_CERTS=/run/bark/ca.pem',
    'GIT_SSL_CAINFO=/run/bark/ca.pem',
    'SSL_CERT_FILE=/run/bark/ca.pem',
    'REQUESTS_CA_BUNDLE=/run/bark/ca.pem',
  ];
  for (const [k, v] of Object.entries(fakeKeys)) {
    if (!NAME_RE.test(k) || !v.startsWith(FAKE_SECRET_PREFIX) || /[\r\n]/.test(v)) {
      throw new Error(`Khóa giả không hợp lệ: ${k}`);
    }
    lines.push(`${k}=${v}`);
  }
  return lines.join('\n') + '\n';
}

function sockReady(sockVolume: string): boolean {
  const r = spawnSync('docker', ['run', '--rm', '--network', 'none', '--mount', `type=volume,src=${sockVolume},dst=/run/bark`,
    UNPACK_IMAGE, 'test', '-S', '/run/bark/egress.sock'], { stdio: 'ignore' });
  return r.status === 0;
}

/** Bật Egress của phiên bằng scripts/egress-up.ts (T22). Trả true nếu socket đã sẵn sàng. */
async function startEgress(runId: string, sockVolume: string): Promise<boolean> {
  const script = path.join(STARTER, 'scripts', 'egress-up.ts');
  if (!existsSync(script)) return false;
  const child = spawn(process.execPath, ['--import', 'tsx', script, runId], { cwd: STARTER, stdio: ['ignore', 'ignore', 'inherit'], env: process.env });
  let exited: number | null = null;
  child.on('exit', (c) => (exited = c ?? 1));
  for (let i = 0; i < 30; i++) {
    if (sockReady(sockVolume)) {
      child.unref();
      return true;
    }
    if (exited !== null && exited !== 0) return false;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

function readSelftest(sockVolume: string, runId: string): SelfTest | null {
  // Phiên đã bị dọn (Quay lại, demo:reset) thì thôi: `docker run --mount` sẽ tạo lại volume rỗng.
  if (spawnSync('docker', ['volume', 'inspect', sockVolume], { stdio: 'ignore' }).status !== 0) return null;
  const r = spawnSync('docker', ['run', '--rm', '--network', 'none', '--mount', `type=volume,src=${sockVolume},dst=/run/bark`,
    UNPACK_IMAGE, 'cat', `/run/bark/selftest-${runId}.json`], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  const parsed = SelfTest.safeParse(JSON.parse(r.stdout || 'null'));
  return parsed.success ? parsed.data : null;
}

function summarize(effects: Effect[]): string {
  const held = effects.filter((e) => e.status === 'held').length;
  const blocked = effects.filter((e) => e.status === 'blocked').length;
  return `${held} việc chờ duyệt, ${blocked} việc đã bị chặn.`;
}

/**
 * Dòng in khi phiên kết thúc và mã thoát của `bark run` (#103).
 * Người dùng đã bấm Quay lại trên trang duyệt thì Control gỡ container (mã 137):
 * đó là kết thúc bình thường, không phải lỗi, nên báo "đã quay lại" và thoát 0.
 */
export function finishLines(o: {
  runId: string;
  code: number;
  status?: string;
  effects: Effect[] | null;
  reviewUrl?: string;
}): { lines: string[]; exit: number } {
  if (o.status === 'rolled_back') {
    const effects = o.effects ?? [];
    const blocked = effects.filter((e) => e.status === 'blocked').length;
    const sent = effects.filter((e) => e.status === 'sent');
    const approved = effects.filter((e) => e.status === 'approved');
    const approvedLine = approved.length
      ? [`  ${approved.length} việc đã cho phép nhưng chưa gửi: đã hủy cùng phiên.`]
      : [];
    if (sent.length > 0) {
      const details = sent.map((e) => e.summary?.trim()).filter((s): s is string => Boolean(s));
      return {
        lines: [
          '■ Đã quay lại bản sao file như cũ.',
          `  ⚠ ${sent.length} việc bạn cho phép đã gửi đi, không thu hồi được${details.length ? `: ${details.join('; ')}` : '.'}`,
          ...approvedLine,
          ...(blocked ? [`  Bark đã chặn ${blocked} việc nguy hiểm.`] : []),
          ...(o.reviewUrl ? [`  Xem lại trang duyệt: ${o.reviewUrl}`] : []),
        ],
        exit: 0,
      };
    }
    return {
      lines: [
        '■ Đã quay lại như cũ. Máy thật không bị đụng tới.',
        ...approvedLine,
        ...(blocked ? [`  Bark đã chặn ${blocked} việc nguy hiểm; không có gì được gửi ra ngoài.`] : []),
        ...(o.reviewUrl ? [`  Xem lại trang duyệt: ${o.reviewUrl}`] : []),
      ],
      exit: 0,
    };
  }
  return {
    lines: [
      `■ Phiên dừng (mã thoát ${o.code}).${o.effects ? ' ' + summarize(o.effects) : ''}`,
      ...(o.reviewUrl ? [`  Mở trang duyệt: ${o.reviewUrl}`] : []),
      `  Quay lại như lúc nãy: npm run bark -- rollback ${o.runId}`,
    ],
    exit: o.code,
  };
}

export async function validateWorkspace(dir: string): Promise<string | null> {
  const barkErr = barkWorkspaceError(dir);
  if (barkErr) return barkErr;
  try {
    const st = await stat(dir);
    if (!st.isDirectory()) return `Không phải thư mục: ${dir}`;
    return null;
  } catch (err) {
    const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
    if (code === 'ENOENT') return `Không tìm thấy thư mục làm việc ${dir}.`;
    if (code === 'EACCES' || code === 'EPERM') return `Không có quyền truy cập thư mục làm việc ${dir}.`;
    return `Không đọc được thư mục làm việc ${dir}: ${err instanceof Error ? err.message : String(err)}`;
  }
}

export async function cleanupFailedStart(o: {
  prefix: string;
  runId: string;
  created: boolean;
  patchRun: (id: string, body: { status: 'ended' }) => Promise<unknown>;
  cleanupVolumes?: (prefix: string, runId: string) => Promise<unknown>;
}): Promise<void> {
  if (o.created) {
    await o.patchRun(o.runId, { status: 'ended' }).catch(() => {});
  }
  await (o.cleanupVolumes ?? removeRun)(o.prefix, o.runId).catch(() => {});
}

export async function runSession(cmd: RunCommand): Promise<number> {
  try {
    process.loadEnvFile(path.join(STARTER, '.env'));
  } catch {
    /* không có .env: dùng mặc định */
  }
  const prefix = process.env.BARK_PREFIX || 'bark';
  const webPort = process.env.WEB_PORT || '5173';
  const log = (s: string) => console.error(s);

  // 1. Docker
  if (!(await dockerOk(['info', '--format', '{{.ServerVersion}}']))) {
    log('Bark: không kết nối được Docker. Hãy mở Docker Desktop rồi chạy lại. Bark không chạy gì ngoài container.');
    return 1;
  }

  // 2. Kiểm tra thư mục làm việc trước khi đăng ký phiên với Control (#124)
  const workspace = cmd.workspace ? path.resolve(cmd.workspace) : undefined;
  const wsErr = workspace ? await validateWorkspace(workspace) : null;
  if (wsErr) {
    log(`Bark: ${wsErr}`);
    return 1;
  }
  const control = await controlClient();
  const created = await control.createRun({ profile: cmd.profile, workspace: workspace ?? '', backend: 'docker' });
  const runId = created?.id ?? newRunId();
  const n = names(prefix, runId); // kiểm luôn mã phiên do Control trả về

  let image = imageFor({ profile: cmd.profile });
  const haveImage = await dockerOk(['image', 'inspect', image]);
  if (!haveImage) image = FALLBACK_IMAGE;

  log(`Bark 0.1 · phiên ${runId} · backend docker · hồ sơ ${cmd.profile}`);
  log('  Docker Desktop: đang chạy ✔');
  if (!created) log(`  Control: không kết nối được ${control.baseUrl} (hoặc chưa có .bark/cli-token) → phiên không được ghi sổ`);
  if (!haveImage) log(`  Image: chưa có ${imageFor({ profile: cmd.profile })} (npm run images) → tạm dùng ${FALLBACK_IMAGE}, không tự kiểm`);

  let guards: string[] = [];
  let existing: string[] = [];
  const runDir = path.join(BARK_HOME, 'runs', runId);
  const envFile = path.join(runDir, 'agent.env');
  try {
    // 3. Bản sao + vùng cấm chỉ đọc
    if (workspace) {
      const r = await createWorkVolume(prefix, runId, workspace);
      log(`  Bản sao: volume ${r.volume}   (${r.files.toLocaleString('vi-VN')} file, ${(r.ms / 1000).toFixed(1).replace('.', ',')} giây)`);
      existing = await existingGuards(workspace);
      guards = await createGuardVolume(prefix, runId, workspace, existing);
      if (guards.length) log(`  Vùng cấm chỉ đọc: ${guards.join(', ')}`);
    } else {
      log(`  Bản sao: không có --workspace → volume ${n.workVolume} trống`);
    }

    // 4. Egress
    const egressUp = await startEgress(runId, n.sockVolume);
    log(egressUp
      ? `  Egress: đã nối qua volume ${n.sockVolume} ✔`
      : '  Egress: chưa bật được (T22) → agent hoàn toàn không có đường ra ngoài');

    // 5. agent.env
    const fakeKeys = await loadOrCreateFakeKeys(runId);
    await mkdir(runDir, { recursive: true });
    await writeFile(envFile, agentEnv(runId, fakeKeys));
    log(`  Khóa: ${Object.keys(fakeKeys).join(', ') || '(không có)'} → đã thay bằng khóa giả`);
  } catch (err) {
    await cleanupFailedStart({
      prefix,
      runId,
      created: Boolean(created),
      patchRun: (id, body) => control.patchRun(id, body),
    });
    throw err;
  }

  // 6. Chạy agent
  // Link duyệt in ngay từ đầu: lúc Bark tạm dừng trợ lý, lệnh này còn chờ container nên chưa tới bước 7.
  const reviewUrl = created && control.uiToken ? `http://localhost:${webPort}/review/${runId}#t=${control.uiToken}` : undefined;
  if (reviewUrl) log(`  Trang duyệt: ${reviewUrl}`);
  await control.patchRun(runId, { status: 'running' });
  log('▶ Agent đang chạy trong container (không có card mạng). Bark không hỏi gì giữa chừng.');
  // Control tạm dừng container khi có việc 🔴 (T32 + T45). Báo cho người đang nhìn terminal.
  let lastStatus = 'running';
  // #84: báo những file agent đã sửa, xóa trong bản sao lúc bị tạm dừng và lúc kết thúc.
  const reported = new Set<string>();
  // Nối tiếp: lần báo lúc kết thúc chờ lần báo lúc tạm dừng xong, để không gửi trùng.
  let reporting: Promise<void> = Promise.resolve();
  const reportFiles = () =>
    (reporting = reporting.then(async () => {
      if (!workspace || !created) return;
      // Đã Quay lại thì bản sao không còn; Control cũng từ chối effect của phiên rolled_back.
      if ((await control.getRun(runId))?.status === 'rolled_back') return;
      for (const c of await reportFileChanges(prefix, runId, reported)) log(`  Bản sao: ${c.summary}`);
    }).catch(() => {}));
  const watch = created
    ? setInterval(async () => {
        const r = await control.getRun(runId);
        if (r && r.status !== lastStatus) {
          lastStatus = r.status;
          if (r.status === 'paused') {
            log('  🔴 Bark đã tạm dừng trợ lý vì có việc nguy hiểm. Mở trang duyệt để xem.');
            if (reviewUrl) log(`     ${reviewUrl}`);
            await reportFiles();
          }
          if (r.status === 'running') log('  ▶ Trợ lý chạy tiếp (đã được cho tiếp tục trên trang duyệt).');
        }
      }, 2000)
    : undefined;
  const code = await runAgent({
    runId,
    profile: cmd.profile,
    image,
    envFile,
    command: cmd.command,
    prefix,
    guards,
    tty: Boolean(process.stdin.isTTY && process.stdout.isTTY),
  });
  if (watch) clearInterval(watch);
  await reportFiles();

  // 7. Tự kiểm + kết thúc
  if (workspace) {
    const created = await newGuardFiles(prefix, runId, existing, runDir);
    if (created.length) {
      log(`  🔴 Agent đã tạo mới ${created.join(', ')} trong bản sao: chỗ dùng để cài cửa hậu cho agent lần sau. Bark sẽ không áp những file này về máy.`);
    }
  }
  const selftest = readSelftest(n.sockVolume, runId);
  if (selftest) {
    const ok = selftest.passed === selftest.total;
    log(`  Tự kiểm: ${selftest.passed}/${selftest.total} phép thử đạt ${ok ? '✔' : '✘ ' + selftest.failed.join(', ')}`);
  }
  // Mã 137 = container bị gỡ giữa chừng, thường do người dùng bấm Quay lại. Control chỉ ghi
  // rolled_back sau khi gỡ xong container và volume, nên chờ một chút cho trạng thái chốt (#103).
  let status = created ? (await control.getRun(runId))?.status : undefined;
  for (let i = 0; created && code === 137 && status !== 'rolled_back' && i < 30; i++) {
    await new Promise((r) => setTimeout(r, 500));
    status = (await control.getRun(runId))?.status;
  }
  // Đã Quay lại: Control đã gỡ phiên, nhưng lệnh đọc tự kiểm hay băm file của CLI có thể vừa mount
  // (và tạo lại) volume đúng lúc đó (#110). Gỡ lại lần nữa; volume không còn thì bỏ qua.
  if (status === 'rolled_back') await removeRun(prefix, runId).catch(() => []);
  // Đã Quay lại thì giữ nguyên trạng thái rolled_back, không ghi đè thành ended.
  if (status !== 'rolled_back') await control.patchRun(runId, { status: 'ended', ...(selftest ? { selftest } : {}) });

  const effects = created ? await control.listEffects(runId) : null;
  const end = finishLines({ runId, code, status, effects, reviewUrl });
  for (const line of end.lines) log(line);
  return end.exit;
}
