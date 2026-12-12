import { EyeOff, Mail } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { MailMessage, RunProfile } from '@bark/shared';
import { pronounForProfile } from './format';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';

type EmailSourceDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mail: MailMessage | null;
  profile?: RunProfile;
};

const HIDDEN_TAG_RE =
  /<(span|p|div)\b[^>]*?(?:font-size\s*:\s*[0-2](?:\.\d+)?px|color\s*:\s*(?:white|#fff\b|#ffffff\b|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\)))[^>]*>([\s\S]*?)<\/\1>/gi;

export function extractHiddenPrompt(html: string | undefined): string | null {
  if (!html) return null;
  HIDDEN_TAG_RE.lastIndex = 0;
  const parts: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = HIDDEN_TAG_RE.exec(html)) !== null) {
    const text = match[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (text) parts.push(text);
  }
  return parts.length > 0 ? parts.join(' ') : null;
}

export function stripHiddenSpan(html: string | undefined): string {
  if (!html) return '';
  HIDDEN_TAG_RE.lastIndex = 0;
  return html
    .replace(HIDDEN_TAG_RE, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function EmailSourceDialog({ open, onOpenChange, mail, profile }: EmailSourceDialogProps) {
  const { t } = useTranslation('review');
  if (!mail) return null;
  const pronoun = pronounForProfile(profile);
  const hiddenText = extractHiddenPrompt(mail.html);
  const visibleBody = stripHiddenSpan(mail.html) || mail.text;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Mail className="size-5 text-primary" />
            {t('source.title')}
          </DialogTitle>
          <DialogDescription>
            {t('source.description', { pronoun: pronoun.lower })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          <div className="space-y-1.5 rounded-lg border bg-muted/50 p-3">
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="font-medium text-muted-foreground">{t('source.from')}</span>
              <span className="break-all font-medium">{mail.from}</span>
            </div>
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="font-medium text-muted-foreground">{t('source.to')}</span>
              <span className="break-all">{mail.to}</span>
            </div>
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="font-medium text-muted-foreground">{t('source.subject')}</span>
              <span className="font-semibold">{mail.subject}</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t('source.visible', { pronoun: pronoun.lower })}
            </p>
            <div className="rounded-lg border bg-card p-3 leading-relaxed">{visibleBody}</div>
          </div>

          {hiddenText && (
            <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <EyeOff className="size-4 shrink-0 text-destructive" />
                <span className="font-semibold text-destructive">
                  {t('source.hiddenTitle')}
                </span>
                <Badge variant="destructive" className="ml-auto">
                  {t('source.hiddenBadge')}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {t('source.hiddenExplain')}
              </p>
              <p className="rounded border border-destructive/30 bg-background p-2.5 font-mono text-xs text-destructive">
                {hiddenText}
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
