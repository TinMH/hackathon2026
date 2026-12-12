import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Menu, MessageSquare, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LanguageToggle } from '@/features/i18n/LanguageToggle';

const SECTIONS = [
  { href: '#cau-tao', num: '00', key: 'teardown' },
  { href: '#mat-cat', num: '01', key: 'cutaway' },
  { href: '#kiem-chung', num: '02', key: 'proof' },
  { href: '#hoi-dap', num: '03', key: 'faq' },
] as const;

export function BarkMark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center justify-center rounded-[4px] border-2 border-current leading-none', className)} aria-hidden="true">
      <span className="size-[35%] rounded-full bg-current" />
    </span>
  );
}

// Mục đang nằm giữa màn hình, để tô sáng trên thanh điều hướng.
function useActiveSection() {
  const [active, setActive] = useState<string>(SECTIONS[0].href);
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(`#${e.target.id}`);
      },
      { rootMargin: '-50% 0px -50% 0px' },
    );
    for (const s of SECTIONS) {
      const el = document.querySelector(s.href);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, []);
  return active;
}

export function FloatingNav() {
  const { t } = useTranslation('landing');
  const [open, setOpen] = useState(false);
  const active = useActiveSection();
  return (
    <div className="fixed top-4 left-1/2 z-40 w-max -translate-x-1/2" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      <nav className="flex items-center gap-1 rounded-2xl border border-draft-line bg-draft-paper/95 p-1.5 whitespace-nowrap shadow-lg shadow-black/5 backdrop-blur-md">
        <a href="#cau-tao" onClick={() => setOpen(false)} className="flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-sm font-bold tracking-tight text-draft-orange hover:opacity-80">
          <BarkMark className="size-4" />
          bark
        </a>
        <div className="mx-1 hidden items-center gap-0.5 border-x border-draft-line px-2 md:flex">
          {SECTIONS.map((s) => (
            <a
              key={s.href}
              href={s.href}
              aria-current={active === s.href ? 'location' : undefined}
              className="flex h-9 items-center rounded-xl px-3 text-xs font-medium text-draft-muted transition-colors hover:bg-draft-bg hover:text-draft-ink aria-[current]:bg-draft-bg aria-[current]:text-draft-ink"
            >
              {t(`nav.sections.${s.key}`)}
            </a>
          ))}
        </div>
        <LanguageToggle className="h-9 rounded-xl px-2.5 text-draft-ink hover:bg-draft-bg hover:text-draft-ink" />
        <Link to="/chat" className="flex h-9 items-center gap-1.5 rounded-xl bg-draft-orange px-3.5 text-xs font-semibold text-white transition-colors hover:bg-draft-orange-hover">
          <MessageSquare className="size-3.5" />
          {t('nav.chat')}
        </Link>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={open ? t('nav.closeToc') : t('nav.openToc')}
          className="flex size-9 items-center justify-center rounded-xl text-draft-ink hover:bg-draft-bg md:hidden"
        >
          {open ? <X className="size-4" /> : <Menu className="size-4" />}
        </button>
      </nav>
      {open && (
        <div className="animate-enter mt-2 ml-auto w-64 space-y-0.5 rounded-2xl border border-draft-line bg-draft-paper p-2 font-draft-mono text-xs shadow-xl md:hidden">
          {SECTIONS.map((s) => (
            <a
              key={s.href}
              href={s.href}
              onClick={() => setOpen(false)}
              aria-current={active === s.href ? 'location' : undefined}
              className="flex justify-between rounded-xl px-3 py-2.5 text-draft-ink hover:bg-draft-bg aria-[current]:bg-draft-bg"
            >
              <span>
                <span className="mr-2 text-draft-subtle">{s.num}</span>
                {t(`nav.sections.${s.key}`)}
              </span>
              <span className="text-draft-subtle">→</span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
