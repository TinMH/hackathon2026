// npm run seed: chạy mọi file seed/NNN-<feature>.ts theo thứ tự tên.
// Mỗi file export default function() ghi dữ liệu demo (nên xoá dữ liệu cũ của bảng mình trước để chạy lại được).
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = path.resolve(import.meta.dirname, 'seed');
for (const f of readdirSync(dir).filter((f) => f.endsWith('.ts')).sort()) {
  const mod = await import(pathToFileURL(path.join(dir, f)).href);
  await mod.default();
  console.log(`seeded ${f}`);
}
