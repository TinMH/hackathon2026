import assert from 'node:assert/strict';
import test from 'node:test';
import { HttpError } from '../lib/http.js';
import { createDockerSandboxControl } from './sandbox.js';

test('rollback removes agent and Egress containers, then -work/-guard/-sock volumes', async () => {
  const calls: string[][] = [];
  const ctrl = createDockerSandboxControl('c1', async (args) => {
    calls.push(args);
  });

  await ctrl.rollback('r-demo');

  assert.deepEqual(calls, [
    ['rm', '-f', 'c1-r-demo-agent'],
    ['rm', '-f', 'c1-egress-r-demo'],
    ['volume', 'rm', '-f', 'c1-r-demo-work'],
    ['volume', 'rm', '-f', 'c1-r-demo-guard'],
    ['volume', 'rm', '-f', 'c1-r-demo-sock'],
  ]);
});

test('pause is idempotent when already paused and throws 409 when container is missing', async () => {
  const alreadyPausedCtrl = createDockerSandboxControl('c1', async () => {
    throw new Error('Error response from daemon: Container c1-r1-agent is already paused');
  });
  await alreadyPausedCtrl.pause('r1');

  const missingCtrl = createDockerSandboxControl('c1', async () => {
    throw new Error('Error response from daemon: No such container: c1-r1-agent');
  });
  await assert.rejects(
    () => missingCtrl.pause('r1'),
    (err: unknown) => err instanceof HttpError && err.status === 409,
  );
});

test('resume is idempotent when container is not paused or missing', async () => {
  const notPausedCtrl = createDockerSandboxControl('c1', async () => {
    throw new Error('Error response from daemon: Container c1-r1-agent is not paused');
  });
  await notPausedCtrl.resume('r1');

  const missingCtrl = createDockerSandboxControl('c1', async () => {
    throw new Error('Error response from daemon: No such container: c1-r1-agent');
  });
  await missingCtrl.resume('r1');
});

test('rejects invalid runId and invalid prefix lazily (matching cli/src/docker.ts)', async () => {
  const ctrl = createDockerSandboxControl('c1', async () => {});
  for (const bad of ['', '-bad', 'R1', 'r_1', 'a'.repeat(41)]) {
    await assert.rejects(
      () => ctrl.pause(bad),
      (err: unknown) => err instanceof HttpError && err.status === 400,
    );
  }

  // Lazy prefix validation: creating control does not throw at import time
  const badPrefixCtrl = createDockerSandboxControl('BAD_PREFIX', async () => {});
  await assert.rejects(
    () => badPrefixCtrl.pause('r1'),
    (err: unknown) => err instanceof HttpError && err.status === 400,
  );
});
