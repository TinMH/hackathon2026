// CLI `bark`.
//   bark run --profile office|dev [--workspace <thư mục>] -- <lệnh…>
//   bark rollback <mã phiên>
//
// Không bao giờ chạy lệnh ngoài container.

import path from 'node:path';
import { BarkArgError, type Profile } from './docker.js';
import { runSession, type RunCommand } from './run.js';
import { rollback } from './volume.js';

const USAGE = `Cách dùng:
  bark run --profile office|dev [--workspace <thư mục>] -- <lệnh…>
  bark rollback <mã phiên>

Ví dụ:
  bark run --profile office --workspace scenarios/co-lan/ketoan -- node /opt/bark/co-lan-agent.js`;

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

export async function main(argv: string[]): Promise<number> {
  const [sub, ...rest] = argv;
  try {
    if (sub === 'run') return await runSession(parseRun(rest));
    if (sub === 'rollback' && rest.length === 1) {
      const removed = await rollback(process.env.BARK_PREFIX || 'bark', rest[0]);
      console.error(removed.length ? `Bark: đã quay lại, xóa ${removed.join(', ')}` : 'Bark: phiên này không còn bản sao nào.');
      return 0;
    }
    console.error(USAGE);
    return sub === undefined || sub === '--help' || sub === '-h' ? 0 : 1;
  } catch (err) {
    if (err instanceof BarkArgError) {
      console.error(`Bark: ${err.message}\n\n${USAGE}`);
      return 2;
    }
    console.error(`Bark: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
}

if (import.meta.main) {
  // Mọi lệnh con dùng cùng BARK_PREFIX với `bark run`: worktree mỗi làn có tiền tố riêng trong .env.
  try {
    process.loadEnvFile(path.resolve(import.meta.dirname, '../../.env'));
  } catch {
    /* không có .env: dùng mặc định */
  }
  process.exitCode = await main(process.argv.slice(2));
}
