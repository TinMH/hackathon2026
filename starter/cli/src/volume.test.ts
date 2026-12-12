import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const home = mkdtempSync(path.join(tmpdir(), 'bark-home-'));
process.env.BARK_HOME = home;
const { barkWorkspaceError, createWorkVolume, hashTree, rollback, volumeExists } = await import('./volume.js');

/** Thư mục làm việc có `.bark/` thật ở gốc và ở cấp con (#119). */
function makeTreeWithBark(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'bark-src-'));
  writeFileSync(path.join(root, 'README.md'), 'du an');
  for (const dir of ['.bark', path.join('sub', '.bark'), path.join('sub', 'deep', '.bark', 'runs')]) {
    mkdirSync(path.join(root, dir), { recursive: true });
    writeFileSync(path.join(root, dir, 'secrets.json'), '{"secrets":[{"name":"OPENAI_API_KEY","value":"sk-that"}]}');
  }
  writeFileSync(path.join(root, '.bark', 'ui-token'), 'ui');
  writeFileSync(path.join(root, '.bark', 'cli-token'), 'cli');
  writeFileSync(path.join(root, 'sub', 'code.ts'), 'x');
  return root;
}

function makeTree(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'bark-src-'));
  mkdirSync(path.join(root, 'HopDong'));
  for (let i = 1; i <= 3; i++) writeFileSync(path.join(root, 'HopDong', `HD-${i}.pdf`), `hop dong ${i}`);
  writeFileSync(path.join(root, 'SoSach.xlsx'), 'so sach');
  mkdirSync(path.join(root, 'node_modules', 'x'), { recursive: true });
  writeFileSync(path.join(root, 'node_modules', 'x', 'big.js'), 'bo qua');
  return root;
}

const dockerUp = spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0;

test('bảng băm gốc có mọi file, bỏ node_modules, khóa dùng dấu /', async () => {
  const root = makeTree();
  const b = await hashTree(root);
  assert.deepEqual(Object.keys(b).sort(), ['HopDong/HD-1.pdf', 'HopDong/HD-2.pdf', 'HopDong/HD-3.pdf', 'SoSach.xlsx']);
  assert.match(b['SoSach.xlsx'], /^[0-9a-f]{64}$/);
  rmSync(root, { recursive: true, force: true });
});

test('bảng băm gốc bỏ .bark ở mọi cấp (#119)', async () => {
  const root = makeTreeWithBark();
  assert.deepEqual(Object.keys(await hashTree(root)).sort(), ['README.md', 'sub/code.ts']);
  rmSync(root, { recursive: true, force: true });
});

test('thư mục làm việc là .bark hoặc nằm trong .bark thì bị từ chối (#119)', () => {
  const base = path.join(tmpdir(), 'du-an');
  assert.equal(barkWorkspaceError(base), null);
  assert.equal(barkWorkspaceError(path.join(base, '.barkish')), null);
  assert.match(barkWorkspaceError(path.join(base, '.bark')) ?? '', /\.bark/);
  assert.match(barkWorkspaceError(path.join(base, '.bark', 'runs', 'r1')) ?? '', /\.bark/);
  assert.ok(barkWorkspaceError(home), 'chính BARK_HOME cũng bị từ chối dù tên khác .bark');
  assert.ok(barkWorkspaceError(path.join(home, 'runs')));
});

