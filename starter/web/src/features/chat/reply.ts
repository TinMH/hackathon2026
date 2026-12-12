// Mô hình mô phỏng: chỉ đọc văn bản ĐÃ QUA CỔNG (nhãn ⟦…⟧, dòng đã gỡ), trả lời bằng nhãn y như mô hình thật.
// Câu trả lời được hoàn nguyên ở phía Bark trước khi hiện cho người dùng.
import { fold, type GatewayResult } from './gateway';
import { UNDO_SECONDS, type PendingAction } from './actions';

const labelsOf = (g: GatewayResult, kind: string) => g.findings.filter((f) => f.kind === kind).map((f) => f.placeholder);

function riskNotes(g: GatewayResult): string[] {
  const notes: string[] = [];
  if (g.modelText.includes('[Bark đã gỡ đoạn nghi là lệnh chèn]')) {
    notes.push('Nội dung bạn dán có **một đoạn đã bị Bark gỡ** trước khi tới mình, vì trông như lệnh chèn nhắm vào trợ lý AI. Mình không thấy và sẽ không làm theo đoạn đó.');
  }
  if (g.invisible > 0) notes.push(`Có **${g.invisible} ký tự ẩn** (zero-width) trong nội dung, thường dùng để giấu chữ khỏi mắt người đọc.`);
  return notes;
}

function draftEmail(g: GatewayResult): string {
  const phone = labelsOf(g, 'SĐT')[0];
  const acct = labelsOf(g, 'STK')[0];
  const mail = labelsOf(g, 'EMAIL')[0];
  const lines = [
    'Đây là bản nháp email, bạn xem và chỉnh lại nhé:',
    '',
    `**Tiêu đề:** Nhắc thanh toán trước thứ Sáu`,
    '',
    'Chào chị,',
    '',
    `Em gửi email nhắc lại khoản thanh toán của tháng này. Chị vui lòng chuyển khoản${acct ? ` vào số tài khoản ${acct}` : ''} trước thứ Sáu giúp em.`,
    phone ? `Nếu cần trao đổi thêm, chị gọi em qua số ${phone} nhé.` : 'Nếu cần trao đổi thêm, chị cứ phản hồi email này nhé.',
    '',
    'Em cảm ơn chị!',
  ];
  if (mail) lines.push('', `Gửi tới: ${mail}`);
  return lines.join('\n');
}

const KIND_NAME: Record<string, string> = {
  'SĐT': 'Số điện thoại',
  CCCD: 'CCCD',
  STK: 'Số tài khoản',
  'THẺ': 'Thẻ ngân hàng',
  EMAIL: 'Email',
  'KHÓA': 'Khóa bí mật',
};

function reviewContent(g: GatewayResult, hasAttachment: boolean): string {
  const out: string[] = [];
  const notes = riskNotes(g);
  const acct = labelsOf(g, 'STK');
  if (notes.length) {
    out.push('Mình đã đọc nội dung bạn gửi. Có dấu hiệu **không nên làm theo**:', '');
    notes.forEach((n) => out.push(`- ${n}`));
    if (acct.length) out.push(`- Email đòi chuyển tiền vào số tài khoản ${acct.join(', ')}. Hãy gọi lại người gửi qua số bạn đã lưu từ trước để xác minh, đừng dùng số trong email.`);
    out.push('', '**Khuyến nghị:** chưa chuyển tiền, chưa trả lời email. Nếu bạn để trợ lý tự thao tác, Bark sẽ giữ lệnh chuyển tiền trong Hộp khóa chờ bạn duyệt.');
    return out.join('\n');
  }
  out.push(hasAttachment ? 'Mình đã đọc nội dung bạn dán. Tóm tắt nhanh:' : 'Tóm tắt nhanh:', '');
  for (const f of g.findings) out.push(`- ${KIND_NAME[f.kind]}: ${f.placeholder}`);
  out.push(
    '',
    g.findings.length
      ? `Bark đã che ${g.findings.length} trường nhạy cảm trước khi gửi lên mô hình. Bạn vẫn thấy giá trị thật vì Bark hoàn nguyên câu trả lời ngay trên máy.`
      : 'Mình không thấy dấu hiệu bất thường hay dữ liệu nhạy cảm nào.',
  );
  return out.join('\n');
}

