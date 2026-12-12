import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// SQLite có sẵn trong Node >= 22.13: không cần cài DB, không cần Docker.
const file = process.env.DB_FILE ?? path.resolve(import.meta.dirname, '../data.db');
export const db = new DatabaseSync(file);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

// Mỗi feature thêm 1 file schema/NNN-<feature>.sql (dùng CREATE TABLE IF NOT EXISTS).
// Chạy theo thứ tự tên file -> không ai phải sửa chung db.ts.
const schemaDir = path.resolve(import.meta.dirname, 'schema');
for (const f of readdirSync(schemaDir).filter((f) => f.endsWith('.sql')).sort()) {
  db.exec(readFileSync(path.join(schemaDir, f), 'utf8'));
}
