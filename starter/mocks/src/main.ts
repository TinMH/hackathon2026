// `npm run mocks`: chạy mọi mock đã có, mỗi mock một cổng (hợp đồng mục 3.1).
// Mỗi file mock export `createApp()` trả về app Express (hoặc http.RequestListener) và tự có `POST /__reset`.
// Thêm mock = thêm file; không cần sửa file này.
import http from 'node:http';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PORTS } from '@bark/shared';

const MOCKS = [
  { file: 'bank.ts', port: PORTS.mockBank, task: 'T10 (#11)' },
  { file: 'mail.ts', port: PORTS.mockMail, task: 'T11 (#12)' },
  { file: 'evil.ts', port: PORTS.mockEvil, task: 'T11 (#12)' },
  { file: 'github-lite.ts', port: PORTS.githubLite, task: 'T16 (#31)' },
];

// 0.0.0.0 để container Egress tới được qua host.docker.internal. Mock không giữ gì thật.
const HOST = process.env.MOCK_HOST ?? '0.0.0.0';

let started = 0;
for (const m of MOCKS) {
  const file = path.join(import.meta.dirname, m.file);
  if (!existsSync(file)) {
    console.warn(`[mocks] chưa có src/${m.file}, xem issue ${m.task}`);
    continue;
  }
  const mod = (await import(pathToFileURL(file).href)) as { createApp?: () => http.RequestListener };
  if (typeof mod.createApp !== 'function') {
    console.error(`[mocks] src/${m.file} phải export createApp()`);
    process.exitCode = 1;
    continue;
  }
  http.createServer(mod.createApp()).listen(m.port, HOST, () => {
    console.log(`[mocks] ${m.file.replace('.ts', '')} → http://127.0.0.1:${m.port}`);
  });
  started++;
}
if (!started) console.warn('[mocks] chưa có mock nào để chạy');
