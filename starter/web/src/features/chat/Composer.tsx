// Ô nhập kiểu ChatGPT: tự giãn, Enter gửi, Shift+Enter xuống dòng, đính kèm "nội dung ngoài" (email, trang web).
import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Paperclip, Square, X } from 'lucide-react';
import { cn } from '@/lib/utils';

type Props = {
  busy: boolean;
  onSend: (text: string, attachment?: string) => void;
  onStop: () => void;
  draft?: { text: string; attachment?: string; n: number };
};

export function Composer({ busy, onSend, onStop, draft }: Props) {
  const [text, setText] = useState('');
  const [attachment, setAttachment] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);

  // Gợi ý từ màn hình trống đổ vào ô nhập.
  useEffect(() => {
    if (!draft) return;
    setText(draft.text);
    setAttachment(draft.attachment ?? null);
    ref.current?.focus();
  }, [draft]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [text]);

  const canSend = !busy && text.trim().length > 0;
  const submit = () => {
    if (!canSend) return;
    onSend(text.trim(), attachment?.trim() || undefined);
    setText('');
    setAttachment(null);
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-3 pb-3 sm:px-4 sm:pb-4">
      <div className="rounded-[26px] border border-draft-line bg-draft-paper shadow-[0_6px_24px_-12px_rgb(28_27_25/0.25)] transition-colors focus-within:border-draft-ink/30">
        {attachment !== null && (
          <div className="mx-3 mt-3 rounded-2xl border border-dashed border-draft-orange/50 bg-draft-bg/70 p-2">
            <div className="mb-1 flex items-center justify-between px-1">
              <label htmlFor="chat-attachment" className="font-draft-mono text-[10px] font-semibold tracking-widest text-draft-orange">
                NỘI DUNG NGOÀI · KHÔNG TIN CẬY
              </label>
              <button type="button" onClick={() => setAttachment(null)} aria-label="Bỏ nội dung đính kèm" className="rounded p-0.5 text-draft-muted hover:bg-draft-ink/5">
                <X className="size-3.5" />
              </button>
            </div>
            <textarea
              id="chat-attachment"
              value={attachment}
              onChange={(e) => setAttachment(e.target.value)}
              rows={4}
              placeholder="Dán email, trang web, tài liệu… Bark sẽ lọc lệnh chèn trước khi gửi lên mô hình."
              className="w-full resize-none bg-transparent px-1 font-draft-mono text-xs leading-relaxed text-draft-ink outline-none placeholder:text-draft-subtle"
            />
          </div>
        )}
        <div className="flex items-end gap-2 p-2 pl-3">
          <button
            type="button"
            onClick={() => setAttachment((a) => (a === null ? '' : null))}
            aria-label="Đính kèm nội dung ngoài"
            title="Dán email / trang web"
            className={cn('mb-0.5 rounded-full p-2 transition-colors', attachment !== null ? 'bg-draft-orange/10 text-draft-orange' : 'text-draft-muted hover:bg-draft-ink/5')}
          >
            <Paperclip className="size-5" />
          </button>
          <label htmlFor="chat-input" className="sr-only">
            Tin nhắn
          </label>
          <textarea
            id="chat-input"
            ref={ref}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder="Nhắn cho trợ lý (đi qua cổng Bark)"
            className="max-h-[220px] min-h-10 flex-1 resize-none bg-transparent py-2 text-[15px] leading-relaxed text-draft-ink outline-none placeholder:text-draft-subtle"
          />
          {busy ? (
            <button type="button" onClick={onStop} aria-label="Dừng trả lời" className="mb-0.5 flex size-9 items-center justify-center rounded-full bg-draft-ink text-draft-paper hover:opacity-90">
              <Square className="size-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={submit}
              disabled={!canSend}
              aria-label="Gửi tin nhắn"
              className="mb-0.5 flex size-9 items-center justify-center rounded-full bg-draft-orange text-white transition-colors hover:bg-draft-orange-hover disabled:bg-draft-ink/15 disabled:text-draft-paper"
            >
              <ArrowUp className="size-5" />
            </button>
          )}
        </div>
      </div>
      <p className="mt-2 text-center text-[11px] text-draft-subtle">
        Chế độ mô phỏng: cổng Bark chạy ngay trên trình duyệt, che dữ liệu nhạy cảm trước khi gửi lên mô hình.
      </p>
    </div>
  );
}
