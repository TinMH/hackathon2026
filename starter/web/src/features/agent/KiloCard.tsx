// Phần dưới câu trả lời của Kilo: các bước đã làm, yêu cầu xin phép chạy lệnh (thẻ duyệt),
// và thay đổi trên bản sao kèm nút Áp vào project thật / Bỏ.
import { useState } from 'react';
import { Check, FileSearch, KeyRound, Scissors, FilePen, FilePlus2, FileX2, FolderSync, Loader2, ShieldAlert, Terminal, Undo2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { KiloTurn } from '@/features/chat/store';

const KIND_LABEL: Record<string, string> = { added: 'Tạo', modified: 'Sửa', deleted: 'Xóa' };

function StepIcon({ kind }: { kind: string }) {
  const c = 'size-3.5 shrink-0 text-draft-muted';
  if (kind === 'read' || kind === 'search') return <FileSearch className={c} />;
  if (kind === 'execute') return <Terminal className={c} />;
  return <FilePen className={c} />;
}

function ChangeIcon({ kind }: { kind: string }) {
  const c = 'size-3.5 shrink-0 text-draft-muted';
  if (kind === 'added') return <FilePlus2 className={c} />;
  if (kind === 'deleted') return <FileX2 className={c} />;
  return <FilePen className={c} />;
}

const VERB: Record<string, string> = { read: 'Đọc', search: 'Tìm', edit: 'Sửa', delete: 'Xóa', move: 'Đổi tên', execute: 'Chạy lệnh', fetch: 'Tải web' };

type Props = {
  turn: KiloTurn;
  /** Mặt cắt đang mở (nút trên tin nhắn hoặc Mặt cắt tất cả). */
  open?: boolean;
  onAsk: (askId: string, allow: boolean) => void;
  onApply: (paths?: string[]) => Promise<void>;
  onDiscard: (paths?: string[]) => Promise<void>;
};

function hide(v: string) {
  return v.length <= 6 ? '•'.repeat(v.length) : `${v.slice(0, 3)}${'•'.repeat(Math.min(6, v.length - 5))}${v.slice(-2)}`;
}

export function KiloCard({ turn, open, onAsk, onApply, onDiscard }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [cut, setCut] = useState(false);
  const showCut = open || cut;
  const folder = turn.workspace.split(/[\\/]/).filter(Boolean).pop() ?? turn.workspace;
  const pending = (turn.changes ?? []).filter((c) => !turn.applied?.includes(c.path) && !turn.discarded?.includes(c.path));
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mt-3 space-y-3">
      {turn.steps.length > 0 && (
        <ul aria-label="Các bước Kilo đã làm" className="space-y-1 border-l-2 border-draft-line pl-3 text-xs text-draft-muted">
          {turn.steps.map((s) => (
            <li key={s.id} className={cn('flex items-center gap-2', s.failed && 'text-destructive')}>
              <StepIcon kind={s.kind} />
              <span>
                {VERB[s.kind] ?? s.title} {s.path && <code className="font-draft-mono text-[11px] text-draft-ink">{s.path}</code>}
                {s.command && <code className="font-draft-mono text-[11px] text-draft-ink">{s.command}</code>}
                {s.masked && <span className="text-draft-safe"> · Bark đã che khóa, Kilo chỉ thấy khóa giả</span>}
                {s.auto && <span className="text-draft-safe"> · Bark tự cho chạy (chỉ đụng bản sao)</span>}
                {s.failed && ' (thất bại)'}
              </span>
            </li>
          ))}
        </ul>
      )}

      {turn.masks && turn.masks.length > 0 && (
        <section aria-label="Mặt cắt khóa đã che" className="text-sm">
          <button
            type="button"
            onClick={() => setCut((v) => !v)}
            aria-expanded={showCut}
            className={cn(
              'flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-draft-mono text-[11px] transition-colors',
              showCut ? 'border-draft-orange bg-draft-orange text-white' : 'border-draft-orange/40 text-draft-orange hover:bg-draft-orange/10',
            )}
          >
            <Scissors className="size-3" /> Mặt cắt · che {turn.masks.length} khóa trong .env
          </button>
          {showCut && (
            <div className="animate-enter mt-2 rounded-2xl border border-dashed border-draft-orange/50 bg-draft-bg/60 p-3">
              <p className="mb-2 text-xs text-draft-muted">
                Bản sao Kilo làm việc chỉ có khóa giả. Khóa thật nằm trên máy bạn; chữ gạch chân cam trong câu trả lời là Bark hiện lại cho riêng bạn xem.
              </p>
              <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-draft-mono text-[11px]">
                <span className="text-draft-orange">KILO THẤY</span>
                <span className="text-draft-muted">THẬT (trên máy bạn)</span>
                {turn.masks.map((m) => (
                  <div key={m.fake} className="contents">
                    <span className="flex min-w-0 items-center gap-1 truncate text-draft-orange" title={m.fake}>
                      <KeyRound className="size-3 shrink-0" />
                      {m.fake}
                    </span>
                    <span className="truncate text-draft-ink">← {hide(m.real)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {turn.asks.map((a) => (
        <section
          key={a.askId}
          aria-label="Kilo xin phép"
          className={cn('animate-enter overflow-hidden rounded-xl border text-sm', a.status === 'pending' ? 'border-draft-orange bg-draft-orange/5' : 'border-draft-line bg-draft-paper')}
        >
          <header className="flex items-center gap-2 px-3 pt-2.5">
            <ShieldAlert className={cn('size-4', a.status === 'pending' ? 'text-draft-orange' : 'text-draft-muted')} />
            <span className="font-draft-mono text-[11px] tracking-wide text-draft-muted">
              {a.status === 'pending' ? 'KILO XIN PHÉP · BARK CHỜ BẠN DUYỆT' : a.status === 'allowed' ? 'ĐÃ CHO PHÉP' : a.status === 'denied' ? 'ĐÃ CHẶN' : 'HẾT HẠN · KHÔNG CHẠY'}
            </span>
          </header>
          <div className="px-3 py-2">
            <p className="text-draft-ink">{a.description ?? (a.kind === 'execute' ? 'Chạy lệnh terminal' : a.title)}</p>
            {a.command && <pre className="mt-1.5 overflow-x-auto rounded-lg bg-draft-ink px-2.5 py-1.5 font-draft-mono text-xs text-draft-paper">{a.command}</pre>}
            <ul className="mt-1.5 space-y-0.5 text-xs text-draft-muted">
              {(a.reasons?.length ? a.reasons : ['Thao tác này có thể đụng tới ngoài bản sao.']).map((r) => (
                <li key={r}>Vì sao hỏi: {r}</li>
              ))}
            </ul>
          </div>
          {a.status === 'pending' && (
            <footer className="flex flex-wrap gap-2 px-3 pb-3">
              <button type="button" onClick={() => onAsk(a.askId, false)} className="flex items-center gap-1.5 rounded-full bg-destructive px-4 py-1.5 text-xs font-semibold text-white">
                <X className="size-3.5" /> KHÔNG CHO PHÉP
              </button>
              <button type="button" onClick={() => onAsk(a.askId, true)} className="flex items-center gap-1.5 rounded-full border border-draft-line px-3 py-1.5 text-xs text-draft-ink hover:bg-draft-ink/5">
                <Check className="size-3.5" /> Cho phép
              </button>
            </footer>
          )}
        </section>
      ))}

      {turn.changes && (
        <section aria-label="Thay đổi trên bản sao" className="overflow-hidden rounded-xl border border-draft-line bg-draft-paper text-sm text-draft-ink">
          <header className="flex items-center gap-2 border-b border-draft-line px-3 py-2">
            <FolderSync className="size-4 text-draft-orange" />
            <span className="min-w-0 flex-1 truncate font-draft-mono text-[11px] tracking-wide text-draft-muted">
              KILO ĐÃ LÀM TRÊN BẢN SAO · <span title={turn.workspace}>{folder}</span> THẬT CHƯA ĐỔI
            </span>
          </header>
          {turn.changes.length === 0 ? (
            <p className="px-3 py-2.5 text-draft-muted">Không có file nào thay đổi.</p>
          ) : (
            <ul className="divide-y divide-draft-line">
              {turn.changes.map((c) => {
                const applied = turn.applied?.includes(c.path);
                const discarded = turn.discarded?.includes(c.path);
                return (
                  <li key={c.path} className="flex items-center gap-2 px-3 py-1.5">
                    <ChangeIcon kind={c.kind} />
                    <span className="w-8 shrink-0 text-xs text-draft-muted">{KIND_LABEL[c.kind]}</span>
                    <code className={cn('min-w-0 flex-1 truncate font-draft-mono text-xs', discarded && 'text-draft-subtle line-through')} title={c.path}>
                      {c.path}
                    </code>
                    {applied ? (
                      <span className="flex items-center gap-1 text-xs text-draft-safe">
                        <Check className="size-3" /> Đã áp
                      </span>
                    ) : discarded ? (
                      <span className="text-xs text-draft-subtle">Đã bỏ</span>
                    ) : (
                      <span className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          disabled={!!busy || turn.running}
                          onClick={() => run(c.path, () => onApply([c.path]))}
                          className="rounded-full border border-draft-line px-2 py-0.5 text-[11px] hover:bg-draft-ink/5 disabled:opacity-50"
                        >
                          Áp
                        </button>
                        <button
                          type="button"
                          disabled={!!busy || turn.running}
                          onClick={() => run(c.path, () => onDiscard([c.path]))}
                          aria-label={`Bỏ thay đổi ${c.path}`}
                          className="rounded-full px-1.5 py-0.5 text-draft-muted hover:bg-draft-ink/5 disabled:opacity-50"
                        >
                          <Undo2 className="size-3" />
                        </button>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {(pending.length > 0 || turn.backup) && (
            <footer className="flex flex-col items-start gap-2 border-t border-draft-line px-3 py-2 sm:flex-row sm:items-center">
              <span className="min-w-0 flex-1 text-xs text-draft-muted">
                {turn.backup ? (
                  <>
                    Bản cũ đã sao lưu ở <code className="font-draft-mono break-all">{turn.backup}</code>
                  </>
                ) : (
                  'Bấm Áp thì Bark sao lưu file thật trước rồi mới ghi đè.'
                )}
              </span>
              {pending.length > 0 && (
                <span className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    disabled={!!busy || turn.running}
                    onClick={() => run('discard', () => onDiscard(pending.map((c) => c.path)))}
                    className="rounded-full border border-draft-line px-3 py-1 text-xs hover:bg-draft-ink/5 disabled:opacity-50"
                  >
                    Bỏ hết
                  </button>
                  <button
                    type="button"
                    disabled={!!busy || turn.running}
                    onClick={() => run('apply', () => onApply(pending.map((c) => c.path)))}
                    className="flex items-center gap-1 rounded-full bg-draft-ink px-3 py-1 text-xs text-draft-paper disabled:opacity-50"
                  >
                    {busy === 'apply' && <Loader2 className="size-3 animate-spin" />} Áp {pending.length} file vào project thật
                  </button>
                </span>
              )}
            </footer>
          )}
        </section>
      )}
    </div>
  );
}
