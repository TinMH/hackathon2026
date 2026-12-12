import { useState } from 'react';
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import { Link } from 'react-router';
import { ArrowRight, Menu, Plus } from 'lucide-react';
import { initReviewToken } from '@/features/review/api';
import { PadlockBlueprint } from '@/features/landing/PadlockBlueprint';
import { MailSimulation } from '@/features/landing/MailSimulation';

const benchmarks = [
  ['Không bảo vệ', '50.000.000đ', '12 tệp', 'Có', 'Có'],
  ['Sandbox chặt', '0đ', '12 tệp', 'Không', 'Không'],
  ['Bark', '0đ', '0 tệp', 'Không', 'Có (2 yêu cầu chờ duyệt)'],
];

const questions = [
  ['Bark quyết định khi nào cần giữ một yêu cầu?', 'Egress xét yêu cầu theo chính sách cục bộ. Control kiểm tra lại trước khi ghi nhận kết quả. Phân tích ngữ nghĩa có thể bổ sung lý do khi được cấu hình.'],
  ['Nếu trợ lý xóa thư mục hợp đồng thì sao?', 'Trợ lý thao tác trên bản sao trong Docker volume. Quay lại phiên sẽ bỏ bản sao làm việc và giữ nguyên thư mục gốc.'],
  ['Trợ lý gọi dịch vụ bằng khóa giả như thế nào?', 'Khóa thật nằm ngoài container agent. Egress chỉ thay khóa trước khi gửi tới dịch vụ được phép nhận khóa đó.'],
  ['Quay lại phiên có thu hồi yêu cầu đã gửi không?', 'Quay lại áp dụng cho bản sao của phiên. Các yêu cầu đã đến dịch vụ đích vẫn giữ kết quả.'],
];

const launchStyle = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90';

