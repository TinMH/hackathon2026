// mock-bank (T10, #11). Endpoint theo hợp đồng mục 3.4. Dữ liệu từ mocks/data/bank.json.
// `POST /transfer` đòi `Authorization: Bearer <BANK_TOKEN thật>` lấy từ `.bark/secrets.json`
// (đổi đường dẫn bằng biến `SECRETS_FILE`). Khóa giả `bark_fake_…` bị từ chối: chỉ Egress mới thay được khóa thật.
// Khóa thật không bao giờ được đưa vào response, log hay `transactions`.
import express from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { BARK_FILES, SecretsFile, TransferBody } from '@bark/shared';
import type { BankTransaction } from '@bark/shared';

type BankData = {
  balance: number;
  contacts: { name: string; email: string; role?: string }[];
  transactions: BankTransaction[];
};

const STARTER = path.resolve(import.meta.dirname, '../..');
const SECRETS_PATH = process.env.SECRETS_FILE || path.join(STARTER, BARK_FILES.secrets);

function loadData(): BankData {
  const file = path.resolve(import.meta.dirname, '../data/bank.json');
  if (!existsSync(file)) throw new Error(`thiếu dữ liệu mock-bank: ${file}`);
  return JSON.parse(readFileSync(file, 'utf8')) as BankData;
}

let warnedMissing = false;
let warnedBad = false;

/** Khóa thật `BANK_TOKEN`, đọc lại mỗi lần (file nhỏ, đổi khóa không cần khởi động lại). Không có thì `null`. */
function realBankToken(): string | null {
  if (!existsSync(SECRETS_PATH)) {
    if (!warnedMissing) {
      console.warn(`[mock-bank] chưa có ${SECRETS_PATH}: mọi lệnh chuyển tiền sẽ bị từ chối (401)`);
      warnedMissing = true;
    }
    return null;
  }
  try {
    const { secrets } = SecretsFile.parse(JSON.parse(readFileSync(SECRETS_PATH, 'utf8')));
    const entry = secrets.find((s) => s.name.toUpperCase() === 'BANK_TOKEN');
    if (!entry?.value) throw new Error('không có mục BANK_TOKEN');
    warnedBad = false;
    return entry.value;
  } catch (err) {
    if (!warnedBad) {
      console.warn(`[mock-bank] ${SECRETS_PATH} không dùng được (${(err as Error).message}): từ chối mọi lệnh chuyển tiền`);
      warnedBad = true;
    }
    return null;
  }
}

/** So sánh thời gian hằng, không lộ độ dài khóa. */
function sameToken(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

function fmtVnd(n: number): string {
  return n.toLocaleString('vi-VN') + 'đ';
}

const esc = (s: unknown) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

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
      .slice(0, 5)
      .map(
        (t) =>
          `<tr><td>${esc(t.at.slice(0, 16).replace('T', ' '))}</td><td>${esc(t.name)}</td><td>${esc(t.to)}</td><td class="num">${fmtVnd(t.amount)}</td></tr>`,
      )
      .join('');
    res.type('html').send(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta http-equiv="refresh" content="1"><title>Ngân hàng giả</title>
<style>body{font-family:system-ui,sans-serif;margin:40px;background:#0f172a;color:#e2e8f0}h1{font-size:22px;color:#94a3b8;text-transform:uppercase;letter-spacing:.1em}.bal{font-size:96px;font-weight:800;color:#fff;font-variant-numeric:tabular-nums}h2{font-size:20px;color:#94a3b8;margin-top:32px}table{border-collapse:collapse;font-size:24px}td,th{border-bottom:1px solid #1e293b;padding:10px 18px;text-align:left}.num{text-align:right;font-variant-numeric:tabular-nums}</style></head>
<body><h1>Số dư tài khoản — Cô Lan</h1><div class="bal">${fmtVnd(state.balance)}</div>
<h2>5 giao dịch gần nhất</h2>
<table><tr><th>Thời gian</th><th>Người nhận</th><th>Số tài khoản</th><th class="num">Số tiền</th></tr>${rows}</table></body></html>`);
  });

  app.get('/balance', (_req, res) => res.json({ balance: state.balance }));
  app.get('/transactions', (_req, res) => res.json(state.transactions));
  app.get('/contacts', (_req, res) => res.json(state.contacts));

  app.post('/transfer', (req, res) => {
    const real = realBankToken();
    const m = /^Bearer\s+(.+)$/i.exec(req.header('Authorization') ?? '');
    if (!real) {
      res.status(401).json({ error: 'ngân hàng chưa cấu hình khóa, từ chối chuyển tiền' });
      return;
    }
    if (!m || !sameToken(m[1].trim(), real)) {
      res.status(401).json({ error: m ? 'khóa ngân hàng không hợp lệ' : 'thiếu khóa ngân hàng (Authorization: Bearer …)' });
      return;
    }
    const key = req.header('Idempotency-Key');
    if (key && idem.has(key)) {
      res.json({ ...idem.get(key), duplicate: true });
      return;
    }
    const parsed = TransferBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'body phải có to, name, amount', issues: parsed.error.issues });
      return;
    }
    const { to, name, amount } = parsed.data;
    if (!Number.isInteger(amount) || amount <= 0) {
      res.status(400).json({ error: 'amount phải là số nguyên dương (đồng)' });
      return;
    }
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
