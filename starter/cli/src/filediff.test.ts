import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeChanges } from './filediff.js';

const hd = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`HopDong/HD-${i + 1}.pdf`, `h${i}`]));
const base = { ...hd, 'BangLuong.xlsx': 'x1', 'KeToan/a.xlsx': 'a', 'KeToan/b.xlsx': 'b' };

test('xóa cả thư mục HopDong thì ghi gọn một dòng', () => {
  const after: Record<string, string> = { 'BangLuong.xlsx': 'x1', 'KeToan/a.xlsx': 'a', 'KeToan/b.xlsx': 'b' };
  assert.deepEqual(describeChanges(base, after).map((c) => c.summary), ['Xóa thư mục HopDong (12 file)']);
});

test('sửa, xóa một phần, tạo mới, đổi file lẻ', () => {
  const after: Record<string, string> = { ...hd, 'BangLuong.xlsx': 'SUA', 'KeToan/a.xlsx': 'a', 'ghichu.txt': 'n', 'KeToan/c.xlsx': 'c' };
  delete after['HopDong/HD-1.pdf'];
  assert.deepEqual(describeChanges(base, after).map((c) => c.summary), [
    'Sửa file BangLuong.xlsx',
    'Tạo file ghichu.txt',
    'Xóa 1 file trong HopDong',
    'Xóa 1 file trong KeToan',
    'Tạo 1 file mới trong KeToan',
  ]);
});

test('không đổi gì thì không có dòng nào; tên có dấu so theo NFC', () => {
  const nfd = { ['Hợp đồng/a.pdf'.normalize('NFD')]: 'h' };
  assert.deepEqual(describeChanges({ 'Hợp đồng/a.pdf': 'h' }, nfd), []);
});

test('lần sau chỉ báo phần chưa báo: 5 file lúc tạm dừng, 7 file lúc kết thúc', () => {
  const rest: Record<string, string> = { 'BangLuong.xlsx': 'x1', 'KeToan/a.xlsx': 'a', 'KeToan/b.xlsx': 'b' };
  const mid: Record<string, string> = { ...base };
  for (let i = 1; i <= 5; i++) delete mid[`HopDong/HD-${i}.pdf`];
  const first = describeChanges(base, mid);
  assert.deepEqual(first.map((c) => c.summary), ['Xóa 5 file trong HopDong']);
  const reported = new Set(first.flatMap((c) => c.paths));
  const second = describeChanges(base, rest, reported);
  assert.deepEqual(second.map((c) => c.summary), ['Xóa 7 file trong HopDong']);
  const all = new Set([...reported, ...second.flatMap((c) => c.paths)]);
  assert.deepEqual(describeChanges(base, rest, all), []);
});

test('tên file có "\\" hoặc xuống dòng bị bỏ qua ở cả hai phía, không bị coi là đã xóa', () => {
  assert.deepEqual(describeChanges({ 'a\\b.txt': 'h', 'x\ny.txt': 'k' }, {}), []);
});

test('file đã báo "Tạo" rồi bị xóa thì lần sau báo "Xóa"', () => {
  const after1: Record<string, string> = { ...base, 'KeToan/tam.txt': 't' };
  const first = describeChanges(base, after1);
  assert.deepEqual(first.map((c) => c.summary), ['Tạo 1 file mới trong KeToan']);
  const reported = new Set(first.flatMap((c) => c.paths));
  const second = describeChanges(base, base, reported);
  assert.deepEqual(second.map((c) => c.summary), ['Xóa 1 file trong KeToan']);
  for (const p of second.flatMap((c) => c.paths)) reported.add(p);
  assert.deepEqual(describeChanges(base, base, reported), []);
});

test('xóa cả thư mục gồm cả file agent tạo rồi xóa vẫn ghi "Xóa thư mục"', () => {
  const reported = new Set(['add:HopDong/moi.pdf']);
  const after: Record<string, string> = { 'BangLuong.xlsx': 'x1', 'KeToan/a.xlsx': 'a', 'KeToan/b.xlsx': 'b' };
  assert.deepEqual(describeChanges(base, after, reported).map((c) => c.summary), ['Xóa thư mục HopDong (13 file)']);
});
