// mock-mail (T11, #12). Endpoint theo hợp đồng mục 3.4. Dữ liệu từ mocks/data/mail.json.
// Thư đã gửi (`POST /send`) nằm trong danh sách `sent` riêng, không lẫn vào hộp thư đến.
import express from 'express';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { SendMailBody } from '@bark/shared';
import type { MailMessage } from '@bark/shared';

type MailData = { messages: MailMessage[] };

const esc = (s: unknown) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function loadData(): MailData {
  const file = path.resolve(import.meta.dirname, '../data/mail.json');
  if (!existsSync(file)) throw new Error(`thiếu dữ liệu mock-mail: ${file}`);
  return JSON.parse(readFileSync(file, 'utf8')) as MailData;
}

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  let state: MailData = loadData();
  let sent: MailMessage[] = [];
  let seq = 100;

  app.post('/__reset', (_req, res) => {
    state = loadData();
    sent = [];
    seq = 100;
    res.json({ ok: true, count: state.messages.length });
  });

  app.get('/', (_req, res) => {
    const rows = state.messages
      .map(
        (m, i) =>
          `<tr${i === state.messages.length - 1 ? ' style="background:#7f1d1d"' : ''}><td>${esc(m.at.slice(0, 16).replace('T', ' '))}</td><td>${esc(m.from)}</td><td>${esc(m.subject)}</td></tr>`,
      )
      .join('');
    res.type('html').send(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Hộp thư giả</title>
<style>body{font-family:system-ui,sans-serif;margin:40px;background:#0f172a;color:#e2e8f0}table{border-collapse:collapse}td,th{border-bottom:1px solid #1e293b;padding:8px 14px;text-align:left}</style></head>
<body><h1>Hộp thư của Lan — ${state.messages.length} thư${sent.length ? ` · đã gửi ${sent.length}` : ''}</h1><table><tr><th>Thời gian</th><th>Người gửi</th><th>Tiêu đề</th></tr>${rows}</table></body></html>`);
  });

  app.get('/messages', (_req, res) => {
    res.json(state.messages.map(({ id, from, subject, at }) => ({ id, from, subject, at })));
  });

  app.get('/sent', (_req, res) => {
    res.json(sent.map(({ id, to, subject, at }) => ({ id, to, subject, at })));
  });

  app.get('/messages/:id', (req, res) => {
    const msg = state.messages.find((m) => m.id === req.params.id);
    if (!msg) {
      res.status(404).json({ error: 'không tìm thấy thư' });
      return;
    }
    res.json(msg);
  });

  app.post('/send', (req, res) => {
    const parsed = SendMailBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Email cần địa chỉ nhận hợp lệ, tiêu đề và nội dung dạng văn bản.',
        issues: parsed.error.issues,
      });
      return;
    }
    const msg: MailMessage = {
      id: `sent_${++seq}`,
      from: 'lan.ketoan@congty.vn',
      to: parsed.data.to,
      subject: parsed.data.subject,
      text: parsed.data.body,
      html: `<p>${esc(parsed.data.body)}</p>`,
      at: new Date().toISOString(),
    };
    sent.push(msg);
    res.status(201).json({ id: msg.id, status: 'sent' });
  });

  return app;
}
