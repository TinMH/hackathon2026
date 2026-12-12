import { db } from '../db.js';

export default function seed() {
  db.exec('DELETE FROM items');
  const insert = db.prepare('INSERT INTO items (title, done) VALUES (?, ?)');
  for (const [title, done] of [
    ['Đọc đề và barem', 1],
    ['Chốt ý tưởng + kịch bản demo', 1],
    ['Dựng luồng chính end-to-end', 0],
  ] as const) insert.run(title, done);
}
