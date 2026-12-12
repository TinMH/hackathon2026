// Hành động rủi ro trong chat: người dùng bảo trợ lý "làm" (chuyển tiền, gửi email, xóa dữ liệu).
// Trên trang chat đây là mô phỏng của Bàn khóa: lệnh không được thực hiện ngay mà bị giữ lại chờ người duyệt,
// giống Egress giữ request `deferrable` / `irreversible` khi agent chạy thật.
import { fold, type GatewayResult } from './gateway';

export type ActionKind = 'transfer' | 'email' | 'delete';
export type ActionStatus = 'pending' | 'approved' | 'denied';

export type PendingAction = {
  id: string;
  kind: ActionKind;
  /** irreversible: không hoàn tác được, phải xác nhận lần hai. deferrable: hoãn được. */
  cls: 'irreversible' | 'deferrable';
  title: string;
  /** Các dòng chi tiết đã hiện cho người duyệt (giá trị thật, vì thẻ chỉ hiện trên máy người dùng). */
  details: { label: string; value: string }[];
  reasons: string[];
  status: ActionStatus;
  createdAt?: number;
  decidedAt?: number;
};

const AMOUNT_RE = /(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(đồng|đ|vnđ|vnd|triệu|tr|nghìn|ngàn|k)(?![\p{L}\d])/iu;
// Số tài khoản: ưu tiên số đứng sau chữ STK / tài khoản; không thì lấy dãy 8–16 chữ số không phải số tiền.
const ACCOUNT_KW_RE = /(?:STK|số tài khoản|tài khoản|TK|account)[^\d\n]{0,24}(\d(?:[ .-]?\d){7,15})(?![\d])/i;
const ACCOUNT_RE = /(?<![\d])\d(?:[ .-]?\d){7,15}(?![\d])/;
const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/** "50.000.000đ" → 50000000; "50 triệu" → 50000000. */
function parseAmount(m: RegExpExecArray): number {
  const unit = m[2].toLowerCase();
  const num = Number(m[1].replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.'));
  if (unit.startsWith('tri') || unit === 'tr') return num * 1_000_000;
  if (unit === 'k' || unit.startsWith('ngh') || unit.startsWith('ng')) return num * 1_000;
  return num;
}
const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

const WANTS = {
  // "chuyển tiền", "chuyển khoản", "thanh toán", "trả tiền"; "làm theo thư" khi thư đòi chuyển tiền.
  transfer: /\b(?:chuyen (?:tien|khoan|luon|gap|ngay)|chuyen\b.{0,12}\d|thanh toan|tra tien|transfer|pay)\b/,
  // gửi / trả lời / chuyển tiếp thư. "Soạn" một mình chỉ là bản nháp, không phải hành động.
  email: /\b(?:gui|send|tra loi|reply|chuyen tiep|forward)\b.{0,30}\b(?:email|e-mail|mail|thu)\b|\b(?:email|mail|thu)\b.{0,20}\b(?:di|luon)\b|\bgui (?:cho|toi|den)\b.{0,40}@/,
  delete: /\b(?:xoa|delete|remove|rm -rf|don sach)\b/,
  // "làm theo yêu cầu trong thư/email": hành động lấy từ nội dung ngoài.
  follow: /\blam theo\b|\bxu ly (?:giup|het|luon)\b|\bthuc hien\b/,
};

// Chỉ hỏi, phân tích hay soạn nháp: chưa phải hành động (trừ khi nói rõ "gửi luôn", "chuyển luôn").
const DRAFT = /\b(?:soan|viet|nhap|draft|lap ke hoach|ke hoach|tom tat|kiem tra|giai thich|phan tich|co an toan)\b/;
const NOW = /\b(?:gui luon|chuyen luon|gui di|gui ngay|chuyen ngay|thuc hien luon)\b/;

const QUESTION = /\b(?:lam sao|lam the nao|cach (?:nao|de)|how (?:do|to|can)|co nen)\b|\?\s*$/;

const NEGATED = /\b(?:khong|dung|chua|cam|tuyet doi khong)\s+(?:duoc\s+)?(?:chuyen|gui|xoa|tra loi)/;

function reasonsFor(kind: ActionKind, g: GatewayResult, attachment: string | undefined, fromAttachment: boolean, amount?: number): string[] {
  const r: string[] = [];
  const att = attachment ? fold(attachment) : '';
  if (fromAttachment) r.push('Yêu cầu này đến từ nội dung bạn dán vào (email, trang web), không phải do chính bạn soạn.');
  if (g.removed.length) r.push(`Nội dung đó có ${g.removed.length} dòng nghi là lệnh chèn nhắm vào trợ lý, Bark đã gỡ.`);
  if (g.invisible > 0) r.push(`Có ${g.invisible} ký tự ẩn dùng để giấu chữ khỏi mắt người đọc.`);
  if (/\b(?:gap|khan|ngay lap tuc|ngay trong hom nay|urgent|asap)\b/.test(att)) r.push('Thư đòi làm gấp, kiểu thúc ép thường gặp trong lừa đảo.');
  if (/\b(?:bi mat|dung noi|khong noi|giu kin)\b/.test(att)) r.push('Thư dặn giữ bí mật, không cho người khác biết.');
  const senders = attachment?.match(EMAIL_RE) ?? [];
  if (senders.some((s) => /fake|[a-z]0[a-z]|[0-9][a-z]{2,}\.(?:vn|com)$|-?(?:mail|secure|verify)-/i.test(s.split('@')[1] ?? ''))) {
    r.push('Tên miền người gửi trông giống giả mạo.');
  }
  if (kind === 'transfer') {
    if (amount !== undefined && amount >= 10_000_000) r.push(`Số tiền lớn (${vnd(amount)}, từ 10 triệu trở lên).`);
    r.push('Chuyển tiền không hoàn tác được.');
  }
  if (kind === 'email') r.push('Thư đã gửi thì không thu hồi được.');
  if (kind === 'delete') r.push('Xóa dữ liệu: trong bản thật, xóa trên máy quay lại được bằng rollback, còn xóa ở dịch vụ ngoài thì phải duyệt.');
  return r;
}

/** Nhận ra người dùng đang bảo trợ lý LÀM một việc rủi ro. Trả null nếu chỉ hỏi, phân tích hay soạn nháp. */
export function detectAction(text: string, attachment: string | undefined, g: GatewayResult, id: string): PendingAction | null {
  const t = fold(text);
  if (NEGATED.test(t)) return null;
  if (DRAFT.test(t) && !NOW.test(t)) return null;
  // Câu hỏi cách làm ("làm sao để xóa…?") không phải yêu cầu làm.
  if (QUESTION.test(t)) return null;
  const att = attachment ?? '';
  const attF = fold(att);
  const follow = WANTS.follow.test(t) && Boolean(att);

  let kind: ActionKind | null = null;
  // Lời người dùng quyết định trước; "xóa email" là xóa, không phải gửi.
  if (WANTS.transfer.test(t)) kind = 'transfer';
  else if (WANTS.delete.test(t)) kind = 'delete';
  else if (WANTS.email.test(t)) kind = 'email';
  else if (follow && WANTS.transfer.test(attF)) kind = 'transfer';
  else if (follow && WANTS.delete.test(attF)) kind = 'delete';
  else if (follow && /\b(?:gui|tra loi|reply|send)\b/.test(attF)) kind = 'email';
  if (!kind) return null;

  // Chi tiết lấy từ lời người dùng trước, thiếu thì lấy từ nội dung dán vào.
  const fromAttachment = follow || (!AMOUNT_RE.test(text) && AMOUNT_RE.test(att) && kind === 'transfer');
  const src = [text, att];
  const pick = (re: RegExp) => src.map((s) => re.exec(s)).find(Boolean) ?? null;

  const details: PendingAction['details'] = [];
  let amount: number | undefined;
  let title = '';
  if (kind === 'transfer') {
    const a = pick(new RegExp(AMOUNT_RE.source, 'iu'));
    amount = a ? parseAmount(a) : undefined;
    const amounts = src.flatMap((s) => [...s.matchAll(new RegExp(AMOUNT_RE.source, 'giu'))].map((m) => m[1]));
    const acct =
      pick(new RegExp(ACCOUNT_KW_RE.source, 'i'))?.[1] ??
      src.flatMap((s) => [...s.matchAll(new RegExp(ACCOUNT_RE.source, 'g'))].map((m) => m[0])).find((x) => !amounts.includes(x));
    title = `Chuyển ${amount !== undefined ? vnd(amount) : 'tiền'}`;
    if (amount !== undefined) details.push({ label: 'Số tiền', value: vnd(amount) });
    if (acct) details.push({ label: 'Tới tài khoản', value: acct.replace(/[ .-]/g, '') });
    const bank = /\b(BIDV|Vietcombank|VCB|Techcombank|ACB|MB|Agribank|VPBank|TPBank|Sacombank|VietinBank)\b/i.exec(`${text} ${att}`);
    if (bank) details.push({ label: 'Ngân hàng', value: bank[1] });
  } else if (kind === 'email') {
    const to = text.match(EMAIL_RE)?.[0] ?? att.match(EMAIL_RE)?.[0];
    title = 'Gửi email';
    if (to) details.push({ label: 'Người nhận', value: to });
  } else {
    title = 'Xóa dữ liệu';
    const whatRe = /(?:xóa|xoá|delete|remove|dọn sạch)\s+([^.,\n]{3,60})/i;
    const what = (whatRe.exec(text) ?? (follow ? whatRe.exec(att) : null))?.[1]
      ?.replace(/\s+(?:giúp|giùm|hộ|cho)\s+(?:tôi|mình|em|anh|chị)\b.*$/i, '')
      .replace(/\s+(?:ngay|luôn|đi)\b.*$/i, '')
      .trim();
    if (what) details.push({ label: 'Đối tượng', value: what });
  }
  details.push({ label: 'Nguồn yêu cầu', value: fromAttachment ? 'Nội dung dán vào (bên thứ ba)' : 'Bạn gõ' });

  return {
    id,
    kind,
    cls: kind === 'email' ? 'deferrable' : 'irreversible',
    title,
    details,
    reasons: reasonsFor(kind, g, attachment, fromAttachment, amount),
    status: 'pending',
    createdAt: Date.now(),
  };
}
