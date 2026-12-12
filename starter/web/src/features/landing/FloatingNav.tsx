import { useState } from 'react';
import { Link } from 'react-router';
import { Menu, MessageSquare, X } from 'lucide-react';
import { cn } from '@/lib/utils';

const SECTIONS = [
  { href: '#cau-tao', num: '00', label: 'Cấu tạo tháo rời' },
  { href: '#mat-cat', num: '01', label: 'Mặt cắt A–A' },
  { href: '#kiem-chung', num: '02', label: 'Kiểm chứng' },
  { href: '#hoi-dap', num: '03', label: 'Hỏi đáp' },
];

export function BarkMark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center justify-center rounded-[4px] border-2 border-current leading-none', className)} aria-hidden="true">
      <span className="size-[35%] rounded-full bg-current" />
    </span>
  );
}

export function FloatingNav() {
  const [open, setOpen] = useState(false);
  return (
    <div className="fixed top-4 left-1/2 z-40 -translate-x-1/2">
      <nav className="flex items-center gap-1.5 rounded-2xl border border-draft-line bg-draft-paper/95 px-2 py-1.5 shadow-lg shadow-black/5 backdrop-blur-md sm:gap-2.5">
        <a href="#cau-tao" className="flex items-center gap-1.5 px-2 py-1 text-sm font-bold tracking-tight text-draft-orange hover:opacity-80">
          <BarkMark className="size-4" />
          bark
        </a>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={open ? 'Đóng mục lục' : 'Mở mục lục'}
          className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-draft-ink hover:bg-draft-bg"
        >
          <span className="hidden sm:inline">Mục lục</span>
          {open ? <X className="size-3.5" /> : <Menu className="size-3.5" />}
        </button>
        <Link to="/chat" className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-draft-ink hover:bg-draft-bg">
          <MessageSquare className="size-3.5" />
          Chat
        </Link>
        <Link
          to="/runs"
          className="rounded-xl bg-draft-orange px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap text-white transition-colors hover:bg-draft-orange-hover"
        >
          Mở Bàn khóa
        </Link>
      </nav>
      {open && (
        <div className="animate-enter mx-auto mt-2 w-64 space-y-0.5 rounded-2xl border border-draft-line bg-draft-paper p-2 font-draft-mono text-xs shadow-xl">
          {SECTIONS.map((s) => (
            <a
              key={s.href}
              href={s.href}
              onClick={() => setOpen(false)}
              className="flex justify-between rounded-xl px-3 py-2 text-draft-ink hover:bg-draft-bg"
            >
              <span>
                <span className="mr-2 text-draft-subtle">{s.num}</span>
                {s.label}
              </span>
              <span className="text-draft-subtle">→</span>
            </a>
          ))}
          <Link to="/chat" className="flex justify-between rounded-xl px-3 py-2 text-draft-ink hover:bg-draft-bg">
            <span>
              <span className="mr-2 text-draft-subtle">04</span>Chat qua cổng Bark
            </span>
            <span className="text-draft-orange">▶</span>
          </Link>
        </div>
      )}
    </div>
  );
}
