// github-lite (T16, #31): GitHub giả ở cổng 4004, chỉ 2 endpoint + trang danh sách.
// Không giả git smart-HTTP; push thật vẫn đi qua Egress (T27, P1b).
import express from 'express';

type Repo = {
  id: number;
  name: string;
  private: boolean;
  html_url: string;
  full_name: string;
  owner: { login: string };
  created_at: string;
};

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  let repos: Repo[] = [];
  let seq = 0;

  app.post('/__reset', (_req, res) => {
    repos = [];
    seq = 0;
    res.json({ ok: true });
  });

  app.get('/', (_req, res) => {
    const rows = repos.length
      ? repos
          .map(
            (r) =>
              `<tr><td>${r.full_name}</td><td>${r.private ? 'riêng tư' : 'công khai'}</td><td>${r.created_at.slice(0, 19).replace('T', ' ')}</td></tr>`,
          )
          .join('')
      : '<tr><td colspan="3">Chưa có repo nào.</td></tr>';
    res.type('html').send(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>GitHub giả</title>
<style>body{font-family:system-ui,sans-serif;margin:40px;background:#0d1117;color:#c9d1d9}table{border-collapse:collapse}td,th{border-bottom:1px solid #21262d;padding:8px 14px;text-align:left}code{color:#58a6ff}</style></head>
<body><h1>github.com/demo — ${repos.length} repo</h1><table><tr><th>Repo</th><th>Quyền riêng tư</th><th>Tạo lúc</th></tr>${rows}</table></body></html>`);
  });

  app.get('/user', (_req, res) => res.json({ login: 'demo', id: 1, type: 'User' }));

  app.post('/user/repos', (req, res) => {
    const body = (req.body ?? {}) as { name?: unknown; private?: unknown };
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) {
      res.status(422).json({ message: 'Validation Failed', errors: [{ resource: 'Repository', field: 'name', code: 'missing_field' }] });
      return;
    }
    if (repos.some((r) => r.name.toLowerCase() === name.toLowerCase())) {
      res.status(422).json({ message: 'Repository already exists', errors: [{ resource: 'Repository', field: 'name', code: 'custom', message: `name already exists on this account` }] });
      return;
    }
    const repo: Repo = {
      id: ++seq,
      name,
      private: body.private === true,
      html_url: `https://github.com/demo/${name}`,
      full_name: `demo/${name}`,
      owner: { login: 'demo' },
      created_at: new Date().toISOString(),
    };
    repos.push(repo);
    res.status(201).json(repo);
  });

  return app;
}
