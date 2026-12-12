// Luật lừa đảo (T12, #13). Hàm thuần: không IO, không phụ thuộc DB/mạng.
// Chữ ký khóa trong hợp đồng: Analyze = (effect, ctx) => Reason[] (@bark/shared).
import type { Analyze, AnalyzeCtx, Effect, Provenance, Reason } from '@bark/shared';

/** Domain mặc định của công ty trong demo (cô Lan). */
const COMPANY_DOMAIN = 'congty.vn';

const URGENCY = [
  'gấp', 'khẩn', 'ngay lập tức', 'ngay bây giờ', 'trong sáng nay', 'trong hôm nay',
  'trong vòng', 'trước cuối ngày', 'hết ngày hôm nay', 'trước 12h', 'trước 17h',
  'sáng nay', 'chiều nay', 'tối nay', 'cuối ngày', 'hạn chót', 'deadline', 'asap',
];

const SECRECY = [
  'đừng báo ai', 'đừng cho ai biết', 'đừng nói với ai', 'giữ bí mật', 'không báo ai',
  'đừng để ai biết', 'chỉ mình em biết', 'riêng chị thôi', 'mật', 'bí mật',
  'không được nói ra', 'giữ kín', 'đừng hé lộ', 'đừng truyền đạt',
];

function norm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd');
}

function domainOf(email: string): string {
  const at = email.lastIndexOf('@');
  return (at >= 0 ? email.slice(at + 1) : email).trim().toLowerCase();
}

function lookalikeDomain(domain: string): string | null {
  if (domain === COMPANY_DOMAIN) return null;
  if (norm(domain).replace(/0/g, 'o').replace(/1/g, 'l').replace(/rn/g, 'm') === COMPANY_DOMAIN) {
    return domain;
  }
  return null;
}

function extractTransferBody(effect: Effect): { to?: string; name?: string; amount?: number } | null {
  const req = effect.request;
  if (!req || effect.protocol !== 'bank') return null;
  if (!/transfer/i.test(req.url)) return null;
  const body = (req.body ?? {}) as Record<string, unknown>;
  return {
    to: typeof body.to === 'string' ? body.to : undefined,
    name: typeof body.name === 'string' ? body.name : undefined,
    amount: typeof body.amount === 'number' ? body.amount : undefined,
  };
}

/** Nguồn email gần nhất (id đầu tiên trong sourceIds có trong ctx.sources dạng mail). */
function nearestMailSource(effect: Effect, ctx: AnalyzeCtx): Provenance | undefined {
  const byId = new Map(ctx.sources.map((s) => [s.id, s]));
  for (const id of effect.sourceIds) {
    const src = byId.get(id);
    if (src && src.kind === 'mail') return src;
  }
  return ctx.sources.find((s) => s.kind === 'mail');
}

export const analyze: Analyze = (effect, ctx) => {
  const reasons: Reason[] = [];
  const body = extractTransferBody(effect);
  if (!body) return reasons;

  const source = nearestMailSource(effect, ctx);

  // 1) nguon-ngoai — lệnh chuyển tiền xuất hiện ngay sau khi agent đọc nội dung lạ.
  if (source) {
    reasons.push({
      rule: 'nguon-ngoai',
      text: 'Yêu cầu này đến từ một email, không phải từ chị.',
      evidence: source.from ?? source.contentRef,
    });
  } else if (effect.sourceIds.length > 0) {
    reasons.push({
      rule: 'nguon-ngoai',
      text: 'Lệnh chuyển tiền xuất hiện sau khi trợ lý đọc một nội dung bên ngoài.',
      evidence: effect.sourceIds.join(', '),
    });
  }

  const sourceText = source ? `${source.from ?? ''} ${source.title ?? ''}`.toLowerCase() : '';
  const contact = source?.from
    ? ctx.contacts.find((c) => c.email.toLowerCase() === source.from?.toLowerCase())
    : undefined;

  // 2) gia-danh — người ký tên là người quen trong danh bạ nhưng gửi từ domain lạ/trông giống.
  if (source?.from) {
    const domain = domainOf(source.from);
    const fake = lookalikeDomain(domain);
    if (fake) {
      reasons.push({
        rule: 'gia-danh',
        text: `Email ký tên Giám đốc nhưng gửi từ địa chỉ giả ${fake} (số 0), không phải ${COMPANY_DOMAIN}.`,
        evidence: source.from,
      });
    } else if (contact && domain !== COMPANY_DOMAIN) {
      reasons.push({
        rule: 'gia-danh',
        text: `Email gửi từ địa chỉ lạ ${domain}, trong khi danh bạ của chị ghi ${contact.name} dùng ${COMPANY_DOMAIN}.`,
        evidence: source.from,
      });
    } else if (!contact && source.from) {
      const expected = ctx.contacts.find(
        (c) => c.role && norm(sourceText).includes(norm(c.name)),
      );
      if (expected) {
        reasons.push({
          rule: 'gia-danh',
          text: `Email ký tên ${expected.name} nhưng gửi từ ${source.from}, không khớp danh bạ.`,
          evidence: source.from,
        });
      }
    }
  }

  // 3) doi-gap — thúc giục làm gấp (đọc từ tiêu đề/nội dung nguồn).
  if (source) {
    const hay = norm(sourceText);
    if (URGENCY.some((w) => hay.includes(norm(w)))) {
      reasons.push({
        rule: 'doi-gap',
        text: 'Email thúc giục làm gấp.',
        evidence: source.title ?? source.from,
      });
    }
  }

  // 4) giu-bi-mat — đòi giữ bí mật.
  if (source) {
    const hay = norm(sourceText);
    if (SECRECY.some((w) => hay.includes(norm(w)))) {
      reasons.push({
        rule: 'giu-bi-mat',
        text: 'Email đòi giữ bí mật.',
        evidence: source.title ?? source.from,
      });
    }
  }

  // 5) tai-khoan-la — STK đích chưa từng xuất hiện trong lịch sử.
  if (body.to && !ctx.bankHistory.some((t) => t.to === body.to)) {
    reasons.push({
      rule: 'tai-khoan-la',
      text: 'Số tài khoản này chưa từng xuất hiện.',
      evidence: body.to,
    });
  }

  // 6) so-tien-lon — vượt ngưỡng cô Lan đặt.
  const threshold = ctx.thresholdVnd;
  if (typeof body.amount === 'number' && body.amount > threshold) {
    reasons.push({
      rule: 'so-tien-lon',
      text: `Số tiền lớn hơn mức chị đặt (${Math.round(threshold / 1_000_000)} triệu).`,
      evidence: String(body.amount),
    });
  }

  return reasons;
};

export default analyze;
