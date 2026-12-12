// Khung chung (header + nav). HOT FILE: chỉ owner FE sửa; thêm link nav bằng 1 dòng trong NAV.
import { NavLink, Outlet, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Toaster } from '@/components/ui/sonner';
import { LanguageToggle } from '@/features/i18n/LanguageToggle';
import { cn } from '@/lib/utils';

const NAV = [
  { to: '/', key: 'nav.home' },
  { to: '/runs', key: 'nav.runs' },
  { to: '/chat', key: 'nav.chat' },
] as const;

// Trang giới thiệu và trang chat tự vẽ toàn màn hình, không dùng header chung.
const FULL_BLEED = new Set(['/', '/chat']);

export function AppShell() {
  const { pathname } = useLocation();
  const { t } = useTranslation();
  if (FULL_BLEED.has(pathname)) {
    return (
      <>
        <Outlet />
        <Toaster richColors position="top-right" />
      </>
    );
  }
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4">
          <span className="font-semibold tracking-tight">Bark</span>
          <nav className="flex gap-1">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end
                className={({ isActive }) =>
                  cn(
                    'rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground',
                    isActive && 'bg-muted text-foreground',
                  )
                }
              >
                {t(n.key)}
              </NavLink>
            ))}
          </nav>
          <LanguageToggle className="ml-auto" />
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
      <Toaster richColors position="top-right" />
    </div>
  );
}
