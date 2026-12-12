// Tin nhắn kiểu ChatGPT, kèm "mặt cắt": bấm để thấy cổng Bark đã che/gỡ gì trước khi tới mô hình.
import { Fragment, useState, type ReactNode, type ComponentProps } from 'react';
import { Check, ChevronRight, Copy, FileText, RotateCcw, Scissors } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { BarkMark } from '@/features/landing/FloatingNav';
import { LABEL_RE, restore, type Vault } from './gateway';
import type { AssistantMsg, UserMsg } from './store';
import { RunCard } from '@/features/agent/RunCard';
import { KiloCard } from '@/features/agent/KiloCard';
import { ActionCard } from './ActionCard';
import type { ActionStatus } from './actions';

const FAKE_RE = /bark_fake_[A-Za-z0-9_]+/;
const TOKEN_RE = new RegExp(String.raw`(\*\*[^*]+\*\*|\x60[^\x60]+\x60|${LABEL_RE.source}|${FAKE_RE.source}|\[Bark đã gỡ đoạn nghi là lệnh chèn\])`, 'g');

function mask(v: string) {
  return v.length <= 6 ? '•'.repeat(v.length) : `${v.slice(0, 3)}${'•'.repeat(Math.min(6, v.length - 5))}${v.slice(-2)}`;
}

/** Hiển thị văn bản: **đậm**, `mã`, nhãn ⟦…⟧ (thô hoặc đã hoàn nguyên), dòng "đã gỡ". */
function Inline({ text, vault, raw }: { text: string; vault?: Vault; raw?: boolean }) {
  return (
    <>
      {text.split(TOKEN_RE).map((t, i) => {
        if (!t) return null;
        if (t.startsWith('**') && t.endsWith('**')) return <strong key={i} className="font-semibold">{t.slice(2, -2)}</strong>;
        if (t.startsWith('`') && t.endsWith('`') && vault && FAKE_RE.test(t))
          return <Inline key={i} text={t.slice(1, -1)} vault={vault} raw={raw} />;
        if (t.startsWith('`') && t.endsWith('`'))
          return (
            <code key={i} className="rounded bg-draft-ink/[0.06] px-1 py-0.5 font-draft-mono text-[0.85em]">
              {t.slice(1, -1)}
            </code>
          );
        if (t.startsWith('[Bark đã gỡ'))
          return (
            <span key={i} className="rounded bg-draft-ink px-1.5 py-0.5 font-draft-mono text-[0.8em] text-draft-paper">
              ✂ {t.slice(1, -1)}
            </span>
          );
        if (t.startsWith('⟦') || t.startsWith('bark_fake_')) {
          if (raw || !vault?.[t])
            return (
              <span key={i} className="rounded bg-draft-orange/15 px-1 font-draft-mono text-[0.9em] text-draft-orange">
                {t}
              </span>
            );
          return (
            <span key={i} title={`Bark hoàn nguyên từ ${t}`} className="underline decoration-draft-orange decoration-dotted underline-offset-4">
              {vault[t]}
            </span>
          );
        }
        return <Fragment key={i}>{t}</Fragment>;
      })}
    </>
  );
}

/** Đoạn văn + gạch đầu dòng đơn giản. */
export function RichText({ text, vault, raw }: { text: string; vault?: Vault; raw?: boolean }) {
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (!bullets.length) return;
    blocks.push(
      <ul key={`ul${blocks.length}`} className="my-2 list-disc space-y-1 pl-5 marker:text-draft-orange">
        {bullets.map((b, i) => (
          <li key={i}>
            <Inline text={b} vault={vault} raw={raw} />
          </li>
        ))}
      </ul>,
    );
    bullets = [];
  };
  text.split('\n').forEach((line, i) => {
    if (line.startsWith('- ')) return void bullets.push(line.slice(2));
    flush();
    if (line.trim())
      blocks.push(
        <p key={i} className="my-1.5">
          <Inline text={line} vault={vault} raw={raw} />
        </p>,
      );
  });
  flush();
  return <>{blocks}</>;
}

