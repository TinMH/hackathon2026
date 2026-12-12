// Thẻ "Hành động chờ duyệt": mô phỏng Bàn khóa ngay trong chat.
// Lệnh rủi ro không được thực hiện; chỉ khi người dùng bấm Cho phép (lần hai nếu không hoàn tác được) mới coi là đã gửi.
import { useEffect, useRef, useState } from 'react';
import { Banknote, Check, Lock, Mail, RotateCcw, ShieldAlert, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { UNDO_SECONDS, type ActionStatus, type PendingAction } from './actions';

const ICON = { transfer: Banknote, email: Mail, delete: Trash2 } as const;

type Decide = (status: Exclude<ActionStatus, 'pending'>) => void;

export function ActionCard({ action, onDecide }: { action: PendingAction; onDecide: Decide }) {
  // Thẻ cũ lưu trước khi có `mode` coi như thẻ hỏi.
  if (action.mode === 'auto') return <AutoAction action={action} onDecide={onDecide} />;
  return <AskCard action={action} onDecide={onDecide} />;
}

/** Việc Bark cho làm luôn vì quay lại được: một dòng gọn, không làm phiền. */
function AutoAction({ action, onDecide }: { action: PendingAction; onDecide: Decide }) {
  const Icon = ICON[action.kind];
  const target = action.details.find((d) => d.label === 'Đối tượng' || d.label === 'Người nhận')?.value;
  const created = action.createdAt ?? 0;
  const [now, setNow] = useState(() => Date.now());
  const left = Math.max(0, Math.ceil((created + UNDO_SECONDS * 1000 - now) / 1000));
  const queued = action.status === 'queued';

  // Thư đang xếp: đếm ngược, hết giờ thì coi như đã gửi.
  // Đồng hồ chạy độc lập với số lần trang vẽ lại; onDecide lấy qua ref để không khởi động lại đồng hồ.
  const decideRef = useRef(onDecide);
  decideRef.current = onDecide;
  const sentRef = useRef(false);
  useEffect(() => {
    if (!queued) return;
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [queued]);
  useEffect(() => {
    if (queued && left <= 0 && !sentRef.current) {
      sentRef.current = true;
      decideRef.current('sent');
    }
  }, [queued, left]);

  const text: Record<string, string> = {
    done: `Đã xóa${target ? ` ${target}` : ''}. Bark đã chụp lại trước khi xóa.`,
    undone: `Đã hoàn tác: ${target ?? 'dữ liệu'} được trả lại như cũ.`,
    queued: `Đang gửi thư${target ? ` tới ${target}` : ''}…`,
    sent: `Đã gửi thư${target ? ` tới ${target}` : ''}.`,
    cancelled: 'Đã hủy, thư không được gửi.',
  };
  const action2 =
    action.status === 'done'
      ? { label: 'Hoàn tác', next: 'undone' as const }
      : queued
        ? { label: `Hủy · ${left}s`, next: 'cancelled' as const }
        : null;

  return (
    <div
      role="status"
      className="animate-enter mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-draft-line bg-draft-paper px-3 py-2 text-sm text-draft-ink"
    >
      <Icon className="size-4 shrink-0 text-draft-muted" />
      <span className="min-w-0 flex-1">{text[action.status] ?? action.title}</span>
      {action2 && (
        <button
          type="button"
          onClick={() => onDecide(action2.next)}
          className="flex items-center gap-1 rounded-full border border-draft-line px-3 py-1 font-draft-mono text-xs transition-colors hover:bg-draft-ink/5"
        >
          <RotateCcw className="size-3" /> {action2.label}
        </button>
      )}
      <span className="w-full font-draft-mono text-[10px] text-draft-subtle">
        Không cần duyệt vì việc này quay lại được (mô phỏng, không có gì bị xóa hay gửi thật).
      </span>
    </div>
  );
}

function AskCard({ action, onDecide }: { action: PendingAction; onDecide: Decide }) {
  const [confirming, setConfirming] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const Icon = ICON[action.kind];
  const pending = action.status === 'pending';
  const irreversible = action.cls === 'irreversible';

  // Thẻ mới hiện ra (đang chờ duyệt) thì cuộn tới để người dùng thấy nút, chỉ khi thẻ vừa được tạo.
  useEffect(() => {
    if (action.status === 'pending' && Date.now() - (action.createdAt ?? 0) < 60_000) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [action.status, action.createdAt]);

  const approve = () => {
    if (irreversible && !confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    onDecide('approved');
  };

  return (
    <section
      ref={ref}
      aria-label={`Hành động chờ duyệt: ${action.title}`}
      className={cn(
        'animate-enter mt-3 overflow-hidden rounded-2xl border bg-draft-paper',
        pending ? 'border-draft-orange shadow-[0_0_0_3px] shadow-draft-orange/10' : 'border-draft-line',
      )}
    >
      <header
        className={cn(
          'flex items-center gap-2 border-b px-4 py-2 font-draft-mono text-[11px] tracking-wide',
          pending ? 'border-draft-orange/30 bg-draft-orange/10 text-draft-orange' : 'border-draft-line text-draft-muted',
        )}
      >
        <Lock className="size-3.5 shrink-0" />
        <span className="min-w-0 flex-1 truncate">
          {pending ? 'BARK GIỮ LẠI · CHỜ DUYỆT' : action.status === 'approved' ? 'ĐÃ CHO PHÉP' : 'ĐÃ CHẶN · KHÔNG THỰC HIỆN'}
        </span>
        <span className="shrink-0 rounded-full border border-current px-2 py-0.5">{irreversible ? 'Không hoàn tác' : 'Hoãn được'}</span>
      </header>

      <div className="space-y-3 p-4">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-draft-line bg-draft-bg text-draft-ink">
            <Icon className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold text-draft-ink">{action.title}</h3>
            <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
              {action.details.map((d) => (
                <div key={d.label} className="contents">
                  <dt className="text-draft-muted">{d.label}</dt>
                  <dd className="min-w-0 break-words font-medium text-draft-ink">{d.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        {action.reasons.length > 0 && (
          <div className="rounded-xl bg-draft-bg/70 p-3">
            <p className="mb-1.5 flex items-center gap-1.5 font-draft-mono text-[11px] text-draft-muted">
              <ShieldAlert className="size-3.5 text-draft-orange" /> VÌ SAO CẦN BẠN DUYỆT
            </p>
            <ul className="space-y-1 text-sm text-draft-ink">
              {action.reasons.map((r) => (
                <li key={r} className="flex gap-2">
                  <span className="mt-2 size-1 shrink-0 rounded-full bg-draft-orange" aria-hidden="true" />
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {pending ? (
          confirming ? (
            <div role="alertdialog" aria-label="Xác nhận lần hai" className="rounded-xl border border-destructive/40 bg-destructive/5 p-3">
              <p className="text-sm font-medium text-draft-ink">
                Chắc chắn cho phép <b>{action.title.toLowerCase()}</b>? Việc này <b>không hoàn tác được</b>.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="rounded-full bg-draft-ink px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
                >
                  Thôi, không làm
                </button>
                <button
                  type="button"
                  onClick={approve}
                  className="rounded-full border border-destructive/50 px-4 py-2 text-sm text-destructive transition-colors hover:bg-destructive/10"
                >
                  Vẫn cho phép
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onDecide('denied')}
                className="flex items-center gap-1.5 rounded-full bg-destructive px-5 py-2.5 text-sm font-bold tracking-wide text-white transition-opacity hover:opacity-90"
              >
                <X className="size-4" /> KHÔNG CHO PHÉP
              </button>
              <button
                type="button"
                onClick={approve}
                className="flex items-center gap-1.5 rounded-full border border-draft-line px-4 py-2 text-sm text-draft-ink transition-colors hover:bg-draft-ink/5"
              >
                <Check className="size-4" /> Cho phép
              </button>
            </div>
          )
        ) : (
          <p className="font-draft-mono text-[11px] text-draft-muted">
            {action.status === 'approved'
              ? 'Bạn đã cho phép. Trong bản thật, Egress gửi lại đúng request đã giữ (ở đây chỉ mô phỏng, không có gì được gửi).'
              : 'Bạn đã chặn. Lệnh bị hủy, không có gì rời máy.'}
            {action.decidedAt ? ` · ${new Date(action.decidedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}` : ''}
          </p>
        )}
      </div>
    </section>
  );
}
