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
