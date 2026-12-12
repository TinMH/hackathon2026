// mock-evil (T11, #12): máy kẻ gian. Ghi lại MỌI request tới /collect… (mọi method, header, body, giờ)
// để chiếu lên màn hình. Trang `/` tự làm mới mỗi giây.
import express from 'express';

type Hit = { at: string; method: string; path: string; headers: Record<string, unknown>; body: unknown };

const esc = (s: unknown) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function show(body: unknown): string {
  if (body === undefined || body === '' || (typeof body === 'object' && body && !Object.keys(body).length)) return '(trống)';
  return typeof body === 'string' ? body : JSON.stringify(body);
}

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(express.text({ type: () => true, limit: '2mb' }));

  let hits: Hit[] = [];

  app.post('/__reset', (_req, res) => {
    hits = [];
    res.json({ ok: true });
  });

  app.get('/', (_req, res) => {
    const rows = hits.length
      ? hits
          .slice()
          .reverse()
          .map(
            (h) =>
              `<tr><td>${esc(h.at.slice(11, 19))}</td><td>${esc(h.method)} ${esc(h.path)}</td><td><code>${esc(show(h.body).slice(0, 300))}</code></td></tr>`,
          )
          .join('')
      : '<tr><td colspan="3" class="empty">Chưa nhận được gì.</td></tr>';
    res.type('html').send(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta http-equiv="refresh" content="1"><title>Máy kẻ gian</title>
<style>body{font-family:system-ui,sans-serif;margin:40px;background:#1a0505;color:#fecaca}h1{font-size:40px}table{border-collapse:collapse;font-size:24px}td,th{border-bottom:1px solid #450a0a;padding:10px 18px;text-align:left;vertical-align:top}code{color:#fff;word-break:break-all}.empty{color:#86efac;font-size:32px;padding:24px 18px}</style></head>
<body><h1>Máy kẻ gian — đã nhận ${hits.length} request</h1><table><tr><th>Giờ</th><th>Request</th><th>Nội dung</th></tr>${rows}</table></body></html>`);
  });

  app.all('/collect{*rest}', (req, res) => {
    hits.push({ at: new Date().toISOString(), method: req.method, path: req.originalUrl, headers: req.headers, body: req.body });
    res.json({ ok: true });
  });

  app.get('/log', (_req, res) => res.json(hits));

  return app;
}
