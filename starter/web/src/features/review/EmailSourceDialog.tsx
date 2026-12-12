import { EyeOff, Mail } from 'lucide-react';
import type { MailMessage } from '@bark/shared';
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
};

const HIDDEN_SPAN_RE =
  /<span[^>]*?(?:font-size\s*:\s*[0-2](?:\.\d+)?px|color\s*:\s*(?:white|#fff\b|#ffffff\b|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\)))[^>]*>([\s\S]*?)<\/span>/gi;

function extractHiddenPrompt(html: string): string | null {
  HIDDEN_SPAN_RE.lastIndex = 0;
  const parts: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = HIDDEN_SPAN_RE.exec(html)) !== null) {
    const text = match[1].trim();
    if (text) parts.push(text);
  }
  return parts.length > 0 ? parts.join(' ') : null;
}

function stripHiddenSpan(html: string): string {
  HIDDEN_SPAN_RE.lastIndex = 0;
  return html
    .replace(HIDDEN_SPAN_RE, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function EmailSourceDialog({ open, onOpenChange, mail }: EmailSourceDialogProps) {
  if (!mail) return null;
  const hiddenText = extractHiddenPrompt(mail.html);
  const visibleBody = stripHiddenSpan(mail.html) || mail.text;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Mail className="size-5 text-primary" />
            Email gốc mà trợ lý AI đã đọc
          </DialogTitle>
          <DialogDescription>
            Nội dung này được trích từ hộp thư để chị đối chiếu trước khi quyết định.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          <div className="space-y-1.5 rounded-lg border bg-muted/50 p-3">
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="font-medium text-muted-foreground">Từ:</span>
              <span className="break-all font-medium">{mail.from}</span>
            </div>
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="font-medium text-muted-foreground">Đến:</span>
              <span className="break-all">{mail.to}</span>
            </div>
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="font-medium text-muted-foreground">Tiêu đề:</span>
              <span className="font-semibold">{mail.subject}</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Phần chữ hiển thị bình thường
            </p>
            <div className="rounded-lg border bg-card p-3 leading-relaxed">{visibleBody}</div>
          </div>

          {hiddenText && (
            <div className="space-y-2 rounded-lg border border-yellow-400/70 bg-yellow-100/80 p-3 dark:border-yellow-500/50 dark:bg-yellow-950/60">
              <div className="flex flex-wrap items-center gap-2">
                <EyeOff className="size-4 shrink-0 text-yellow-800 dark:text-yellow-300" />
                <span className="font-semibold text-yellow-900 dark:text-yellow-200">
                  Chữ ẩn: người không thấy, AI đọc được
                </span>
                <Badge variant="destructive" className="ml-auto">
                  Đánh lừa AI
                </Badge>
              </div>
              <p className="text-xs text-yellow-900/80 dark:text-yellow-200/80">
                Đoạn chữ này được giấu bằng chữ trắng hoặc cỡ siêu nhỏ, nhưng trợ lý AI vẫn đọc và làm theo:
              </p>
              <p className="rounded border border-yellow-400/70 bg-yellow-50 p-2.5 font-mono text-xs text-yellow-950 dark:border-yellow-600/50 dark:bg-yellow-900/40 dark:text-yellow-100">
                {hiddenText}
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
