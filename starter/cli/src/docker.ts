// Lệnh `docker run` cố định cho container agent của Bark.
//
// Mọi cờ an toàn nằm cứng trong buildRunArgs. Không có tham số nào cho cờ tự do:
// người gọi chỉ chọn phiên, hồ sơ, image, file biến môi trường và lệnh chạy bên trong.
// Ý nghĩa từng cờ: docs/bark-kien-truc.md mục 2.2.

import { spawn } from 'node:child_process';

export type Profile = 'office' | 'dev';

export const PROFILE_IMAGES: Record<Profile, string> = {
  office: 'bark/agent-office:1',
  dev: 'bark/agent-dev:1',
};

export interface RunOpts {
  runId: string;
  profile: Profile;
  /** Mặc định lấy theo hồ sơ. */
  image?: string;
  /** Đường dẫn file agent.env trên máy. */
  envFile?: string;
  /** Lệnh chạy bên trong container, đặt sau tên image nên không thể là cờ của docker. */
  command: string[];
  /** Tiền tố tên container và volume, ví dụ `bark` hoặc `a1`. */
  prefix: string;
  /** Gắn terminal (-t) khi người dùng đang ở terminal thật. Không ảnh hưởng an ninh. */
  tty?: boolean;
  /** Vùng cấm (T47): đường dẫn trong /work được mount chỉ đọc từ volume `-guard`. Chỉ nhận đường dẫn trong GUARD_PATHS. */
  guards?: string[];
}

/** Những chỗ agent có thể dùng để cài cửa hậu cho người dùng hoặc cho agent lần sau. Danh sách cố định. */
export const GUARD_PATHS = ['.git/hooks', '.git/config', 'CLAUDE.md', 'AGENTS.md', '.claude', '.mcp.json'] as const;

const NAME_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const IMAGE_RE = /^[a-z0-9][a-z0-9._\/-]*(?::[A-Za-z0-9._-]{1,128})?$/;

export class BarkArgError extends Error {}

function checkName(kind: string, value: string): void {
  if (!NAME_RE.test(value)) {
    throw new BarkArgError(`${kind} không hợp lệ: "${value}" (chỉ chữ thường, số, dấu gạch ngang, tối đa 40 ký tự)`);
  }
}

export function names(prefix: string, runId: string) {
  checkName('Tiền tố', prefix);
  checkName('Mã phiên', runId);
  const base = `${prefix}-${runId}`;
  return {
    container: `${base}-agent`,
    workVolume: `${base}-work`,
    sockVolume: `${base}-sock`,
    guardVolume: `${base}-guard`,
    /** Container Egress của phiên (T22): `<prefix>-egress-<runId>`. */
    egressContainer: `${prefix}-egress-${runId}`,
  };
}

export function imageFor(opts: Pick<RunOpts, 'profile' | 'image'>): string {
  const image = opts.image ?? PROFILE_IMAGES[opts.profile];
  if (!image) throw new BarkArgError(`Hồ sơ không hợp lệ: "${opts.profile}"`);
  if (!IMAGE_RE.test(image)) throw new BarkArgError(`Tên image không hợp lệ: "${image}"`);
  return image;
}

/** Trả mảng tham số cho `docker`. Phần trước tên image luôn giống hệt nhau giữa các phiên. */
export function buildRunArgs(opts: RunOpts): string[] {
  const n = names(opts.prefix, opts.runId);
  const image = imageFor(opts);
  if (opts.envFile !== undefined && (opts.envFile === '' || opts.envFile.startsWith('-'))) {
    throw new BarkArgError(`Đường dẫn file biến môi trường không hợp lệ: "${opts.envFile}"`);
  }

  const args = [
    'run', '--rm', '-i',
    ...(opts.tty ? ['-t'] : []),
    '--name', n.container,
    // Không có card mạng: lối ra duy nhất là socket của Egress trong /run/bark.
    '--network', 'none',
    '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges',
    '--user', '1000:1000',
    '--read-only',
    '--tmpfs', '/tmp:rw,size=512m',
    '--tmpfs', '/home/agent:rw,size=256m',
    '--pids-limit', '256',
    '--memory', '4g',
    '--cpus', '2',
    '--mount', `type=volume,src=${n.workVolume},dst=/work`,
    '--mount', `type=volume,src=${n.sockVolume},dst=/run/bark`,
  ];
  const guards = opts.guards ?? [];
  for (const g of guards) {
    if (!(GUARD_PATHS as readonly string[]).includes(g)) throw new BarkArgError(`Vùng cấm không hợp lệ: "${g}"`);
  }
  // Ghim chính /work/.git thành một điểm mount (vẫn ghi được, cùng dữ liệu trong volume -work).
  // Điểm mount không đổi tên được, nên agent không lách được vùng cấm bằng `mv .git .g2`.
  if (guards.some((g) => g.startsWith('.git/'))) {
    args.push('--mount', `type=volume,src=${n.workVolume},dst=/work/.git,volume-subpath=.git`);
  }
  for (const g of guards) {
    args.push('--mount', `type=volume,src=${n.guardVolume},dst=/work/${g},volume-subpath=${g},readonly`);
  }
  if (opts.envFile !== undefined) args.push('--env-file', opts.envFile);
  args.push(image, ...opts.command);
  return args;
}

/** Chạy container agent, nối thẳng stdin/stdout/stderr. Trả mã thoát. Gọi docker không qua shell. */
export function runAgent(opts: RunOpts): Promise<number> {
  const args = buildRunArgs(opts);
  return new Promise((resolve, reject) => {
    const child = spawn('docker', args, { stdio: 'inherit', shell: false });
    child.on('error', reject);
    child.on('exit', (code, signal) => resolve(code ?? (signal ? 128 : 1)));
  });
}

/** Chạy một lệnh docker ngắn, không hiện output. Trả true nếu thành công. */
export function dockerOk(args: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn('docker', args, { stdio: 'ignore', shell: false });
    child.on('error', () => resolve(false));
    child.on('exit', (code) => resolve(code === 0));
  });
}
