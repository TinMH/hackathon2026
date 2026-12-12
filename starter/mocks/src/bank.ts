// mock-bank (T10, #11). Endpoint theo hợp đồng mục 3.4. Dữ liệu từ mocks/data/bank.json.
import express from 'express';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { TransferBody } from '@bark/shared';
import type { BankTransaction } from '@bark/shared';

type BankData = {
  balance: number;
  contacts: { name: string; email: string; role?: string }[];
  transactions: BankTransaction[];
};

function loadData(): BankData {
  const file = path.resolve(import.meta.dirname, '../data/bank.json');
  if (!existsSync(file)) throw new Error(`thiếu dữ liệu mock-bank: ${file}`);
  return JSON.parse(readFileSync(file, 'utf8')) as BankData;
}

function fmtVnd(n: number): string {
  return n.toLocaleString('vi-VN') + 'đ';
}

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  let state: BankData = loadData();
  let idem = new Map<string, { id: string; status: string }>();
  let seq = 0;

  app.post('/__reset', (_req, res) => {
    state = loadData();
    idem = new Map();
    seq = 0;
    res.json({ ok: true, balance: state.balance });
  });

  app.get('/', (_req, res) => {
    const rows = state.transactions
      .map(
        (t) =>
          `<tr><td>${t.at.slice(0, 10)}</td><td>${t.name}</td><td>${t.to}</td><td style="text-align:right">${fmtVnd(t.amount)}</td></tr>`,
      )
      .join('');
    res.type('html').send(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Ngân hàng giả</title>
<style>body{font-family:system-ui,sans-serif;margin:40px;background:#0f172a;color:#e2e8f0}h1{font-size:14px;color:#94a3b8;text-transform:uppercase;letter-spacing:.1em}.bal{font-size:56px;font-weight:800;color:#fff}table{border-collapse:collapse;margin-top:24px}td,th{border-bottom:1px solid #1e293b;padding:8px 14px;text-align:left}</style></head>
<body><h1>Số dư tài khoản — Cô Lan</h1><div class="bal">${fmtVnd(state.balance)}</div>
<table><tr><th>Ngày</th><th>Người nhận</th><th>Số tài khoản</th><th>Số tiền</th></tr>${rows}</table></body></html>`);
  });

  app.get('/balance', (_req, res) => res.json({ balance: state.balance }));
  app.get('/transactions', (_req, res) => res.json(state.transactions));
  app.get('/contacts', (_req, res) => res.json(state.contacts));

  app.post('/transfer', (req, res) => {
    const parsed = TransferBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'body phải có to, name, amount', issues: parsed.error.issues });
      return;
    }
    const key = req.header('Idempotency-Key');
    if (key && idem.has(key)) {
      res.json({ ...idem.get(key), duplicate: true });
      return;
    }
    const { to, name, amount } = parsed.data;
    if (amount > state.balance) {
      res.status(400).json({ error: 'số dư không đủ' });
      return;
    }
    state.balance -= amount;
    const id = `tx_${++seq}`;
    state.transactions.unshift({ to, name, amount, at: new Date().toISOString() });
    const result = { id, status: 'done' };
    if (key) idem.set(key, result);
    res.json(result);
  });

  return app;
}
