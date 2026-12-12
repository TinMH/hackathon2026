// Footer tối tối giản: thương hiệu + mô tả + hàng biểu tượng bên trái, 3 cột liên kết bên phải, dòng bản quyền dưới cùng.
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BookOpen, Lock, MessageSquare, type LucideIcon } from 'lucide-react';
import { BarkMark } from './FloatingNav';

const REPO = 'https://github.com/TinMH/hackathon2026';

// `label`/`title` là khóa dịch trong footer.links / footer.columns.
const COLUMNS = [
  {
    title: 'product',
    links: [
      { label: 'gateway', to: '#mat-cat' },
      { label: 'chat', to: '/chat' },
      { label: 'runs', to: '/runs' },
      { label: 'vault', to: '#cau-tao' },
      { label: 'egress', to: '#cau-tao' },
    ],
  },
  {
    title: 'learn',
    links: [
      { label: 'layers', to: '#cau-tao' },
      { label: 'cutaway', to: '#mat-cat' },
      { label: 'proof', to: '#kiem-chung' },
      { label: 'faq', to: '#hoi-dap' },
    ],
  },
  {
    title: 'resources',
    links: [
      { label: 'source', to: REPO },
      { label: 'api', to: `${REPO}/blob/main/starter/docs/API.md` },
      { label: 'changelog', to: `${REPO}/commits/main` },
    ],
  },
] as const;

// lucide-react không còn biểu tượng thương hiệu nên vẽ logo GitHub bằng SVG.
function GithubIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.7 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
    </svg>
  );
}

// `label` là khóa dịch trong footer.socials.
const SOCIALS: { label: 'github' | 'chat' | 'runs' | 'api'; to: string; icon: LucideIcon | typeof GithubIcon }[] = [
  { label: 'github', to: REPO, icon: GithubIcon },
  { label: 'chat', to: '/chat', icon: MessageSquare },
  { label: 'runs', to: '/runs', icon: Lock },
  { label: 'api', to: `${REPO}/blob/main/starter/docs/API.md`, icon: BookOpen },
];

const linkCls = 'transition-colors duration-200 hover:text-draft-paper focus-visible:text-draft-paper focus-visible:outline-none';

function FooterAnchor({ to, className, children, ...rest }: { to: string; className?: string; children: React.ReactNode; 'aria-label'?: string }) {
  if (to.startsWith('http'))
    return (
      <a href={to} target="_blank" rel="noreferrer" className={className} {...rest}>
        {children}
      </a>
    );
  if (to.startsWith('#'))
    return (
      <a href={to} className={className} {...rest}>
        {children}
      </a>
    );
  return (
    <Link to={to} className={className} {...rest}>
      {children}
    </Link>
  );
}

// Hạt nhiễu mờ phía đáy (giống giấy in than), vẽ bằng feTurbulence nên không cần ảnh.
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1.6 -.75'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

export function SiteFooter() {
  const { t } = useTranslation('landing');
  return (
    <footer className="relative isolate overflow-hidden bg-draft-dark text-draft-paper">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-56 opacity-30"
        style={{
          backgroundImage: GRAIN,
          maskImage: 'radial-gradient(ellipse 45% 100% at 50% 100%, black, transparent 70%)',
          WebkitMaskImage: 'radial-gradient(ellipse 45% 100% at 50% 100%, black, transparent 70%)',
        }}
      />

      <div className="mx-auto max-w-[1360px] px-6 pt-14 sm:px-12">
        <div className="flex flex-col gap-12 lg:flex-row lg:justify-between">
          <div className="max-w-md">
            <Link to="/" className="inline-flex items-center gap-2.5 text-[28px] leading-none font-semibold tracking-tight" aria-label={t('footer.homeAria')}>
              <BarkMark className="size-7 rounded-md border-[3px] text-draft-orange" />
              bark
            </Link>
            <p className="mt-6 text-lg leading-relaxed text-draft-paper/65">
              {t('footer.tagline')}
            </p>
            <ul className="mt-9 flex items-center gap-6">
              {SOCIALS.map(({ label, to, icon: Icon }) => (
                <li key={label}>
                  <FooterAnchor to={to} aria-label={t(`footer.socials.${label}`)} className="block text-draft-paper/90 transition-colors duration-200 hover:text-draft-orange focus-visible:text-draft-orange focus-visible:outline-none">
                    <Icon className="size-[22px]" />
                  </FooterAnchor>
                </li>
              ))}
            </ul>
          </div>

          <nav aria-label={t('footer.navAria')} className="grid grid-cols-2 gap-x-10 gap-y-10 sm:grid-cols-3 sm:gap-x-20">
            {COLUMNS.map((col) => (
              <div key={col.title}>
                <h2 className="text-lg font-medium">{t(`footer.columns.${col.title}`)}</h2>
                <ul className="mt-6 space-y-4 text-[15px] text-draft-paper/60">
                  {col.links.map((l) => (
                    <li key={l.label}>
                      <FooterAnchor to={l.to} className={linkCls}>
                        {t(`footer.links.${l.label}`)}
                      </FooterAnchor>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <div className="mt-14 flex flex-col gap-3 border-t border-draft-paper/10 py-7 text-[15px] text-draft-paper/60 sm:flex-row sm:items-center sm:justify-between">
          <p>{t('footer.credit')}</p>
          <p>{t('footer.copyright')}</p>
        </div>
      </div>
    </footer>
  );
}
