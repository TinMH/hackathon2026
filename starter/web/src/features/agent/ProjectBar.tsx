// Thanh "Chạy thật trên project": chọn thư mục thật + harness, Bark chạy harness đó trong lồng cách ly.
import { useEffect, useState } from 'react';
import { FolderOpen, KeyRound, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getToken, saveToken, useHarnessList, type HarnessStatus } from './api';

const KEY = 'bark.project.v2';
// v1 lưu harness cũ (Lệnh shell thử); lên v2 thì giữ thư mục, đổi harness sang Kilo Code.
const OLD_KEY = 'bark.project.v1';

export type ProjectState = { enabled: boolean; harness: string; workspace: string; recent: string[] };

export function useProject() {
  const [state, setState] = useState<ProjectState>(() => {
    try {
      return { enabled: false, harness: 'kilo', workspace: '', recent: [], ...(localStorage.getItem(KEY) ? JSON.parse(localStorage.getItem(KEY)!) : { ...JSON.parse(localStorage.getItem(OLD_KEY) ?? '{}'), harness: 'kilo' }) };
    } catch {
      return { enabled: false, harness: 'kilo', workspace: '', recent: [] };
    }
  });
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(state)), [state]);
  const patch = (p: Partial<ProjectState>) => setState((s) => ({ ...s, ...p }));
  const remember = (ws: string) => setState((s) => ({ ...s, recent: [ws, ...s.recent.filter((x) => x !== ws)].slice(0, 6) }));
  return { project: state, patch, remember };
}

function why(h: HarnessStatus): string | null {
  if (!h.installed) return 'chưa cài trong image';
  if (!h.keyReady) return `thiếu khóa ${h.key}`;
  return null;
}

/** Lỗi khiến chưa gửi được (null = sẵn sàng). */
export function projectBlocker(p: ProjectState, token: string | null, list: HarnessStatus[] | null): string | null {
  if (!token) return 'Cần mã Bàn khóa để chạy thật.';
  if (!p.workspace.trim()) return 'Chọn thư mục project trước.';
  if (!/^(?:[a-zA-Z]:[\\/]|\/)/.test(p.workspace.trim())) return 'Đường dẫn project phải là đường dẫn đầy đủ, ví dụ C:\\du-an.';
  const h = list?.find((x) => x.id === p.harness);
  if (list && !h) return 'Chọn harness.';
  if (h && why(h)) return `${h.name} ${why(h)}.`;
  return null;
}

type Props = {
  project: ProjectState;
  patch: (p: Partial<ProjectState>) => void;
  token: string | null;
  onToken: (t: string) => void;
  list: HarnessStatus[] | null;
  error: string | null;
  onReload: () => void;
};

export function ProjectBar({ project, patch, token, onToken, list, error, onReload }: Props) {
  const [paste, setPaste] = useState('');
  const [bad, setBad] = useState(false);
  const blocker = projectBlocker(project, token, list);
  const current = list?.find((h) => h.id === project.harness);

  return (
    <div className="mx-auto w-full max-w-3xl px-3">
      <div className="rounded-xl border border-draft-line bg-draft-paper p-2.5 text-sm">
        {!token ? (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const t = saveToken(paste);
              setBad(!t);
              if (t) onToken(t);
            }}
          >
            <KeyRound className="size-4 shrink-0 text-draft-orange" />
            <label htmlFor="bark-token" className="text-draft-muted">
              Dán link Bàn khóa (do <code className="font-draft-mono text-xs">bark run</code> in ra) hoặc mã trong <code className="font-draft-mono text-xs">.bark/ui-token</code>
            </label>
            <input
              id="bark-token"
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
              className={cn('min-w-0 flex-1 rounded-lg border bg-transparent px-2 py-1 font-draft-mono text-xs outline-none focus:border-draft-ink', bad ? 'border-destructive' : 'border-draft-line')}
              placeholder="http://localhost:5173/review/…#t=…"
            />
            <button type="submit" className="rounded-full bg-draft-ink px-3 py-1 text-xs text-draft-paper">
              Lưu mã
            </button>
          </form>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <FolderOpen className="size-4 shrink-0 text-draft-orange" />
            <label htmlFor="bark-ws" className="sr-only">
              Thư mục project
            </label>
            <input
              id="bark-ws"
              list="bark-ws-recent"
              value={project.workspace}
              onChange={(e) => patch({ workspace: e.target.value })}
              placeholder="C:\du-an-cua-ban"
              spellCheck={false}
              className="min-w-40 flex-1 rounded-lg border border-draft-line bg-transparent px-2 py-1 font-draft-mono text-xs outline-none focus:border-draft-ink"
            />
            <datalist id="bark-ws-recent">
              {project.recent.map((r) => (
                <option key={r} value={r} />
              ))}
            </datalist>
            <label htmlFor="bark-harness" className="sr-only">
              Harness
            </label>
            <select
              id="bark-harness"
              value={project.harness}
              onChange={(e) => patch({ harness: e.target.value })}
              className="rounded-lg border border-draft-line bg-transparent px-2 py-1 text-xs outline-none focus:border-draft-ink"
            >
              {(list ?? [{ id: project.harness, name: 'Đang tải…' } as HarnessStatus]).map((h) => (
                <option key={h.id} value={h.id} disabled={list ? !h.installed : false}>
                  {h.name}
                  {list && why(h) ? ` (${why(h)})` : ''}
                </option>
              ))}
            </select>
            <button type="button" onClick={onReload} aria-label="Tải lại danh sách harness" className="rounded-full p-1 text-draft-muted hover:bg-draft-ink/5">
              <RefreshCw className="size-3.5" />
            </button>
          </div>
        )}
        <p className={cn('mt-1.5 text-xs', error || (token && blocker) ? 'text-destructive' : 'text-draft-muted')}>
          {error ??
            (!token
              ? 'Cần mã Bàn khóa để Bark cho trang này chạy agent trên máy bạn. Mã chỉ lưu trong tab này.'
              : blocker
              ? current && current.key && !current.keyReady && current.installed && blocker.includes(current.key)
                ? `${blocker} Thêm vào .bark/secrets.json: { "name": "${current.key}", "value": "<khóa của bạn>", "hosts": ${JSON.stringify(current.hosts)} } rồi bấm ↻.`
                : blocker
              : project.harness === 'kilo'
                ? 'Kilo Code (tài khoản của bạn trong VS Code) làm trên bản sao của project. Lệnh trong bản sao tự chạy; Bark chỉ hỏi lệnh có thể thoát bản sao hoặc gửi dữ liệu ra ngoài. File thật chỉ đổi khi bạn bấm Áp, bản cũ được sao lưu.'
                : 'Bark chép project ra bản sao, harness chạy trong lồng không mạng và chỉ cầm khóa giả. Thư mục thật không bị đụng tới.')}
        </p>
      </div>
    </div>
  );
}
