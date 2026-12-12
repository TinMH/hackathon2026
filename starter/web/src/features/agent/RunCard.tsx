// Thẻ cuối lượt chạy thật: Bark đã làm gì trên bản sao, việc nào đang giữ, mở Bàn khóa để duyệt / lấy lại.
import { Link } from 'react-router';
import { ArrowUpRight, FilePen, FilePlus2, FileX2, FolderLock, Loader2, TriangleAlert } from 'lucide-react';
import type { AgentRunInfo } from '@/features/chat/store';

function ChangeIcon({ c }: { c: string }) {
  const cls = 'size-3.5 shrink-0';
  if (c.startsWith('⚠')) return <TriangleAlert className={`${cls} text-destructive`} />;
  if (c.startsWith('Xóa')) return <FileX2 className={`${cls} text-draft-muted`} />;
  if (c.startsWith('Tạo')) return <FilePlus2 className={`${cls} text-draft-muted`} />;
  return <FilePen className={`${cls} text-draft-muted`} />;
}

export function RunCard({ run }: { run: AgentRunInfo }) {
  const folder = run.workspace.split(/[\\/]/).filter(Boolean).pop() ?? run.workspace;
  return (
    <section aria-label="Kết quả chạy trong Bark" className="animate-enter mt-3 overflow-hidden rounded-xl border border-draft-line bg-draft-paper text-sm text-draft-ink">
      <header className="flex items-center gap-2 border-b border-draft-line px-3 py-2">
        <FolderLock className="size-4 text-draft-orange" />
        <span className="min-w-0 flex-1 truncate font-draft-mono text-[11px] tracking-wide text-draft-muted">
          {run.harness.toUpperCase()} · TRONG LỒNG BARK · <span title={run.workspace}>{folder}</span>
        </span>
        {run.running && <Loader2 className="size-3.5 animate-spin text-draft-muted" aria-label="Đang chạy" />}
        {run.runId && <span className="font-draft-mono text-[10px] text-draft-subtle">{run.runId}</span>}
      </header>

      <div className="px-3 py-2.5">
        <p className="mb-1.5 font-draft-mono text-[10px] tracking-wide text-draft-subtle">ĐÃ LÀM TRÊN BẢN SAO · THƯ MỤC THẬT CHƯA BỊ ĐỤNG TỚI</p>
        {run.changes.length ? (
          <ul className="space-y-1">
            {run.changes.map((c, i) => (
              <li key={i} className="flex items-center gap-2">
                <ChangeIcon c={c} />
                <span className={c.startsWith('⚠') ? 'text-destructive' : ''}>{c.replace(/^⚠\s*/, '')}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-draft-muted">{run.running ? 'Chưa có thay đổi nào…' : 'Không có file nào thay đổi.'}</p>
        )}
      </div>

      {!run.running && (
        <footer className="flex flex-col items-start gap-2 border-t sm:flex-row sm:items-center sm:gap-3 border-draft-line px-3 py-2">
          <span className="min-w-0 flex-1 text-xs text-draft-muted">{run.summary ?? (run.code ? `Phiên dừng với mã ${run.code}.` : 'Phiên đã dừng.')}</span>
          {run.reviewPath && (
            <Link
              to={run.reviewPath}
              className="flex items-center gap-1 rounded-full bg-draft-ink px-3 py-1 text-xs text-draft-paper transition-opacity hover:opacity-85"
            >
              Mở Bàn khóa: duyệt, lấy lại <ArrowUpRight className="size-3" />
            </Link>
          )}
        </footer>
      )}
    </section>
  );
}
