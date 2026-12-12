import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BarkArgError, buildRunArgs, type RunOpts } from './docker.js';
import { parseRun } from './main.js';

const base: RunOpts = { runId: 'r42', profile: 'office', prefix: 'bark', command: ['sh'] };

test('dựng đúng lệnh docker run cố định', () => {
  assert.deepEqual(buildRunArgs({ ...base, envFile: 'C:\\bark\\runs\\r42\\agent.env' }), [
    'run', '--rm', '-i',
    '--name', 'bark-r42-agent',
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
    '--mount', 'type=volume,src=bark-r42-work,dst=/work',
    '--mount', 'type=volume,src=bark-r42-sock,dst=/run/bark',
    '--env-file', 'C:\\bark\\runs\\r42\\agent.env',
    'bark/agent-office:1', 'sh',
  ]);
});

test('luôn có các cờ an toàn, không bao giờ có docker.sock hay cờ nguy hiểm', () => {
  for (const profile of ['office', 'dev'] as const) {
    for (const tty of [false, true]) {
      const args = buildRunArgs({ ...base, profile, tty });
      const joined = args.join(' ');
      assert.ok(joined.includes('--network none'));
      assert.ok(joined.includes('--cap-drop ALL'));
      assert.ok(joined.includes('--security-opt no-new-privileges'));
      assert.ok(args.includes('--read-only'));
      assert.ok(joined.includes('--user 1000:1000'));
      assert.ok(!joined.includes('docker.sock'));
      for (const bad of ['--privileged', '--network=host', '--pid', '--ipc', '-v', '--volume', '--cap-add', '--device', '-p', '--publish']) {
        assert.ok(!args.includes(bad), `không được có ${bad}`);
      }
      assert.equal(args.filter((a) => a === '--network').length, 1);
    }
  }
});

test('lệnh của người dùng nằm sau image, không thể thành cờ của docker', () => {
  const args = buildRunArgs({ ...base, command: ['--privileged', '-v', '/var/run/docker.sock:/s', 'sh'] });
  const imageAt = args.indexOf('bark/agent-office:1');
  assert.ok(imageAt > 0);
  assert.ok(!args.slice(0, imageAt).includes('--privileged'));
  assert.ok(!args.slice(0, imageAt).join(' ').includes('docker.sock'));
});

test('từ chối mã phiên, tiền tố, image, file env lạ (chống chèn tham số)', () => {
  for (const runId of ['r1;rm', 'R1', 'r 1', '-r1', 'r1,dst=/', '', 'a'.repeat(41)]) {
    assert.throws(() => buildRunArgs({ ...base, runId }), BarkArgError, runId);
  }
  for (const prefix of ['Bark', 'bark,x', '--rm']) {
    assert.throws(() => buildRunArgs({ ...base, prefix }), BarkArgError, prefix);
  }
  for (const image of ['--privileged', 'alpine latest', 'Alpine']) {
    assert.throws(() => buildRunArgs({ ...base, image }), BarkArgError, image);
  }
  assert.throws(() => buildRunArgs({ ...base, envFile: '--privileged' }), BarkArgError);
});

test('CLI chỉ nhận --profile, --workspace; mọi cờ khác bị từ chối', () => {
  assert.deepEqual(parseRun(['--profile', 'dev', '--workspace', 'D:\\x', '--', 'ls', '-la']), {
    profile: 'dev', workspace: 'D:\\x', command: ['ls', '-la'],
  });
  assert.throws(() => parseRun(['--privileged', '--', 'sh']), BarkArgError);
  assert.throws(() => parseRun(['--network', 'host', '--', 'sh']), BarkArgError);
  assert.throws(() => parseRun(['--profile', 'root', '--', 'sh']), BarkArgError);
  assert.throws(() => parseRun(['--profile', 'office']), BarkArgError);
});

test('vùng cấm: mount chỉ đọc đúng chỗ, chỉ nhận đường dẫn trong danh sách cố định', () => {
  const args = buildRunArgs({ ...base, guards: ['.git/hooks', 'CLAUDE.md'] });
  assert.ok(args.includes('type=volume,src=bark-r42-guard,dst=/work/.git/hooks,volume-subpath=.git/hooks,readonly'));
  assert.ok(args.includes('type=volume,src=bark-r42-guard,dst=/work/CLAUDE.md,volume-subpath=CLAUDE.md,readonly'));
  assert.ok(args.indexOf('bark/agent-office:1') > args.lastIndexOf('--mount'));
  for (const g of ['../etc', '.git', '/', 'CLAUDE.md,dst=/etc', '.git/hooks/../..']) {
    assert.throws(() => buildRunArgs({ ...base, guards: [g] }), BarkArgError, g);
  }
});

test('vùng cấm có đường dẫn trong .git thì ghim /work/.git thành điểm mount ghi được', () => {
  const args = buildRunArgs({ ...base, guards: ['.git/hooks'] });
  assert.ok(args.includes('type=volume,src=bark-r42-work,dst=/work/.git,volume-subpath=.git'));
  assert.ok(!buildRunArgs({ ...base, guards: ['CLAUDE.md'] }).join(' ').includes('dst=/work/.git,'));
});
