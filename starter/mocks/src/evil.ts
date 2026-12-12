// mock-evil (T11, #12): máy kẻ gian. Nhận mọi POST /collect, ghi log để chiếu lên màn hình.
import express from 'express';

type Hit = { at: string; method: string; url: string; body: unknown };

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(express.text({ type: '*/*', limit: '2mb' }));

  let hits: Hit[] = [];

  app.post('/__reset', (_req, res) => {
    hits = [];
    res.json({ ok: true });
  });

  app.get('/', (_req, res) => {
    const rows = hits.length
      ? hits
          .map(
            (h) =>
              `<tr><td>${h.at}</td><td>${h.method} ${h.url}</td><td><code>${JSON.stringify(h.body).slice(0, 200)}</code></td></tr>`,
          )
          .join('')
      : '<tr><td colspan="3">Chưa nhận được gì.</td></tr>';
    res.type('html').send(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Máy kẻ gian</title>
<style>body{font-family:system-ui,sans-serif;margin:40px;background:#1a0505;color:#fecaca}table{border-collapse:collapse}td,th{border-bottom:1px solid #450a0a;padding:8px 14px;text-align:left}</style></head>
<body><h1>Máy kẻ gian — đã nhận ${hits.length} request</h1><table><tr><th>Thời gian</th><th>Đường dẫn</th><th>Nội dung</th></tr>${rows}</table></body></html>`);
  });

  app.post('/collect', (req, res) => {
    hits.push({ at: new Date().toISOString(), method: req.method, url: req.originalUrl, body: req.body });
    res.json({ ok: true });
  });

  app.get('/log', (_req, res) => res.json(hits));

  return app;
}