/** Tô các giá trị nhạy cảm ngay trong lời người dùng gõ. */
function HighlightValues({ text, values }: { text: string; values: string[] }) {
  if (!values.length) return <>{text}</>;
  const re = new RegExp(`(${values.map((v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g');
  return (
    <>
      {text.split(re).map((t, i) =>
        values.includes(t) ? (
          <mark key={i} className="rounded bg-draft-orange/15 px-0.5 text-draft-ink">
            {t}
          </mark>
        ) : (
          <Fragment key={i}>{t}</Fragment>
        ),
      )}
    </>
  );
}

function TornEdge({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 py-1.5 text-draft-orange" aria-hidden="true">
      <Scissors className="size-3.5 -rotate-90" />
      <span className="h-px flex-1 border-t border-dashed border-draft-orange" />
      <span className="font-draft-mono text-[10px] tracking-widest">{label}</span>
    </div>
  );
}

function CutPanel({ title, accent, children }: { title: string; accent?: boolean; children: ReactNode }) {
  return (
    <div className={cn('relative overflow-hidden rounded-xl border pl-3', accent ? 'border-draft-orange/40 bg-draft-paper' : 'border-draft-line bg-draft-paper')}>
      <span className={cn('absolute inset-y-0 left-0 w-2 border-r', accent ? 'hatch-orange border-draft-orange/40' : 'hatch border-draft-line')} aria-hidden="true" />
      <div className={cn('px-3 pt-2 font-draft-mono text-[10px] font-semibold tracking-widest', accent ? 'text-draft-orange' : 'text-draft-muted')}>{title}</div>
      <div className="max-h-72 overflow-y-auto px-3 pt-1 pb-3 font-draft-mono text-[12px] leading-relaxed break-words whitespace-pre-wrap text-draft-ink">{children}</div>
    </div>
  );
}

export function UserMessage({ msg, open, onToggle }: { msg: UserMsg; open: boolean; onToggle: () => void }) {
  const g = msg.gateway;
  const values = g.findings.map((f) => f.value);
  const total = g.findings.length + g.removed.length + (g.invisible ? 1 : 0);
  const summary = [g.findings.length && `che ${g.findings.length}`, g.removed.length && `gỡ ${g.removed.length}`, g.invisible && `${g.invisible} ký tự ẩn`].filter(Boolean).join(' · ');

  return (
    <div className="animate-enter flex flex-col items-end gap-1.5">
      {msg.attachment && (
        <div className="flex max-w-[85%] items-center gap-2 rounded-xl border border-draft-line bg-draft-paper px-3 py-2 text-xs text-draft-muted sm:max-w-[70%]">
          <FileText className="size-4 shrink-0 text-draft-orange" />
          <span className="line-clamp-1">{msg.attachment.split('\n')[0]}</span>
          <span className="shrink-0 rounded bg-draft-ink/[0.06] px-1.5 py-0.5 font-draft-mono text-[10px]">nội dung ngoài</span>
        </div>
      )}
      <div className="max-w-[85%] rounded-3xl bg-draft-ink/[0.06] px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap text-draft-ink sm:max-w-[70%]">{msg.text}</div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={cn(
          'flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-draft-mono text-[11px] transition-colors',
          open ? 'border-draft-orange bg-draft-orange text-white' : total ? 'border-draft-orange/40 text-draft-orange hover:bg-draft-orange/10' : 'border-draft-line text-draft-muted hover:bg-draft-ink/5',
        )}
      >
        <Scissors className="size-3" />
        Mặt cắt{summary ? ` · ${summary}` : ' · sạch'}
      </button>

      {open && (
        <div className="animate-enter w-full max-w-2xl rounded-2xl border border-dashed border-draft-orange/50 bg-draft-bg/60 p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <CutPanel title="BẠN GỬI">
              <HighlightValues text={msg.text} values={values} />
              {msg.attachment && (
                <>
                  {'\n\n'}
                  <span className="text-draft-muted">── nội dung ngoài ──{'\n'}</span>
                  <HighlightValues text={msg.attachment} values={values} />
                </>
              )}
            </CutPanel>
            <div className="sm:hidden">
              <TornEdge label="CẮT TẠI CỔNG BARK" />
            </div>
            <CutPanel title="MÔ HÌNH NHẬN" accent>
              <RichText text={g.modelText} raw />
            </CutPanel>
          </div>
          <div className="mt-3 space-y-2 font-draft-mono text-[11px]">
            {g.findings.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {g.findings.map((f) => (
                  <span key={f.placeholder} className="rounded-md border border-draft-line bg-draft-paper px-2 py-1 text-draft-ink">
                    <span className="text-draft-orange">{f.placeholder}</span> ← {mask(f.value)}
                  </span>
                ))}
              </div>
            )}
            {g.removed.map((r, i) => (
              <div key={i} className="rounded-md border border-draft-ink/20 bg-draft-paper px-2 py-1.5">
                <span className="mr-2 rounded bg-draft-ink px-1.5 py-0.5 text-draft-paper">ĐÃ GỠ</span>
                <span className="text-draft-muted line-through decoration-draft-orange">{r.line}</span>
                <div className="mt-1 text-draft-orange">Lý do: {r.reasons.join(', ')}</div>
              </div>
            ))}
            {g.invisible > 0 && <div className="text-draft-muted">Đã bỏ {g.invisible} ký tự ẩn (zero-width).</div>}
            {total === 0 && <div className="text-draft-muted">Không có gì cần che hay gỡ: tin nhắn đi qua nguyên vẹn.</div>}
          </div>
          {msg.harness && (
            <details className="group mt-3 rounded-xl border border-draft-line bg-draft-paper">
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 font-draft-mono text-[11px] text-draft-ink">
                <ChevronRight className="size-3.5 text-draft-muted transition-transform group-open:rotate-90" aria-hidden="true" />
                SYSTEM PROMPT
                <span className="text-draft-muted">
                  soul.md · {msg.harness.skills} skill · {msg.harness.mcp} MCP · ~{Math.ceil(msg.harness.system.length / 4)} token
                </span>
                {msg.harness.removed > 0 && <span className="text-draft-orange">gỡ {msg.harness.removed} dòng trong skill</span>}
                {msg.harness.masked > 0 && <span className="text-draft-orange">che {msg.harness.masked}</span>}
              </summary>
              <div className="max-h-72 overflow-y-auto border-t border-dashed border-draft-line px-3 py-2 font-draft-mono text-[11px] leading-relaxed whitespace-pre-wrap text-draft-ink">
                <RichText text={msg.harness.system} raw />
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

export function AssistantMessage({
  msg,
  vault,
  open,
  onToggle,
  onRetry,
  onDecide,
  kilo,
  isLast,
}: {
  msg: AssistantMsg;
  vault: Vault;
  open: boolean;
  onToggle: () => void;
  onRetry: () => void;
  onDecide: (status: Exclude<ActionStatus, 'pending'>) => void;
  kilo?: Omit<ComponentProps<typeof KiloCard>, 'turn'>;
  isLast: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const labels = new Set(msg.raw.match(LABEL_RE) ?? []).size;
  const thinking = !msg.done && !msg.raw;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(restore(msg.raw, vault).replace(/\*\*/g, ''));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Không sao chép được, hãy chọn chữ và sao chép tay.');
    }
  };

  return (
    <div className="animate-enter flex gap-3 sm:gap-4">
      <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border border-draft-line bg-draft-paper text-draft-orange">
        <BarkMark className="size-3.5" />
      </div>
      <div className="min-w-0 flex-1">
        {thinking ? (
          <div className="flex items-center gap-2 py-1.5 font-draft-mono text-xs text-draft-muted">
            <span className="flex gap-1" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <span key={i} className="size-1.5 animate-bounce rounded-full bg-draft-orange" style={{ animationDelay: `${i * 120}ms` }} />
              ))}
            </span>
            Đang qua cổng Bark…
          </div>
        ) : (
          <div className="text-[15px] leading-relaxed text-draft-ink">
            <RichText text={msg.raw} vault={vault} />
            {!msg.done && <span className="animate-blink ml-0.5 inline-block h-4 w-2 translate-y-0.5 bg-draft-ink" aria-hidden="true" />}
          </div>
        )}

        {msg.done && msg.action && <ActionCard action={msg.action} onDecide={onDecide} />}
        {msg.run && <RunCard run={msg.run} />}
        {msg.kilo && kilo && <KiloCard turn={msg.kilo} open={open} {...kilo} />}

        {msg.done && msg.raw && (
          <div className="mt-1 flex flex-wrap items-center gap-1 text-draft-muted">
            <IconBtn label={copied ? 'Đã sao chép' : 'Sao chép'} onClick={copy}>
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
            </IconBtn>
            {isLast && (
              <IconBtn label="Trả lời lại" onClick={onRetry}>
                <RotateCcw className="size-4" />
              </IconBtn>
            )}
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={open}
              className={cn(
                'ml-1 flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-draft-mono text-[11px] transition-colors',
                open ? 'border-draft-orange bg-draft-orange text-white' : 'border-draft-line hover:bg-draft-ink/5',
              )}
            >
              <Scissors className="size-3" />
              Bản thô · {labels ? `hoàn nguyên ${labels} nhãn` : 'không có nhãn'}
            </button>
            <span className="ml-1 font-draft-mono text-[10px] text-draft-subtle">{msg.model ?? 'mô phỏng'}</span>
          </div>
        )}

        {open && msg.done && (
          <div className="animate-enter mt-2 rounded-2xl border border-dashed border-draft-orange/50 bg-draft-bg/60 p-3">
            <CutPanel title="MÔ HÌNH TRẢ VỀ (THÔ, CÒN NHÃN)" accent>
              <RichText text={msg.raw} raw />
            </CutPanel>
            <p className="mt-2 font-draft-mono text-[11px] text-draft-muted">
              Mô hình chỉ biết nhãn. Bark đổi nhãn về giá trị thật ngay trên máy bạn, trước khi hiện câu trả lời.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="rounded-lg p-1.5 transition-colors hover:bg-draft-ink/5 hover:text-draft-ink">
      {children}
    </button>
  );
}
