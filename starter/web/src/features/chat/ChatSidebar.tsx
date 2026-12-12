import { Link } from 'react-router';
import { ArrowLeft, LockKeyhole, MessageSquare, PanelLeftClose, SquarePen, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BarkMark } from '@/features/landing/FloatingNav';
import type { Conversation } from './store';

type Props = {
  list: Conversation[];
  activeId: string | null;
  onPick: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onClose: () => void;
};

function groupOf(ts: number) {
  const day = 86_400_000;
  const start = new Date().setHours(0, 0, 0, 0);
  if (ts >= start) return 'Hôm nay';
  if (ts >= start - day) return 'Hôm qua';
  if (ts >= start - 7 * day) return '7 ngày trước';
  return 'Cũ hơn';
}

export function ChatSidebar({ list, activeId, onPick, onNew, onDelete, onClose }: Props) {
  const sorted = [...list].sort((a, b) => b.updatedAt - a.updatedAt);
  const groups = sorted.reduce<Record<string, Conversation[]>>((acc, c) => {
    (acc[groupOf(c.updatedAt)] ??= []).push(c);
    return acc;
  }, {});

  return (
    <div className="flex h-full flex-col bg-draft-bg">
      <div className="flex items-center justify-between px-3 pt-3 pb-2">
        <Link to="/" className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-draft-orange hover:bg-draft-ink/5">
          <BarkMark className="size-4" />
          <span className="text-sm font-bold tracking-tight">bark</span>
          <span className="font-draft-mono text-[10px] text-draft-muted">chat</span>
        </Link>
        <button type="button" onClick={onClose} aria-label="Đóng thanh bên" className="rounded-lg p-2 text-draft-muted hover:bg-draft-ink/5">
          <PanelLeftClose className="size-4" />
        </button>
      </div>

      <div className="px-3">
        <button
          type="button"
          onClick={onNew}
          className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-sm font-medium text-draft-ink transition-colors hover:bg-draft-ink/5"
        >
          <SquarePen className="size-4" />
          Cuộc trò chuyện mới
        </button>
      </div>

      <nav className="mt-2 flex-1 space-y-4 overflow-y-auto px-3 pb-3" aria-label="Lịch sử trò chuyện">
        {sorted.length === 0 && (
          <p className="px-2.5 pt-2 text-xs leading-relaxed text-draft-muted">Chưa có cuộc trò chuyện nào. Các cuộc trò chuyện được lưu trên máy này.</p>
        )}
        {Object.entries(groups).map(([g, items]) => (
          <div key={g}>
            <div className="px-2.5 pb-1 font-draft-mono text-[10px] tracking-widest text-draft-subtle uppercase">{g}</div>
            <ul className="space-y-0.5">
              {items.map((c) => (
                <li key={c.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => onPick(c.id)}
                    aria-current={c.id === activeId ? 'page' : undefined}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-xl py-2 pr-9 pl-2.5 text-left text-sm transition-colors',
                      c.id === activeId ? 'bg-draft-ink/[0.07] text-draft-ink' : 'text-draft-ink/80 hover:bg-draft-ink/5',
                    )}
                  >
                    <MessageSquare className="size-3.5 shrink-0 text-draft-subtle" />
                    <span className="truncate">{c.title}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(c.id)}
                    aria-label={`Xóa cuộc trò chuyện ${c.title}`}
                    className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-lg p-1.5 text-draft-muted opacity-0 transition-opacity group-hover:opacity-100 hover:bg-draft-ink/5 hover:text-draft-orange focus-visible:opacity-100"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="space-y-1 border-t border-draft-line p-3 text-sm">
        <Link to="/runs" className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-draft-ink hover:bg-draft-ink/5">
          <LockKeyhole className="size-4 text-draft-orange" />
          Bàn khóa (duyệt hành động)
        </Link>
        <Link to="/" className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-draft-muted hover:bg-draft-ink/5">
          <ArrowLeft className="size-4" />
          Trang giới thiệu
        </Link>
      </div>
    </div>
  );
}