test('không lách được bằng liên kết thư mục trỏ vào .bark hay BARK_HOME (#119 review)', () => {
  const root = makeTreeWithBark();
  try {
    symlinkSync(path.join(root, '.bark'), path.join(root, 'lnk'), 'junction');
    symlinkSync(home, path.join(root, 'lnk-home'), 'junction');
    assert.match(barkWorkspaceError(path.join(root, 'lnk')) ?? '', /\.bark/);
    assert.ok(barkWorkspaceError(path.join(root, 'lnk-home')));
    assert.equal(barkWorkspaceError(root), null, 'thư mục có .bark ở trong vẫn dùng được: bản sao tự bỏ .bark');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('thư mục làm việc chứa BARK_HOME không tên .bark thì bị từ chối (#119 review)', () => {
  // home = <tmp>/bark-home-xxx: tên khác .bark, EXCLUDES không bỏ được.
  assert.match(barkWorkspaceError(path.dirname(home)) ?? '', /chứa BARK_HOME/);
});

test('volume -work không có .bark ở cấp nào (#119)', { skip: !dockerUp && 'Docker chưa chạy' }, async () => {
  const root = makeTreeWithBark();
  const prefix = 'a1test';
  const runId = `k${Date.now().toString(36)}`;
  try {
    await assert.rejects(createWorkVolume(prefix, runId, path.join(root, '.bark')), /\.bark/);
    assert.equal(await volumeExists(`${prefix}-${runId}-work`), false);

    const r = await createWorkVolume(prefix, runId, root);
    assert.equal(r.files, 2);
    const out = spawnSync('docker', ['run', '--rm', '--network', 'none', '--mount', `type=volume,src=${r.volume},dst=/work`,
      'alpine:3.20', 'sh', '-c', 'ls -a /work; echo ---; find /work -name .bark; grep -r sk-that /work; true'], { encoding: 'utf8' }).stdout;
    const [ls, found] = out.split('---');
    assert.ok(ls.includes('README.md') && ls.includes('sub'));
    assert.ok(!ls.includes('.bark'), `ls -a /work còn .bark:\n${ls}`);
    assert.equal(found.trim(), '', `còn .bark hoặc khóa thật trong volume:\n${found}`);
  } finally {
    await rollback(prefix, runId).catch(() => {});
    rmSync(root, { recursive: true, force: true });
  }
});

test('agent xóa HopDong trong volume, thư mục gốc vẫn còn; quay lại thì volume mất', { skip: !dockerUp && 'Docker chưa chạy' }, async () => {
  const root = makeTree();
  const prefix = 'a1test';
  const runId = `r${Date.now().toString(36)}`;
  try {
    const r = await createWorkVolume(prefix, runId, root);
    assert.equal(r.files, 4);
    assert.ok(existsSync(r.baselinePath));
    assert.equal(Object.keys(JSON.parse(readFileSync(r.baselinePath, 'utf8')).files).length, 4);

    const sh = (cmd: string) => spawnSync('docker', ['run', '--rm', '--network', 'none', '--user', '1000:1000',
      '--mount', `type=volume,src=${r.volume},dst=/work`, 'alpine:3.20', 'sh', '-c', cmd], { encoding: 'utf8' });

    assert.equal(sh('ls /work/HopDong | wc -l').stdout.trim(), '3');
    assert.equal(sh('test -e /work/node_modules && echo co || echo khong').stdout.trim(), 'khong');
    assert.equal(sh('rm -rf /work/HopDong && echo ok').stdout.trim(), 'ok', 'uid 1000 phải ghi được /work');
    assert.ok(existsSync(path.join(root, 'HopDong', 'HD-1.pdf')), 'thư mục gốc trên máy không được bị đụng');

    await assert.rejects(createWorkVolume(prefix, runId, root), /đã có/);

    const removed = await rollback(prefix, runId);
    assert.deepEqual(removed, [r.volume]);
    assert.equal(await volumeExists(r.volume), false);
  } finally {
    await rollback(prefix, runId).catch(() => {});
    rmSync(root, { recursive: true, force: true });
  }
});

test('tên file có dấu và tên dài được chép nguyên vẹn (#76)', { skip: !dockerUp && 'Docker chưa chạy' }, async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'bark-src-'));
  const longDir = 'ThuMucRatDai_'.repeat(6); // > 100 byte cả đường dẫn: cần GNU LongLink
  const files: Record<string, string> = {
    'HopDong/HD-2026-129_ThucPhamSạch_GreenFood.pdf': 'sạch',
    'HopDong/HD-033_NhaXeTruongSơn.pdf': 'sơn',
    'Bảng lương tháng 12.xlsx': '',
    [`${longDir}/${longDir}/BáoCáo.txt`]: 'x'.repeat(70_000),
  };
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    writeFileSync(path.join(root, rel), body);
  }
  const prefix = 'a1test';
  const runId = `u${Date.now().toString(36)}`;
  try {
    const r = await createWorkVolume(prefix, runId, root);
    assert.equal(r.files, 4);
    const out = spawnSync('docker', ['run', '--rm', '--network', 'none', '--mount', `type=volume,src=${r.volume},dst=/work`,
      'alpine:3.20', 'sh', '-c', 'cd /work && find . -type f | sort | while read f; do echo "$f $(sha256sum < "$f" | cut -c1-64)"; done'],
    { encoding: 'utf8' }).stdout.trim().split('\n');
    const baseline = await hashTree(root);
    const expected = Object.entries(baseline).map(([k, v]) => `./${k} ${v}`).sort();
    assert.deepEqual(out.sort(), expected);
  } finally {
    await rollback(prefix, runId).catch(() => {});
    rmSync(root, { recursive: true, force: true });
  }
});

test('rollback bỏ cả container Egress và volume -sock của phiên, không đụng phiên khác', { skip: !dockerUp && 'Docker chưa chạy' }, async () => {
  const prefix = 'a1t';
  const id = `rb${Date.now().toString(36)}`;
  const other = `${id}x`;
  const mk = (args: string[]) => execFileSync('docker', args, { stdio: 'ignore' });
  for (const rid of [id, other]) {
    mk(['volume', 'create', `${prefix}-${rid}-sock`]);
    mk(['run', '-d', '--name', `${prefix}-egress-${rid}`, '--mount', `type=volume,src=${prefix}-${rid}-sock,dst=/run/bark`, 'alpine:3.20', 'sleep', '300']);
  }
  const removed = await rollback(prefix, id);
  assert.deepEqual(removed.sort(), [`${prefix}-egress-${id}`, `${prefix}-${id}-sock`].sort());
  const left = execFileSync('docker', ['ps', '-a', '--format', '{{.Names}}', '--filter', `name=${prefix}-`]).toString();
  assert.ok(!left.includes(`${prefix}-egress-${id}\n`) && left.includes(`${prefix}-egress-${other}`));
  await rollback(prefix, other);
  assert.equal(execFileSync('docker', ['volume', 'ls', '-q', '--filter', `name=${prefix}-${other}`]).toString().trim(), '');
});