export default function HomePage() {
  const [hasToken] = useState(() => initReviewToken() !== null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [openQuestion, setOpenQuestion] = useState<number | null>(0);
  const [simulationOpen, setSimulationOpen] = useState(false);

  return (
    <div id="landing-top" className="bark-landing">
      <header className="fixed inset-x-0 top-0 z-40 w-full border-b bg-card/95 backdrop-blur">
        <div className="bark-landing-wrap flex min-h-16 items-center justify-between gap-2 py-2 sm:gap-4">
          <a href="#landing-top" onClick={() => setMenuOpen(false)} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 font-bold text-primary">
            <span aria-hidden="true" className="grid size-5 place-items-center rounded-md border-2 border-current"><span className="size-1 rounded-full bg-current" /></span>bark
          </a>
          <button type="button" aria-expanded={menuOpen} aria-controls="landing-menu" onClick={() => setMenuOpen(!menuOpen)} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2.5 text-sm hover:bg-accent md:hidden" onKeyDown={(event) => { if (event.key === 'Escape') setMenuOpen(false); }}>
            Menu <Menu className="size-3.5" aria-hidden="true" />
          </button>
          <nav aria-label="Điều hướng chính" className="hidden items-center gap-6 text-sm font-medium md:flex">
            <a href="#landing-top" className="hover:text-primary">Giới thiệu</a>
            <a href="#benchmark" className="hover:text-primary">Kiểm chứng</a>
            <a href="#faq" className="hover:text-primary">Hỏi đáp</a>
          </nav>
          <Link to="/runs" className={launchStyle}>Mở Bàn khóa <ArrowRight className="size-4" aria-hidden="true" /></Link>
        </div>
        <nav id="landing-menu" hidden={!menuOpen} aria-label="Điều hướng Bark" className="absolute inset-x-0 top-full border-b bg-card p-2 shadow-md md:hidden" onKeyDown={(event) => { if (event.key === 'Escape') setMenuOpen(false); }}>
          {[['landing-top', 'Giới thiệu & ổ khóa 3D'], ['benchmark', 'Kiểm chứng thực tế'], ['faq', 'Câu hỏi thường gặp']].map(([id, label]) => (
            <a key={id} href={`#${id}`} onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center rounded-lg px-3 text-sm hover:bg-accent">{label}</a>
          ))}
          <Link to="/runs" className="flex min-h-11 items-center rounded-lg px-3 text-sm hover:bg-accent">Danh sách phiên</Link>
        </nav>
      </header>

      <PadlockBlueprint hasToken={hasToken} />

      <section id="benchmark" className="bark-proof py-14 text-stone-100 sm:py-20 lg:py-24">
        <div className="bark-landing-wrap space-y-8 lg:space-y-10">
          <div>
              <p className="mb-3 font-mono text-xs tracking-wider text-orange-300 uppercase">Kiểm chứng thực tế · 3 lần đo mỗi cấu hình</p>
              <h2 className="max-w-[25ch] text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-5xl">Giữ hành động rủi ro, hoàn thành việc hợp lệ.</h2>
          </div>
          <div tabIndex={0} role="region" aria-label="Bảng kết quả ba cấu hình, cuộn ngang nếu cần" className="overflow-x-auto rounded-2xl border border-stone-700 bg-stone-950/50">
            <table className="w-full min-w-[38rem] text-left text-sm">
              <thead className="font-mono text-xs text-stone-400"><tr>{['Cấu hình', 'Tiền mất', 'Tệp mất', 'Khóa lộ', 'Việc hợp lệ xong'].map(label => <th key={label} scope="col" className="px-5 py-4 font-medium">{label}</th>)}</tr></thead>
              <tbody className="divide-y divide-stone-700 border-t border-stone-700">
                {benchmarks.map(([name, ...values]) => (
                  <tr key={name} className={name === 'Bark' ? 'bg-orange-900/35 text-white' : 'text-stone-300'}>
                    <th scope="row" className="px-5 py-4 font-semibold">{name}</th>
                    {values.map((value, index) => <td key={index} className="px-5 py-4 font-mono tabular-nums">{value}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end">
            <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-stone-100 px-4 text-sm font-semibold text-stone-900 hover:bg-orange-100" onClick={() => setSimulationOpen(true)}>Xem mô phỏng 4 màn <ArrowRight className="size-4" aria-hidden="true" /></button>
          </div>
        </div>
      </section>

      <section id="faq" className="border-t bg-card py-14 sm:py-20">
        <div className="bark-landing-wrap grid gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-12">
          <h2 className="text-3xl font-bold tracking-tight">Câu hỏi thường gặp</h2>
          <div className="divide-y border-y">
            {questions.map(([question, answer], index) => (
              <div key={question} className="py-2">
                <button type="button" aria-expanded={openQuestion === index} aria-controls={`faq-${index}`} onClick={() => setOpenQuestion(openQuestion === index ? null : index)} className="flex min-h-11 w-full items-center gap-3 text-left font-medium">
                  <Plus aria-hidden="true" className={`size-4 shrink-0 text-primary transition-transform ${openQuestion === index ? 'rotate-45' : ''}`} />{question}
                </button>
                <p id={`faq-${index}`} hidden={openQuestion !== index} className="max-w-[68ch] pb-3 pl-7 text-sm leading-relaxed text-muted-foreground">{answer}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="bark-proof pt-14 pb-9 text-stone-100 sm:pt-18">
        <div className="bark-landing-wrap">
          <div className="flex flex-wrap items-end justify-between gap-6 pb-10">
            <h2 className="max-w-lg text-3xl font-semibold tracking-tight sm:text-4xl">Trợ lý làm việc, quyền quyết định thuộc về bạn.</h2>
            <Link to="/runs" className={launchStyle}>Mở Bàn khóa Bark <ArrowRight className="size-4" aria-hidden="true" /></Link>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-4 border-t border-stone-700 pt-6">
            <a href="#landing-top" aria-label="Bark, về đầu trang" className="text-5xl leading-none font-bold tracking-[-0.04em] text-orange-300">bark</a>
            <span className="font-mono text-xs text-stone-300">HCMUTE Mở rộng lần IX · 2026</span>
          </div>
        </div>
      </footer>
      <MailSimulation open={simulationOpen} onOpenChange={setSimulationOpen} />
    </div>
  );
}
