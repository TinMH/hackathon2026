// CLI `bark`.
//   bark run --profile office|dev --workspace <thư mục> -- <lệnh…>
//
// Bản này (T40) chạy container với volume trống. Chép bản sao (T42), Egress và
// Control (T44) sẽ được nối vào sau. Không bao giờ chạy lệnh ngoài container.

import { randomBytes } from 'node:crypto';
import { BarkArgError, dockerOk, imageFor, runAgent, type Profile } from './docker.ts';

const FALLBACK_IMAGE = 'alpine:3.20';

const USAGE = `Cách dùng:
  bark run --profile office|dev [--workspace <thư mục>] -- <lệnh…>

Ví dụ:
  bark run --profile office -- ip -o link`;

export interface RunCommand {
  profile: Profile;
  workspace?: string;
  command: string[];
}

export function parseRun(argv: string[]): RunCommand {
  const dash = argv.indexOf('--');
  const opts = dash === -1 ? argv : argv.slice(0, dash);
  const command = dash === -1 ? [] : argv.slice(dash + 1);
  let profile: Profile = 'office';
  let workspace: string | undefined;
  for (let i = 0; i < opts.length; i++) {
    const a = opts[i];
    if (a === '--profile') {
      const v = opts[++i];
      if (v !== 'office' && v !== 'dev') throw new BarkArgError(`--profile chỉ nhận office hoặc dev, không phải "${v ?? ''}"`);
      profile = v;
    } else if (a === '--workspace') {
      workspace = opts[++i];
      if (!workspace) throw new BarkArgError('--workspace cần một thư mục');
    } else {
      // Không nhận cờ nào khác, để không ai truyền thêm cờ cho docker được.
      throw new BarkArgError(`Không hiểu tham số "${a}". Lệnh chạy trong container phải đặt sau "--".`);
    }
  }
  if (command.length === 0) throw new BarkArgError('Thiếu lệnh chạy trong container (đặt sau "--").');
  return { profile, workspace, command };
}

export function newRunId(): string {
  return `r${Date.now().toString(36)}${randomBytes(2).toString('hex')}`;
}

async function cmdRun(argv: string[]): Promise<number> {
  const cmd = parseRun(argv);
  const prefix = process.env.BARK_PREFIX || 'bark';

  if (!(await dockerOk(['info', '--format', '{{.ServerVersion}}']))) {
    console.error('Bark: không kết nối được Docker. Hãy mở Docker Desktop rồi chạy lại. Bark không chạy gì ngoài container.');
    return 1;
  }

  let image = imageFor({ profile: cmd.profile });
  if (!(await dockerOk(['image', 'inspect', image]))) {
    console.error(`Bark: chưa có image ${image} (dựng bằng npm run images). Tạm dùng ${FALLBACK_IMAGE}.`);
    image = FALLBACK_IMAGE;
  }
  if (cmd.workspace) {
    console.error('Bark: --workspace chưa được chép vào bản sao ở bản này (T42); container dùng volume trống.');
  }

  const runId = newRunId();
  console.error(`Bark: phiên ${runId} · hồ sơ ${cmd.profile} · image ${image} · không có mạng`);
  return runAgent({
    runId,
    profile: cmd.profile,
    image,
    command: cmd.command,
    prefix,
    tty: Boolean(process.stdin.isTTY && process.stdout.isTTY),
  });
}

export async function main(argv: string[]): Promise<number> {
  const [sub, ...rest] = argv;
  try {
    if (sub === 'run') return await cmdRun(rest);
    console.error(USAGE);
    return sub === undefined || sub === '--help' || sub === '-h' ? 0 : 1;
  } catch (err) {
    if (err instanceof BarkArgError) {
      console.error(`Bark: ${err.message}\n\n${USAGE}`);
      return 2;
    }
    throw err;
  }
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
