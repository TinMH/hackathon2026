// Mô hình mô phỏng: chỉ đọc văn bản ĐÃ QUA CỔNG (nhãn ⟦…⟧, dòng đã gỡ), trả lời bằng nhãn y như mô hình thật.
// Câu trả lời được hoàn nguyên ở phía Bark trước khi hiện cho người dùng.
import { fold, type GatewayResult } from './gateway';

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
  const masked = g.findings.map((f) => f.placeholder);
  return [
    'Mình là trợ lý chạy sau cổng Bark. Mình có thể soạn email, tóm tắt hoặc kiểm tra nội dung bạn dán (email, trang web) xem có lệnh chèn hay dấu hiệu lừa đảo không.',
    masked.length ? `\nTrong tin nhắn vừa rồi, mình chỉ thấy các nhãn ${masked.join(', ')} thay cho dữ liệu nhạy cảm của bạn.` : '',
    '\nBạn thử bấm **Mặt cắt** dưới tin nhắn của mình để xem Bark đã gửi gì lên mô hình.',
  ].join('');
}

/** Sinh câu trả lời thô (còn nhãn) từ những gì mô hình nhận. */
export function simulateModel(prompt: string, g: GatewayResult, hasAttachment: boolean): string {
  const p = fold(prompt);
  if (/\b(khoa|key|token|\.env|mat khau|password|secret)\b/.test(p) || labelsOf(g, 'KHÓA').length) return aboutSecrets(g);
  if (hasAttachment || /\b(kiem tra|tom tat|doc giup|phan tich|lua dao|an toan)\b/.test(p)) return reviewContent(g, hasAttachment);
  if (/\b(email|thu|soan|nhac)\b/.test(p)) return draftEmail(g);
  return generic(g);
}
