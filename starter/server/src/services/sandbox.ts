import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { SandboxControl } from '@bark/shared';
import { HttpError } from '../lib/http.js';

const execFileAsync = promisify(execFile);
const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/;
const DOCKER_TIMEOUT_MS = 15_000;

function assertSafeId(value: string, field: string): string {
  if (!SAFE_ID_RE.test(value)) {
    throw new HttpError(400, `Invalid ${field}`);
  }
  return value;
}

function isNotFoundError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /no such (container|volume)/i.test(msg);
}

export type DockerRunner = (args: string[]) => Promise<void>;

async function defaultDockerRunner(args: string[]): Promise<void> {
  await execFileAsync('docker', args, { timeout: DOCKER_TIMEOUT_MS });
}

/** Create a SandboxControl backed by Docker CLI (`pause`, `unpause`, `rm`, `volume rm`). */
export function createDockerSandboxControl(
  prefix = process.env.BARK_PREFIX || 'bark',
  runDocker: DockerRunner = defaultDockerRunner,
): SandboxControl {
  const safePrefix = assertSafeId(prefix, 'BARK_PREFIX');

  const containerName = (runId: string) => `${safePrefix}-${assertSafeId(runId, 'runId')}-agent`;
  const volumeNames = (runId: string) => {
    const id = assertSafeId(runId, 'runId');
    return [`${safePrefix}-${id}-work`, `${safePrefix}-${id}-guard`, `${safePrefix}-${id}-sock`];
  };

  return {
    async pause(runId: string): Promise<void> {
      try {
        await runDocker(['pause', containerName(runId)]);
      } catch (err) {
        if (isNotFoundError(err)) return;
        throw err;
      }
    },

    async resume(runId: string): Promise<void> {
      try {
        await runDocker(['unpause', containerName(runId)]);
      } catch (err) {
        if (isNotFoundError(err)) return;
        throw err;
      }
    },

    async rollback(runId: string): Promise<void> {
      const container = containerName(runId);
      try {
        await runDocker(['rm', '-f', container]);
      } catch (err) {
        if (!isNotFoundError(err)) throw err;
      }

      for (const vol of volumeNames(runId)) {
        try {
          await runDocker(['volume', 'rm', '-f', vol]);
        } catch (err) {
          if (!isNotFoundError(err)) throw err;
        }
      }
    },
  };
}

export const sandboxControl: SandboxControl = createDockerSandboxControl();
