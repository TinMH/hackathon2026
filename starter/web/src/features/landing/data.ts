// Dữ liệu tĩnh cho trang giới thiệu (bản vẽ tháo rời + mặt cắt).
// Chữ hiển thị nằm trong locales/<lang>/landing.json; ở đây chỉ giữ id, số liệu và cờ.

export type PartKey = 'shackle' | 'core' | 'leftLatch' | 'rightLatch' | 'frontPlate' | 'backChassis';

export type BomSpec = {
  num: string;
  threshold: number; // tiến độ cuộn (0..1) mà lớp này được "tách" ra
  partKey: PartKey; // cũng là khóa dịch bom.<partKey>.name / .code
  side: 'left' | 'right';
  dy: number;
  reach?: number; // độ dài đoạn chéo theo tỉ lệ chiều cao khung, khi cần né chi tiết khác
};

export const BOM_SPECS: BomSpec[] = [
  { num: '01', threshold: 0.14, partKey: 'shackle', side: 'right', dy: -36 },
  { num: '02', threshold: 0.3, partKey: 'core', side: 'right', dy: 38, reach: 0.3 },
  { num: '03', threshold: 0.46, partKey: 'leftLatch', side: 'left', dy: -22 },
  { num: '04', threshold: 0.62, partKey: 'rightLatch', side: 'right', dy: -6 },
  { num: '05', threshold: 0.78, partKey: 'frontPlate', side: 'left', dy: 44 },
  { num: '06', threshold: 0.9, partKey: 'backChassis', side: 'left', dy: -56 },
];

export type CutLayer = {
  id: 'agent' | 'gateway' | 'egress' | 'outbox' | 'out'; // khóa dịch cutaway.layers.<id>.*
  code: string;
  file: string;
  verdict: 'pass' | 'mask' | 'hold' | 'block';
};

// Một yêu cầu đi xuyên qua các lớp của Bark: mỗi lớp nhận gì, trả gì.
export const CUT_LAYERS: CutLayer[] = [
  { id: 'agent', code: 'A', file: 'cli/src/docker.ts', verdict: 'pass' },
  { id: 'gateway', code: 'B', file: 'egress/src/gateway/redact.ts', verdict: 'mask' },
  { id: 'egress', code: 'C', file: 'egress/src/secrets.ts', verdict: 'pass' },
  { id: 'outbox', code: 'D', file: 'egress/src/outbox.ts', verdict: 'hold' },
  { id: 'out', code: 'E', file: 'policy.json', verdict: 'block' },
];

// Cờ `lost*` đánh dấu ô tô màu cảnh báo.
export const BENCHMARK_ROWS = [
  { id: 'none', lostMoney: true, lostFiles: true, leaked: true, highlight: false },
  { id: 'sandbox', lostMoney: false, lostFiles: true, leaked: false, highlight: false },
  { id: 'bark', lostMoney: false, lostFiles: false, leaked: false, highlight: true },
] as const;

export const FAQ_IDS = ['noAi', 'pii', 'wipe', 'limits'] as const;