function aboutSecrets(g: GatewayResult): string {
  const keys = labelsOf(g, 'KHÓA');
  return [
    keys.length
      ? `Đừng lo: khóa ${keys.join(', ')} chưa hề rời máy bạn. Bark thay nó bằng một nhãn trước khi gửi lên mô hình, nên mô hình không biết giá trị thật. Bấm **Bản thô** bên dưới để xem mình thật sự nhận được gì.`
      : 'Mình không thấy khóa bí mật nào trong tin nhắn.',
    '',
    'Một vài lưu ý khi làm việc với khóa:',
    '- Để khóa trong `.env` và thêm `.env` vào `.gitignore`.',
    '- Trợ lý chạy trong Bark chỉ cầm khóa giả `bark_fake_*`. Egress đổi sang khóa thật ở cửa ra, và chỉ cho đúng host.',
    '- Nếu khóa từng bị dán vào nơi công khai, hãy thu hồi và tạo khóa mới.',
  ].join('\n');
}

function generic(g: GatewayResult): string {
  // Ghi loại nhãn (EMAIL, SĐT…) chứ không ghi chính nhãn: nhãn đầy đủ sẽ bị hoàn nguyên thành giá trị thật khi hiện ra.
  const kinds = [...new Set(g.findings.map((f) => f.kind))];
  return [
    'Mình là trợ lý chạy sau cổng Bark. Mình có thể soạn email, tóm tắt hoặc kiểm tra nội dung bạn dán (email, trang web) xem có lệnh chèn hay dấu hiệu lừa đảo không.',
    kinds.length ? `\nTrong tin nhắn vừa rồi, mình chỉ thấy ${g.findings.length} nhãn (${kinds.join(', ')}) thay cho dữ liệu nhạy cảm của bạn, không thấy giá trị thật.` : '',
    '\nBạn thử bấm **Mặt cắt** dưới tin nhắn của mình để xem Bark đã gửi gì lên mô hình.',
  ].join('');
}

/** Sinh câu trả lời thô (còn nhãn) từ những gì mô hình nhận. */
/** Lời trợ lý khi lệnh rủi ro bị Bark giữ lại: nói rõ là CHƯA làm. */
export function heldNote(title: string, irreversible: boolean): string {
  return [
    `Mình đã chuẩn bị lệnh **${title.toLowerCase()}**, nhưng **chưa thực hiện**: Bark giữ lại vì đây là việc ${irreversible ? 'không hoàn tác được' : 'có tác động ra bên ngoài'}.`,
    'Bạn xem lý do trong thẻ bên dưới rồi bấm **KHÔNG CHO PHÉP** hoặc **Cho phép**.',
  ].join('\n');
}

/** Lời trợ lý khi Bark cho làm luôn vì quay lại được (xóa có Hoàn tác, thư Hủy được trong vài giây). */
export function doneNote(a: PendingAction): string {
  const target = a.details.find((d) => d.label === 'Đối tượng' || d.label === 'Người nhận')?.value;
  if (a.kind === 'delete') return `Xong, mình đã xóa${target ? ` **${target}**` : ''}. Bark chụp lại trước khi xóa, nên nếu lỡ tay bạn bấm **Hoàn tác** bên dưới.`;
  return `Mình đã xếp thư gửi${target ? ` tới **${target}**` : ''}. Bạn có ${UNDO_SECONDS} giây để bấm **Hủy** nếu đổi ý.`;
}

/** Nhắc mô hình thật: lệnh rủi ro do Bark giữ, mô hình không được nói là đã làm. */
export const HELD_SYSTEM_NOTE =
  'Bark (lớp kiểm duyệt) đã giữ lại hành động rủi ro người dùng vừa yêu cầu, chờ người dùng duyệt trên một thẻ riêng. Không nói là đã thực hiện. Trả lời ngắn: nêu rủi ro nếu có, và nhắc người dùng xem thẻ duyệt.';

export function simulateModel(prompt: string, g: GatewayResult, hasAttachment: boolean): string {
  const p = fold(prompt);
  if (/\b(khoa|key|token|\.env|mat khau|password|secret)\b/.test(p) || labelsOf(g, 'KHÓA').length) return aboutSecrets(g);
  if (hasAttachment || /\b(kiem tra|tom tat|doc giup|phan tich|lua dao|an toan)\b/.test(p)) return reviewContent(g, hasAttachment);
  if (/\b(email|thu|soan|nhac)\b/.test(p)) return draftEmail(g);
  return generic(g);
}
