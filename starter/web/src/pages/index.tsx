import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Copy, LockKeyhole, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { initReviewToken } from '@/features/review/api';

export default function HomePage() {
  // Chỉ đọc một lần khi vào trang: token có thể đến từ `#t=` hoặc đã lưu trong sessionStorage.
  const [hasToken] = useState(() => initReviewToken() !== null);

  return (
    <section className="grid overflow-hidden rounded-2xl border bg-card lg:grid-cols-[1.15fr_1fr]">
      <div className="flex flex-col justify-center px-5 py-10 sm:px-10 sm:py-14 lg:px-12">
        <h1 className="max-w-[17ch] text-4xl leading-[1.06] font-semibold tracking-[-0.04em] text-balance sm:text-5xl">
          Kiểm soát hành động của trợ lý AI
        </h1>
        <p className="mt-5 max-w-[52ch] text-base leading-relaxed text-muted-foreground sm:text-lg">
          Bark cho trợ lý làm việc trên bản sao, kiểm tra yêu cầu gửi ra ngoài và giữ những hành động cần bạn phê duyệt.
        </p>
        <div className="mt-7">
          <Button asChild size="lg" className="min-h-11 w-full gap-2 sm:w-auto">
            <Link to="/runs">
              Xem danh sách phiên
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
        {!hasToken && (
          <p className="mt-4 max-w-[48ch] text-sm leading-relaxed text-muted-foreground">
            Để truy cập phiên, mở đường dẫn có mã <code className="font-mono text-foreground">#t=...</code> do Bark cung cấp.
          </p>
        )}
      </div>
      <div className="bark-blueprint flex flex-col justify-center border-t p-5 sm:p-10 lg:border-t-0 lg:border-l">
        <div className="rounded-xl border bg-card p-5 sm:p-6">
          <h2 className="text-lg font-semibold tracking-tight">Một phiên được bảo vệ ra sao?</h2>
          <ol className="mt-4 divide-y">
            <li className="flex items-start gap-3 py-3">
              <Copy className="mt-1 size-5 shrink-0 text-primary" aria-hidden="true" />
              <div><p className="font-medium">Làm việc trên bản sao</p><p className="text-sm text-muted-foreground">Thay đổi của trợ lý nằm trong phiên làm việc.</p></div>
            </li>
            <li className="flex items-start gap-3 py-3">
              <ShieldCheck className="mt-1 size-5 shrink-0 text-primary" aria-hidden="true" />
              <div><p className="font-medium">Kiểm tra yêu cầu gửi ra ngoài</p><p className="text-sm text-muted-foreground">Bark áp chính sách để cho qua, giữ lại hoặc chặn.</p></div>
            </li>
            <li className="flex items-start gap-3 pt-3">
              <LockKeyhole className="mt-1 size-5 shrink-0 text-primary" aria-hidden="true" />
              <div><p className="font-medium">Duyệt yêu cầu đang giữ</p><p className="text-sm text-muted-foreground">Xem lý do và nguồn trước khi quyết định.</p></div>
            </li>
          </ol>
        </div>
      </div>
    </section>
  );
}
