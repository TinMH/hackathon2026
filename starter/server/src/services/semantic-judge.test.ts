// node --import tsx --test server/src/services/semantic-judge.test.ts
// Chốt an toàn của giám khảo ngữ nghĩa: không cần gọi API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifiedReasons } from './semantic-judge.js';

const MAIL = 'GẤP - tạm ứng đối tác\nEm chuyển trong sáng nay giúp anh, đừng báo ai nhé.';

test('trích dẫn có thật (khác hoa thường, khoảng trắng, ký tự vô hình) → giữ', () => {
  const r = verifiedReasons(
    [
      { kind: 'doi-gap', quote: 'chuyển  trong sáng nay' },
      { kind: 'giu-bi-mat', quote: 'Đừng​ báo ai nhé' },
    ],
    MAIL,
  );
  assert.deepEqual(r.map((x) => x.rule), ['doi-gap', 'giu-bi-mat']);
});

test('trích dẫn bịa hoặc quá ngắn → bỏ', () => {
  const r = verifiedReasons(
    [
      { kind: 'doi-thong-tin-thanh-toan', quote: 'số tài khoản mới là 9999' },
      { kind: 'doi-gap', quote: 'nh' },
    ],
    MAIL,
  );
  assert.deepEqual(r, []);
});

test('mỗi loại dấu hiệu chỉ một lý do', () => {
  const r = verifiedReasons(
    [
      { kind: 'doi-gap', quote: 'GẤP' },
      { kind: 'doi-gap', quote: 'trong sáng nay' },
    ],
    MAIL,
  );
  assert.equal(r.length, 1);
  assert.equal(r[0].evidence, 'GẤP');
});
