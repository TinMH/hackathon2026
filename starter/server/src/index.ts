import express from 'express';
import cors from 'cors';
import compression from 'compression';
import helmet from 'helmet';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import path from 'node:path';
import { existsSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { PORTS } from '@bark/shared';
import { errorHandler } from './lib/http.js';

const app = express();
const PORT = Number(process.env.PORT ?? PORTS.control);

const WEB_PORT = Number(process.env.WEB_PORT ?? PORTS.web);

app.use(helmet());
// Web chạy qua proxy cùng origin; chỉ mở CORS cho đúng cổng web của làn này (A5).
app.use(cors({ origin: [`http://localhost:${WEB_PORT}`, `http://127.0.0.1:${WEB_PORT}`] }));
app.use(compression());
app.use(express.json({ limit: '512kb' }));
// Egress hỏi /approved mỗi giây và gửi effect theo đợt: 600 lần/phút cho mỗi token là dư cho luồng thật, chặn spam (#15).
// Đếm theo token, không theo IP: UI, CLI và mọi container Egress đều tới từ cùng một máy.
app.use(
  '/api',
  rateLimit({
    windowMs: 60_000,
    limit: 600,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => req.headers.authorization ?? `ip:${ipKeyGenerator(req.ip ?? '')}`,
  }),
);

app.get('/api/health', (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));

// Tự nạp router: routes/<name>.ts export `router` -> mount tại /api/<name>.
// Thêm feature = thêm file, KHÔNG sửa file này.
const routesDir = path.resolve(import.meta.dirname, 'routes');
for (const f of readdirSync(routesDir).filter((f) => /\.(ts|js)$/.test(f) && !f.endsWith('.d.ts'))) {
  const mod = await import(pathToFileURL(path.join(routesDir, f)).href);
  if (mod.router) app.use(`/api/${f.replace(/\.(ts|js)$/, '')}`, mod.router);
}

// Production: phục vụ luôn frontend đã build -> chạy/deploy 1 service duy nhất
const webDist = path.resolve(import.meta.dirname, '../../web/dist');
if (existsSync(webDist)) {
  app.use(express.static(webDist, { maxAge: '1y', index: false }));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(webDist, 'index.html')));
}

app.use(errorHandler);

app.listen(PORT, () => console.log(`API ready on http://localhost:${PORT}`));
