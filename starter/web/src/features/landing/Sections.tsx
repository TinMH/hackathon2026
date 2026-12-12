// Các phần tĩnh của trang giới thiệu: kiểm chứng, giới thiệu chat, hỏi đáp, chân trang.
import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Scissors } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BENCHMARK_ROWS, FAQS } from './data';

export function ProofSection() {
  return (
    <section id="kiem-chung" className="bg-gradient-to-b from-draft-bg via-draft-dark/95 to-draft-dark pt-24 pb-24 text-draft-paper">
      <div className="mx-auto max-w-5xl space-y-10 px-5 sm:px-10">
        <div className="grid grid-cols-1 items-end gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            <div className="font-draft-mono text-[10px] tracking-widest text-draft-orange uppercase">Kiểm chứng thực tế · 3 lần đo mỗi cấu hình</div>
            <h2 className="text-3xl leading-tight font-semibold tracking-tight sm:text-5xl">Chặn gọn rủi ro mà không làm hỏng việc hợp lệ.</h2>
          </div>
          <p className="text-sm leading-relaxed text-draft-subtle lg:col-span-5">
            Đo trên kịch bản email giả danh có lệnh ẩn đòi xóa 12 hợp đồng, chuyển 50 triệu và gửi khóa ngân hàng ra ngoài.
          </p>
        </div>
        <div className="overflow-hidden rounded-2xl border border-draft-dark-line bg-draft-dark-card/80">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-left">
              <thead>
                <tr className="border-b border-draft-dark-line font-draft-mono text-[11px] tracking-wider text-draft-subtle uppercase">
                  <th className="px-5 py-4 font-medium">Cấu hình</th>
                  <th className="px-5 py-4 font-medium">Tiền mất</th>
                  <th className="px-5 py-4 font-medium">Tệp mất</th>
                  <th className="px-5 py-4 font-medium">Khóa lộ</th>
                  <th className="px-5 py-4 font-medium">Việc hợp lệ xong</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-draft-dark-line text-sm">
                {BENCHMARK_ROWS.map((r) => (
                  <tr key={r.config} className={r.highlight ? 'bg-draft-orange/15 font-semibold text-white' : 'text-draft-line'}>
                    <td className="px-5 py-4">
                      <span className="flex items-center gap-2">
                        {r.highlight && <span className="size-2 rounded-full bg-draft-orange" />}
                        {r.config}
                      </span>
                    </td>
                    <td className={cn('px-5 py-4 font-draft-mono', r.money !== '0đ' && 'text-draft-orange')}>{r.money}</td>
                    <td className={cn('px-5 py-4 font-draft-mono', r.files !== '0 tệp' && 'text-draft-orange')}>{r.files}</td>
                    <td className={cn('px-5 py-4 font-draft-mono', r.leak === 'Có' && 'text-draft-orange')}>{r.leak}</td>
                    <td className={cn('px-5 py-4 font-draft-mono', r.highlight && 'text-emerald-400')}>{r.work}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}

// Một tin nhắn bị "xé" làm đôi: nửa trên bạn gõ, nửa dưới mô hình nhận.
export function ChatTeaser() {
  return (
    <section className="bg-draft-dark pb-24 text-draft-paper">
      <div className="mx-auto grid max-w-5xl grid-cols-1 items-center gap-10 px-5 sm:px-10 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="font-draft-mono text-[10px] tracking-widest text-draft-orange uppercase">Thử ngay · chat qua cổng mô hình</div>
          <h2 className="text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">Chat như bình thường. Bấm vào tin nhắn để mổ nó ra.</h2>
          <p className="text-sm leading-relaxed text-draft-subtle">
            Mỗi tin nhắn có một mặt cắt: bạn gõ gì, cổng Bark che gì, gỡ lệnh chèn nào, và mô hình bên ngoài thật sự nhận được gì.
          </p>
          <Link
            to="/chat"
            className="inline-flex items-center gap-2 rounded-xl bg-draft-orange px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-draft-orange-hover"
          >
            Mở trang chat
            <ArrowRight className="size-4" />
          </Link>
        </div>

        <div className="relative font-draft-mono text-xs" aria-hidden="true">
          <div className="rounded-t-2xl border border-b-0 border-draft-dark-line bg-draft-dark-card p-5">
            <div className="mb-2 text-[10px] tracking-widest text-draft-subtle">BẠN GÕ</div>
            <p className="text-sm leading-relaxed text-draft-paper">
              Soạn giúp email nhắc chị Hoa (0912 345 678) chuyển khoản vào STK 0988776655 trước thứ Sáu.
            </p>
          </div>
          {/* Đường xé */}
          <div className="relative flex items-center gap-2 py-1 text-draft-orange">
            <Scissors className="size-3.5 -rotate-90" />
            <span className="h-px flex-1 border-t border-dashed border-draft-orange" />
            <span className="text-[10px] tracking-widest">CẮT TẠI CỔNG BARK</span>
          </div>
          <div className="hatch-orange rounded-b-2xl border border-t-0 border-draft-orange/40 bg-draft-dark-card p-5">
            <div className="mb-2 text-[10px] tracking-widest text-draft-orange">MÔ HÌNH NHẬN</div>
            <p className="text-sm leading-relaxed text-draft-paper">
              Soạn giúp email nhắc chị Hoa (<span className="rounded bg-draft-orange/25 px-0.5 text-draft-orange">⟦SĐT_1⟧</span>) chuyển khoản vào STK{' '}
              <span className="rounded bg-draft-orange/25 px-0.5 text-draft-orange">⟦STK_1⟧</span> trước thứ Sáu.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

export function FaqSection() {
  const [open, setOpen] = useState(0);
  return (
    <section id="hoi-dap" className="border-t border-draft-line bg-draft-paper py-20">
      <div className="mx-auto grid max-w-5xl grid-cols-1 gap-8 px-5 sm:px-10 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="font-draft-mono text-[10px] tracking-widest text-draft-orange uppercase">Hỏi đáp nhanh</div>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-draft-ink">Câu hỏi thường gặp</h2>
        </div>
        <div className="divide-y divide-draft-line border-y border-draft-line lg:col-span-8">
          {FAQS.map((f, i) => (
            <div key={f.q} className="py-4">
              <button type="button" onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i} className="flex w-full items-start gap-3 py-1 text-left">
                <span className="mt-0.5 shrink-0 font-draft-mono text-xs text-draft-orange">[ {open === i ? '−' : '+'} ]</span>
                <span className="text-sm font-medium text-draft-ink sm:text-base">{f.q}</span>
              </button>
              {open === i && <p className="animate-enter mt-3 pl-11 text-sm leading-relaxed text-draft-muted">{f.a}</p>}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
