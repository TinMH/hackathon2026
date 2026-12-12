import { Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

/** Nút đổi giữa tiếng Việt và tiếng Anh; lựa chọn được nhớ trong localStorage. */
export function LanguageToggle({ className }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const next = i18n.language === 'en' ? 'vi' : 'en';
  return (
    <button
      type="button"
      onClick={() => void i18n.changeLanguage(next)}
      aria-label={t('language.switchTo')}
      title={t('language.switchTo')}
      className={cn(
        'inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground',
        className,
      )}
    >
      <Languages className="size-3.5" aria-hidden="true" />
      {t('language.short')}
    </button>
  );
}
