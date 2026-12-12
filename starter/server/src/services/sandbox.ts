import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { SandboxControl } from '@bark/shared';
import { HttpError } from '../lib/http.js';

const execFileAsync = promisify(execFile);
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const SAFE_ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const DOCKER_TIMEOUT_MS = 15_000;

function assertSafeId(value: string, field: string): string {
  if (!SAFE_ID_RE.test(value)) {
    throw new HttpError(400, `${field} không hợp lệ: chỉ cho phép chữ thường, số và dấu gạch ngang (1-40 ký tự).`);
  }
  return value;
}

function errorMessage(err: unknown): string {
  if (err && typeof err === 'object') {
    const stderr = 'stderr' in err && typeof err.stderr === 'string' ? err.stderr : '';
    const msg = err instanceof Error ? err.message : String(err);
    return `${msg}\n${stderr}`.trim();
  }
  return String(err);
}

function isNotFoundError(err: unknown): boolean {
  return /no such (container|volume)/i.test(errorMessage(err));
}

function isDockerUnavailableError(err: unknown): boolean {
  const code = err && typeof err === 'object' && 'code' in err ? err.code : undefined;
  if (code === 'ENOENT') return true;
  return /error during connect|cannot connect to the docker daemon|is the docker daemon running|pipe\/docker_engine/i.test(
    errorMessage(err),
  );
}

export type DockerRunner = (args: string[]) => Promise<void>;

async function defaultDockerRunner(args: string[]): Promise<void> {
  try {
    await execFileAsync('docker', args, { timeout: DOCKER_TIMEOUT_MS });
  } catch (err) {
    if (isDockerUnavailableError(err)) {
      throw new HttpError(503, 'Không kết nối được Docker. Hãy mở Docker Desktop rồi thử lại.');
    }
    throw err;
  }
}

/** Create a SandboxControl backed by Docker CLI (`pause`, `unpause`, `rm`, `volume rm`). */
export function createDockerSandboxControl(
  prefix?: string,
  runDocker: DockerRunner = defaultDockerRunner,
  retry: { ms: number; max: number } = { ms: 500, max: 10 },
): SandboxControl {
  const resolvePrefix = () => assertSafeId(prefix ?? (process.env.BARK_PREFIX || 'bark'), 'BARK_PREFIX');
  const containerName = (runId: string) => `${resolvePrefix()}-${assertSafeId(runId, 'runId')}-agent`;
  // Tên giống cli/src/docker.ts: Egress của phiên là `<prefix>-egress-<runId>`.
  const egressName = (runId: string) => `${resolvePrefix()}-egress-${assertSafeId(runId, 'runId')}`;
  const volumeNames = (runId: string) => {
    const safePrefix = resolvePrefix();
    const id = assertSafeId(runId, 'runId');
    // -sock xóa sau cùng, khi cả agent lẫn Egress đã bị gỡ nên không còn ai dùng.
    return [`${safePrefix}-${id}-work`, `${safePrefix}-${id}-guard`, `${safePrefix}-${id}-sock`];
  };

  return {
    async pause(runId: string): Promise<void> {
      const container = containerName(runId);
      try {
        await runDocker(['pause', container]);
      } catch (err) {
        if (/already paused/i.test(errorMessage(err))) return;
        if (isNotFoundError(err)) {
          throw new HttpError(409, `Không tìm thấy container ${container} để tạm dừng`);
        }
        throw err;
      }
    },

    async resume(runId: string): Promise<void> {
      const container = containerName(runId);
      try {
        await runDocker(['unpause', container]);
      } catch (err) {
        if (/is not paused/i.test(errorMessage(err)) || isNotFoundError(err)) return;
        throw err;
      }
    },

    async rollback(runId: string): Promise<void> {
      // Bỏ agent trước rồi tới Egress (#79), giống `bark rollback` (#68).
      for (const container of [containerName(runId), egressName(runId)]) {
        try {
          await runDocker(['rm', '-f', container]);
        } catch (err) {
          // Container chạy bằng --rm: Docker có thể đang tự gỡ nó.
          if (!isNotFoundError(err) && !/already in progress/i.test(errorMessage(err))) throw err;
        }
      }

      // `docker rm -f` có thể trả về trước khi Docker gỡ xong container --rm, nên volume
      // còn "in use" vài trăm ms. Thử lại, và vẫn xóa nốt các volume còn lại.
      const stuck: string[] = [];
      for (const vol of volumeNames(runId)) {
        for (let attempt = 1; ; attempt++) {
          try {
            await runDocker(['volume', 'rm', '-f', vol]);
            break;
          } catch (err) {
            if (isNotFoundError(err)) break;
            if (!/in use/i.test(errorMessage(err))) throw err;
            if (attempt >= retry.max) {
              stuck.push(vol);
              break;
            }
            await sleep(retry.ms);
          }
        }
      }
      if (stuck.length) {
        throw new HttpError(409, 'Docker chưa gỡ xong bản sao của phiên. Chị đợi vài giây rồi bấm Quay lại lần nữa.');
      }
    },
  };
}

export const sandboxControl: SandboxControl = createDockerSandboxControl();
