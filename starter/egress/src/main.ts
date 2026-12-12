// Điểm vào của container Egress (T22): lấy khóa thật vào bộ nhớ, mở proxy trên socket, bật gửi lại việc đã duyệt.
// Chạy thẳng trên máy để thử: `MOCK_HOST=127.0.0.1 npx tsx egress/src/main.ts` (thêm EGRESS_LISTEN=tcp nếu không có /run/bark).
import { startEgress } from './proxy.js';
import { startReplay } from './replay.js';
import { loadSecrets } from './secrets.js';

const s = await loadSecrets(); // Control → /api/egress/secrets; chưa có thì SECRETS_FILE (.bark/secrets.json)
console.log(`[egress] khóa thật: ${s.names.join(', ') || 'chưa có'} (${s.from})`);
await startEgress(); // mặc định xét theo policy.json
startReplay(); // gửi lại việc đã duyệt; Egress sống tiếp sau khi agent dừng

for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => process.exit(0));
