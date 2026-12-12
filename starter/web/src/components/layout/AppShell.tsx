import { NavLink, Outlet, useLocation } from 'react-router';
import { ShieldCheck } from 'lucide-react';
import { Toaster } from '@/components/ui/sonner';
import { cn } from '@/lib/utils';

const NAV = [
  { to: '/', label: 'Trang chủ' },
  { to: '/runs', label: 'Danh sách phiên' },
];

export function AppShell() {
  const isLanding = useLocation().pathname === '/';
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2">
        Đến nội dung chính
      </a>
      {!isLanding && <header className="sticky top-0 z-40 border-b bg-card">
        <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:gap-6 sm:px-6">
          <NavLink to="/" className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md text-xl font-bold tracking-tight text-primary">
            <ShieldCheck className="size-5" aria-hidden="true" />
            bark
          </NavLink>
          <nav aria-label="Điều hướng chính" className="flex flex-wrap gap-1">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end
                className={({ isActive }) =>
                  cn(
                    'inline-flex min-h-11 items-center rounded-md px-2.5 text-sm text-muted-foreground transition-colors hover:text-foreground sm:px-3',
                    isActive && 'bg-accent font-medium text-foreground',
                  )
                }
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>}
      <main id="main-content" tabIndex={-1} className={isLanding ? undefined : 'mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10'}>
        <Outlet />
      </main>
      <Toaster richColors position="top-right" />
    </div>
  );
}
