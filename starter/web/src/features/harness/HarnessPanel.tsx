// Ngăn kéo cấu hình harness: soul.md · Skill · MCP · Model · API · Xem trước (system prompt mô hình nhận).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown, DownloadCloud, Eye, EyeOff, FileUp, Plus, RotateCcw, Search, ShieldCheck, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { HARNESSES, allProviders, baseUrlOf, getProvider, keyOf, modelsOf, providersOf } from './catalog';
import { RISK, classifyMcp, parseMcpJson, parseSkill, scanSkill, type RiskClass } from './compile';
import { DEFAULT_SOUL } from './defaults';
import { ModelError, fetchModels, streamModel } from './providers';
import type { Effort, Harness, ProviderDef } from './types';

export type HarnessTab = 'soul' | 'skill' | 'mcp' | 'model' | 'api';

type Patch = <K extends keyof Harness>(key: K, value: Harness[K] | ((prev: Harness[K]) => Harness[K])) => void;

type Props = { harness: Harness; patch: Patch; onReset: () => void; tab: HarnessTab; onTab: (t: HarnessTab) => void; onClose: () => void };

export function HarnessPanel({ harness, patch, onReset, tab, onTab, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const tabs: { id: HarnessTab; label: string; count?: number }[] = [
    { id: 'soul', label: 'soul.md' },
    { id: 'skill', label: 'Skill', count: harness.skills.filter((s) => s.enabled).length },
    { id: 'mcp', label: 'MCP', count: harness.mcp.filter((s) => s.enabled).length },
    { id: 'model', label: 'Model' },
    { id: 'api', label: 'API' },
  ];

  return (
    <>
      <div className="fixed inset-0 z-40 bg-draft-ink/30" onClick={onClose} aria-hidden="true" />
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Cấu hình harness"
        className="animate-enter fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-draft-line bg-draft-paper shadow-2xl sm:w-[520px]"
      >
        <header className="flex items-start justify-between gap-3 border-b border-draft-line px-5 pt-4 pb-3">
          <div>
            <div className="font-draft-mono text-[10px] tracking-widest text-draft-orange uppercase">Harness · bản vẽ lắp ráp trợ lý</div>
            <h2 className="mt-1 text-lg font-semibold tracking-tight">Cấu hình trợ lý</h2>
            <p className="text-xs text-draft-muted">Lưu trên trình duyệt này. Mọi thứ tới mô hình đều đi qua cổng Bark.</p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Đóng cấu hình" className="rounded-lg p-2 text-draft-muted hover:bg-draft-ink/5">
            <X className="size-5" />
          </button>
        </header>

        <nav className="flex gap-1 overflow-x-auto border-b border-draft-line px-3 py-2" aria-label="Mục cấu hình">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onTab(t.id)}
              aria-current={tab === t.id}
              className={cn(
                'flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 font-draft-mono text-xs transition-colors',
                tab === t.id ? 'bg-draft-ink text-draft-paper' : 'text-draft-muted hover:bg-draft-ink/5 hover:text-draft-ink',
              )}
            >
              {t.label}
              {t.count !== undefined && (
                <span className={cn('rounded px-1 text-[10px]', tab === t.id ? 'bg-draft-paper/20' : 'bg-draft-ink/[0.07]')}>{t.count}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {tab === 'soul' && <SoulTab harness={harness} patch={patch} />}
          {tab === 'skill' && <SkillTab harness={harness} patch={patch} />}
          {tab === 'mcp' && <McpTab harness={harness} patch={patch} />}
          {tab === 'model' && <ModelTab harness={harness} patch={patch} />}
          {tab === 'api' && <ApiTab harness={harness} patch={patch} />}
        </div>

        <footer className="flex items-center justify-between border-t border-draft-line px-5 py-3">
          <button
            type="button"
            onClick={() => {
              onReset();
              toast.success('Đã khôi phục cấu hình mẫu (giữ nguyên khóa API).');
            }}
            className="flex items-center gap-1.5 font-draft-mono text-[11px] text-draft-muted hover:text-draft-ink"
          >
            <RotateCcw className="size-3.5" />
            Khôi phục mẫu
          </button>
          <button type="button" onClick={onClose} className="rounded-xl bg-draft-ink px-4 py-2 text-sm font-medium text-draft-paper hover:bg-draft-ink/85">
            Xong
          </button>
        </footer>
      </section>
    </>
  );
}

// ===== Thành phần dùng chung =====

function Hint({ children }: { children: ReactNode }) {
  return (
    <p className="flex gap-2 rounded-xl border border-draft-line bg-draft-bg/60 px-3 py-2.5 text-xs leading-relaxed text-draft-muted">
      <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-draft-safe" />
      <span>{children}</span>
    </p>
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={cn('relative h-5 w-9 shrink-0 rounded-full transition-colors', on ? 'bg-draft-orange' : 'bg-draft-ink/20')}
    >
      <span className={cn('absolute top-0.5 left-0 size-4 rounded-full bg-draft-paper shadow transition-transform', on ? 'translate-x-[18px]' : 'translate-x-0.5')} />
    </button>
  );
}

function Field({ label, children, note }: { label: string; children: ReactNode; note?: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="font-draft-mono text-[11px] tracking-wide text-draft-muted uppercase">{label}</span>
      {children}
      {note && <span className="block text-[11px] text-draft-subtle">{note}</span>}
    </label>
  );
}

const inputCls =
  'w-full rounded-xl border border-draft-line bg-draft-paper px-3 py-2 text-sm text-draft-ink outline-none placeholder:text-draft-subtle focus:border-draft-orange focus:ring-2 focus:ring-draft-orange/15';
const codeCls = cn(inputCls, 'font-draft-mono text-[12px] leading-relaxed');

function Badge({ tone, children }: { tone: 'safe' | 'warn' | 'dark' | 'muted'; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md px-1.5 py-0.5 font-draft-mono text-[10px] font-semibold whitespace-nowrap',
        tone === 'safe' && 'bg-draft-safe/10 text-draft-safe',
        tone === 'warn' && 'bg-draft-orange/10 text-draft-orange',
        tone === 'dark' && 'bg-draft-ink text-draft-paper',
        tone === 'muted' && 'bg-draft-ink/[0.07] text-draft-muted',
      )}
    >
      {children}
    </span>
  );
}

const RISK_TONE: Record<RiskClass, 'safe' | 'warn' | 'dark'> = { read: 'safe', local: 'safe', deferrable: 'warn', irreversible: 'dark', danger: 'dark' };

type TabProps = { harness: Harness; patch: Patch };

// ===== soul.md =====

function SoulTab({ harness, patch }: TabProps) {
  const lines = harness.soul.split('\n').length;
  return (
    <div className="space-y-3">
      <Hint>soul.md đứng đầu system prompt: tính cách, giọng văn, quy tắc của trợ lý. Nếu lỡ ghi SĐT hay khóa vào đây, Bark vẫn che trước khi gửi.</Hint>
      <textarea
        value={harness.soul}
        onChange={(e) => patch('soul', e.target.value)}
        spellCheck={false}
        aria-label="Nội dung soul.md"
        className={cn(codeCls, 'h-[52vh] resize-none')}
      />
      <div className="flex items-center justify-between font-draft-mono text-[11px] text-draft-subtle">
        <span>
          {lines} dòng · {harness.soul.length} ký tự
        </span>
        <button type="button" onClick={() => patch('soul', DEFAULT_SOUL)} className="hover:text-draft-ink">
          Dùng lại soul.md mẫu
        </button>
      </div>
    </div>
  );
}

// ===== Skill =====

function SkillTab({ harness, patch }: TabProps) {
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const add = (md: string) => {
    if (!md.trim()) return;
    const meta = parseSkill(md);
    const skill = { id: `sk-${Math.random().toString(36).slice(2, 8)}`, ...meta, body: md, enabled: true };
    patch('skills', (list) => [...list, skill]);
    const scan = scanSkill(skill);
    if (scan.removed.length) toast.warning(`Skill "${meta.name}" có ${scan.removed.length} dòng nghi lệnh chèn. Bark sẽ gỡ trước khi mô hình đọc.`);
    else toast.success(`Đã thêm skill "${meta.name}".`);
    setDraft('');
    setAdding(false);
  };

  const onFile = async (f?: File) => {
    if (!f) return;
    if (f.size > 200_000) return toast.error('File quá lớn (tối đa 200 KB).');
    add(await f.text());
  };

  return (
    <div className="space-y-3">
      <Hint>Skill là hướng dẫn có sẵn cho trợ lý. Skill tải từ ngoài bị coi là không tin cậy: Bark gỡ dòng nghi là lệnh chèn và ký tự ẩn trước khi ghép vào prompt.</Hint>

      {harness.skills.map((s) => {
        const scan = scanSkill(s);
        const expanded = open === s.id;
        return (
          <div key={s.id} className={cn('rounded-2xl border bg-draft-paper', s.enabled ? 'border-draft-line' : 'border-dashed border-draft-line opacity-70')}>
            <div className="flex items-start gap-3 p-3">
              <Switch on={s.enabled} onChange={(v) => patch('skills', (l) => l.map((x) => (x.id === s.id ? { ...x, enabled: v } : x)))} label={`Bật skill ${s.name}`} />
              <button type="button" onClick={() => setOpen(expanded ? null : s.id)} aria-expanded={expanded} className="flex min-w-0 flex-1 items-start gap-2 text-left">
                <span className="block min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="font-draft-mono text-[13px] font-semibold">{s.name}</span>
                    {scan.removed.length ? <Badge tone="warn">gỡ {scan.removed.length} dòng</Badge> : <Badge tone="safe">sạch</Badge>}
                    {scan.invisible > 0 && <Badge tone="warn">{scan.invisible} ký tự ẩn</Badge>}
                  </span>
                  {s.description && <span className="mt-0.5 block text-xs text-draft-muted">{s.description}</span>}
                </span>
                <ChevronDown className={cn('mt-0.5 size-4 shrink-0 text-draft-subtle transition-transform', expanded && 'rotate-180')} aria-hidden="true" />
              </button>
            </div>
            {expanded && (
              <div className="space-y-2 border-t border-dashed border-draft-line p-3">
                {scan.removed.map((r, i) => (
                  <div key={i} className="rounded-lg border border-draft-ink/15 bg-draft-bg/60 px-2 py-1.5 font-draft-mono text-[11px]">
                    <span className="mr-1.5 rounded bg-draft-ink px-1 text-draft-paper">GỠ</span>
                    <span className="text-draft-muted line-through decoration-draft-orange">{r.line}</span>
                    <div className="mt-0.5 text-draft-orange">{r.reasons.join(', ')}</div>
                  </div>
                ))}
                <textarea
                  value={s.body}
                  onChange={(e) => {
                    const meta = parseSkill(e.target.value);
                    patch('skills', (l) => l.map((x) => (x.id === s.id ? { ...x, ...meta, body: e.target.value } : x)));
                  }}
                  spellCheck={false}
                  aria-label={`Nội dung SKILL.md của ${s.name}`}
                  className={cn(codeCls, 'h-56 resize-y')}
                />
                <button
                  type="button"
                  onClick={() => patch('skills', (l) => l.filter((x) => x.id !== s.id))}
                  className="flex items-center gap-1.5 text-xs text-draft-muted hover:text-draft-orange"
                >
                  <Trash2 className="size-3.5" />
                  Xóa skill
                </button>
              </div>
            )}
          </div>
        );
      })}

      {adding ? (
        <div className="space-y-2 rounded-2xl border border-draft-orange/40 bg-draft-bg/50 p-3">
          <Field label="Dán SKILL.md" note="Có frontmatter name / description thì Bark tự đọc tên.">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              spellCheck={false}
              placeholder={'---\nname: ten-skill\ndescription: Skill này làm gì\n---\n# Hướng dẫn\n1. …'}
              className={cn(codeCls, 'h-40 resize-y')}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => add(draft)} disabled={!draft.trim()} className="rounded-xl bg-draft-orange px-3.5 py-1.5 text-sm font-medium text-white hover:bg-draft-orange-hover disabled:opacity-40">
              Thêm skill
            </button>
            <button type="button" onClick={() => fileRef.current?.click()} className="flex items-center gap-1.5 rounded-xl border border-draft-line px-3 py-1.5 text-sm hover:bg-draft-ink/5">
              <FileUp className="size-4" />
              Chọn file .md
            </button>
            <input ref={fileRef} type="file" accept=".md,.markdown,.txt" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
            <button type="button" onClick={() => setAdding(false)} className="ml-auto text-xs text-draft-muted hover:text-draft-ink">
              Hủy
            </button>
          </div>
        </div>
      ) : (
        <AddButton onClick={() => setAdding(true)}>Thêm skill</AddButton>
      )}
    </div>
  );
}

function AddButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-draft-line py-3 text-sm text-draft-muted transition-colors hover:border-draft-orange/60 hover:text-draft-orange"
    >
      <Plus className="size-4" />
      {children}
    </button>
  );
}

// ===== MCP =====

const MCP_PLACEHOLDER = `{
  "mcpServers": {
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "D:/congty"]
    },
    "slack": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-slack"],
      "env": { "SLACK_BOT_TOKEN": "xoxb-…" }
    }
  }
}`;

function McpTab({ harness, patch }: TabProps) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  const add = () => {
    try {
      const servers = parseMcpJson(draft);
      patch('mcp', (l) => [...l, ...servers]);
      toast.success(`Đã thêm ${servers.length} MCP server.`);
      setDraft('');
      setError(null);
      setAdding(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không đọc được cấu hình.');
    }
  };

  return (
    <div className="space-y-3">
      <Hint>
        MCP cho trợ lý chạm vào công cụ thật. Bark xếp mỗi server vào một nhóm rủi ro: gửi thư, chuyển tiền phải chờ bạn duyệt trên Bàn khóa. Giá trị biến môi trường (token, mật
        khẩu) ở lại Hộp khóa, mô hình chỉ thấy tên biến.
      </Hint>

      {harness.mcp.map((s) => {
        const risk = classifyMcp(s);
        const where = s.transport === 'http' ? s.url : [s.command, ...(s.args ?? [])].join(' ');
        return (
          <div key={s.id} className={cn('rounded-2xl border bg-draft-paper p-3', s.enabled ? 'border-draft-line' : 'border-dashed border-draft-line opacity-70')}>
            <div className="flex items-start gap-3">
              <Switch on={s.enabled} onChange={(v) => patch('mcp', (l) => l.map((x) => (x.id === s.id ? { ...x, enabled: v } : x)))} label={`Bật MCP ${s.name}`} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-draft-mono text-[13px] font-semibold">{s.name}</span>
                  <Badge tone="muted">{s.transport}</Badge>
                  <Badge tone={RISK_TONE[risk]}>{RISK[risk].label}</Badge>
                </div>
                <p className="mt-1 truncate font-draft-mono text-[11px] text-draft-muted" title={where}>
                  {where}
                </p>
                <p className="mt-0.5 text-[11px] text-draft-subtle">{RISK[risk].hint}</p>
                {Object.keys(s.env).length > 0 && (
                  <div className="mt-2 space-y-1">
                    {Object.entries(s.env).map(([k, v]) => (
                      <div key={k} className="flex items-center gap-2 font-draft-mono text-[11px]">
                        <span className="text-draft-ink">{k}</span>
                        <span className="text-draft-subtle">=</span>
                        <span className="tracking-widest text-draft-muted">{'•'.repeat(Math.min(10, Math.max(6, v.length)))}</span>
                        <Badge tone="safe">Hộp khóa</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <button type="button" onClick={() => patch('mcp', (l) => l.filter((x) => x.id !== s.id))} aria-label={`Xóa MCP ${s.name}`} className="rounded-lg p-1.5 text-draft-subtle hover:bg-draft-ink/5 hover:text-draft-orange">
                <Trash2 className="size-4" />
              </button>
            </div>
          </div>
        );
      })}

      {adding ? (
        <div className="space-y-2 rounded-2xl border border-draft-orange/40 bg-draft-bg/50 p-3">
          <Field label="Dán cấu hình MCP (JSON)" note="Cùng định dạng với Claude Desktop, Cursor, Kilo: { mcpServers: { tên: { command, args, env } } } hoặc { url } cho HTTP.">
            <textarea
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setError(null);
              }}
              spellCheck={false}
              placeholder={MCP_PLACEHOLDER}
              aria-invalid={Boolean(error)}
              className={cn(codeCls, 'h-52 resize-y', error && 'border-draft-orange')}
            />
          </Field>
          {error && <p className="text-xs text-draft-orange">{error}</p>}
          <div className="flex items-center gap-2">
            <button type="button" onClick={add} disabled={!draft.trim()} className="rounded-xl bg-draft-orange px-3.5 py-1.5 text-sm font-medium text-white hover:bg-draft-orange-hover disabled:opacity-40">
              Thêm server
            </button>
            <button type="button" onClick={() => setDraft(MCP_PLACEHOLDER)} className="rounded-xl border border-draft-line px-3 py-1.5 text-sm hover:bg-draft-ink/5">
              Dùng ví dụ
            </button>
            <button type="button" onClick={() => setAdding(false)} className="ml-auto text-xs text-draft-muted hover:text-draft-ink">
              Hủy
            </button>
          </div>
        </div>
      ) : (
        <AddButton onClick={() => setAdding(true)}>Thêm MCP server</AddButton>
      )}
    </div>
  );
}

// ===== Model: chọn harness → provider → model → kết nối =====

/** Sơ đồ cắm: Bark đứng giữa harness và provider. Phần lớn Bark chạy ở backend nên sơ đồ này để demo nhìn thấy được. */
function PlugDiagram({ harness, provider, model }: { harness: string; provider: string; model: string }) {
  const Wire = () => (
    <span aria-hidden="true" className="relative mx-1 h-px min-w-4 flex-1 border-t-2 border-dashed border-draft-line">
      <span className="absolute -top-[5px] right-0 size-2 rotate-45 border-t-2 border-r-2 border-draft-line" />
    </span>
  );
  return (
    <figure className="rounded-2xl border border-draft-line bg-draft-bg/50 p-3" aria-label={`${harness} đi qua cổng Bark tới ${provider}`}>
      <div className="flex items-center">
        <div className="min-w-0 shrink rounded-xl border border-draft-line bg-draft-paper px-2.5 py-2 text-center">
          <div className="font-draft-mono text-[9px] tracking-wide text-draft-subtle uppercase">Harness</div>
          <div className="truncate text-[13px] font-semibold">{harness}</div>
        </div>
        <Wire />
        <div className="shrink-0 rounded-xl border-2 border-draft-orange bg-draft-orange/[0.08] px-2.5 py-2 text-center shadow-[0_0_0_4px] shadow-draft-orange/10">
          <div className="flex items-center justify-center gap-1 font-draft-mono text-[9px] tracking-wide text-draft-orange uppercase">
            <ShieldCheck className="size-3" />
            cắm vào
          </div>
          <div className="text-[13px] font-semibold text-draft-orange">Bark</div>
        </div>
        <Wire />
        <div className="min-w-0 shrink rounded-xl border border-draft-line bg-draft-paper px-2.5 py-2 text-center">
          <div className="truncate font-draft-mono text-[9px] tracking-wide text-draft-subtle uppercase">{provider}</div>
          <div className="truncate font-draft-mono text-[12px] font-semibold" title={model}>
            {model}
          </div>
        </div>
      </div>
      <figcaption className="mt-2.5 flex flex-wrap justify-center gap-1.5 font-draft-mono text-[10px] text-draft-muted">
        <span className="rounded-full bg-draft-paper px-2 py-0.5">che dữ liệu nhạy cảm</span>
        <span className="rounded-full bg-draft-paper px-2 py-0.5">gỡ lệnh chèn</span>
        <span className="rounded-full bg-draft-paper px-2 py-0.5">giữ hành động chờ duyệt</span>
      </figcaption>
    </figure>
  );
}

const EFFORTS: { id: Effort; label: string }[] = [
  { id: 'low', label: 'Thấp' },
  { id: 'medium', label: 'Vừa' },
  { id: 'high', label: 'Cao' },
];

const isFree = (m: string) => /(?::free|-free)$|^free\/|\/free$/.test(m);

function keyStatus(h: Harness, p: ProviderDef): { text: string; tone: 'safe' | 'warn' | 'muted' } {
  if (p.kind === 'mo-phong') return { text: 'offline', tone: 'muted' };
  if (keyOf(h, p)) return { text: 'có khóa', tone: 'safe' };
  return p.keyOptional ? { text: 'không cần khóa', tone: 'muted' } : { text: 'chưa có khóa', tone: 'warn' };
}

function ModelTab({ harness, patch }: TabProps) {
  const m = harness.model;
  const provider = getProvider(harness);
  const models = modelsOf(harness, provider);
  const [query, setQuery] = useState('');
  const [custom, setCustom] = useState('');
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState(false);
  const set = (v: Partial<Harness['model']>) => patch('model', (prev) => ({ ...prev, ...v }));

  const pickHarness = (id: string) => {
    const list = providersOf(harness, id);
    const keep = list.find((p) => p.id === provider.id);
    const next = keep ?? list[0];
    const ms = modelsOf(harness, next);
    set({ harnessId: id, providerId: next.id, model: keep ? m.model : (ms[0] ?? '') });
    setQuery('');
  };

  const pickProvider = (p: ProviderDef) => {
    const list = modelsOf(harness, p);
    set({ providerId: p.id, model: list.includes(m.model) ? m.model : (list[0] ?? '') });
    setQuery('');
  };

  const addModels = (ids: string[]) =>
    patch('extraModels', (prev) => ({ ...prev, [provider.id]: [...new Set([...(prev[provider.id] ?? []), ...ids])] }));

  const load = async () => {
    setLoading(true);
    try {
      const ids = await fetchModels(harness, provider);
      addModels(ids);
      toast.success(`Đã tải ${ids.length} model của ${provider.name}.`);
    } catch (e) {
      toast.error(e instanceof ModelError ? e.message : 'Không tải được danh sách model.');
    } finally {
      setLoading(false);
    }
  };

  const addCustom = () => {
    const id = custom.trim();
    if (!id) return;
    addModels([id]);
    set({ model: id });
    setCustom('');
  };

  const test = async () => {
    setTesting(true);
    let text = '';
    try {
      const h = { ...harness, model: { ...harness.model, maxTokens: 2048, effort: 'low' as const }, api: { ...harness.api, timeoutSec: Math.min(harness.api.timeoutSec, 20) } };
      const r = await streamModel(h, 'Bạn là bộ kiểm tra kết nối.', [{ role: 'user', content: 'Trả lời đúng một từ: OK' }], (d) => (text += d), new AbortController().signal);
      toast.success(`Kết nối được ${r.model}: "${text.trim().slice(0, 40) || '(trống)'}"`);
    } catch (e) {
      toast.error(e instanceof ModelError ? e.message : 'Không kết nối được.');
    } finally {
      setTesting(false);
    }
  };

  const q = query.trim().toLowerCase();
  const shown = q ? models.filter((x) => x.toLowerCase().includes(q)) : models;
  const providers = providersOf(harness);

  const harnessName = HARNESSES.find((x) => x.id === m.harnessId)?.name ?? HARNESSES[0].name;

  return (
    <div className="space-y-5">
      <PlugDiagram harness={harnessName} provider={provider.name} model={provider.kind === 'mo-phong' ? 'offline' : m.model || 'chưa chọn model'} />

      <section className="space-y-2">
        <h3 className="font-draft-mono text-[11px] tracking-wide text-draft-muted uppercase">1 · Harness cắm Bark vào</h3>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Bộ công cụ agent">
          {HARNESSES.map((x) => {
            const on = x.id === m.harnessId;
            return (
              <button
                key={x.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => pickHarness(x.id)}
                className={cn(
                  'rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors',
                  on ? 'border-draft-ink bg-draft-ink text-draft-paper' : 'border-draft-line hover:bg-draft-ink/[0.04]',
                )}
              >
                {x.name}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-draft-muted">{HARNESSES.find((x) => x.id === m.harnessId)?.note ?? HARNESSES[0].note}</p>
      </section>

      <section className="space-y-2">
        <h3 className="font-draft-mono text-[11px] tracking-wide text-draft-muted uppercase">2 · Provider</h3>
        <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Nhà cung cấp mô hình">
          {providers.map((p) => {
            const on = p.id === provider.id;
            const st = keyStatus(harness, p);
            const n = modelsOf(harness, p).length;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => pickProvider(p)}
                className={cn(
                  'rounded-xl border px-2.5 py-2 text-left transition-colors',
                  on ? 'border-draft-orange bg-draft-orange/[0.06]' : 'border-draft-line hover:bg-draft-ink/[0.03]',
                )}
              >
                <span className="flex items-center justify-between gap-1">
                  <span className="truncate text-[13px] font-semibold">{p.name}</span>
                  {on && <Check className="size-3.5 shrink-0 text-draft-orange" />}
                </span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 font-draft-mono text-[10px] text-draft-muted">
                  {p.kind !== 'mo-phong' && <span className="whitespace-nowrap">{n ? `${n} model` : 'chưa tải'} ·</span>}
                  <span className={cn('whitespace-nowrap', st.tone === 'safe' && 'text-draft-safe', st.tone === 'warn' && 'text-draft-orange')}>{st.text}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {provider.kind !== 'mo-phong' && (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-draft-mono text-[11px] tracking-wide text-draft-muted uppercase">3 · Model của {provider.name}</h3>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="flex items-center gap-1 rounded-lg px-2 py-1 font-draft-mono text-[11px] text-draft-muted hover:bg-draft-ink/5 hover:text-draft-ink disabled:opacity-50"
            >
              <DownloadCloud className="size-3.5" />
              {loading ? 'Đang tải…' : 'Tải danh sách'}
            </button>
          </div>
          {provider.note && <p className="text-xs text-draft-muted">{provider.note}</p>}
          {models.length > 6 && (
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-draft-subtle" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Tìm trong ${models.length} model…`} aria-label="Tìm model" className={cn(inputCls, 'pl-9')} />
            </div>
          )}
          <div role="radiogroup" aria-label={`Model của ${provider.name}`} className="max-h-64 overflow-y-auto rounded-xl border border-draft-line">
            {shown.length === 0 && <p className="px-3 py-4 text-center text-xs text-draft-subtle">{models.length ? 'Không có model khớp.' : 'Chưa có model. Bấm "Tải danh sách" hoặc thêm tên model bên dưới.'}</p>}
            {shown.map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={m.model === id}
                onClick={() => set({ model: id })}
                className={cn(
                  'flex w-full items-center gap-2 border-b border-draft-line/60 px-3 py-2 text-left last:border-b-0',
                  m.model === id ? 'bg-draft-orange/[0.07]' : 'hover:bg-draft-ink/[0.03]',
                )}
              >
                <span className={cn('flex size-3.5 shrink-0 items-center justify-center rounded-full border-2', m.model === id ? 'border-draft-orange' : 'border-draft-line')}>
                  {m.model === id && <span className="size-1 rounded-full bg-draft-orange" />}
                </span>
                <span className="min-w-0 flex-1 truncate font-draft-mono text-[12px]" title={id}>
                  {id}
                </span>
                {isFree(id) && <Badge tone="safe">miễn phí</Badge>}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addCustom()}
              placeholder="Tên model khác, ví dụ vendor/model-name"
              aria-label="Thêm tên model"
              spellCheck={false}
              className={cn(inputCls, 'font-draft-mono text-[12px]')}
            />
            <button type="button" onClick={addCustom} disabled={!custom.trim()} className="shrink-0 rounded-xl border border-draft-line px-3 text-sm hover:bg-draft-ink/5 disabled:opacity-40">
              Thêm
            </button>
          </div>
        </section>
      )}

      {provider.kind !== 'mo-phong' && (
        <section className="space-y-3 rounded-2xl border border-draft-line bg-draft-bg/40 p-3">
          <h3 className="font-draft-mono text-[11px] tracking-wide text-draft-muted uppercase">4 · Kết nối</h3>
          {(provider.kind === 'openai' || provider.kind === 'agent') && (
            <Field
              label={provider.kind === 'agent' ? 'Địa chỉ harness trên máy' : 'Base URL'}
              note={
                harness.api.baseUrls[provider.id] !== undefined && provider.baseUrl ? (
                  <button type="button" className="underline hover:text-draft-ink" onClick={() => patch('api', (a) => ({ ...a, baseUrls: Object.fromEntries(Object.entries(a.baseUrls).filter(([k]) => k !== provider.id)) }))}>
                    Dùng lại mặc định {provider.baseUrl}
                  </button>
                ) : (
                  provider.kind === 'agent' ? 'Bark gửi tin đã che dữ liệu vào phiên của harness (API kiểu OpenCode).' : 'Gọi POST {Base URL}/chat/completions.'
                )
              }
            >
              <input
                value={baseUrlOf(harness, provider)}
                onChange={(e) => patch('api', (a) => ({ ...a, baseUrls: { ...a.baseUrls, [provider.id]: e.target.value } }))}
                spellCheck={false}
                className={cn(inputCls, 'font-draft-mono text-[12px]')}
              />
            </Field>
          )}
          {provider.kind !== 'agent' && <Field label={provider.keyOptional ? 'Khóa API (không bắt buộc)' : 'Khóa API'} note="Lưu trên trình duyệt này, đi thẳng tới provider, không bao giờ nằm trong prompt.">
            <SecretInput
              value={harness.api.keys[provider.id] ?? ''}
              onChange={(v) => patch('api', (a) => ({ ...a, keys: { ...a.keys, [provider.id]: v } }))}
              placeholder={provider.kind === 'anthropic' ? 'sk-ant-…' : 'sk-…'}
              label={`Khóa API ${provider.name}`}
            />
          </Field>}
          <button
            type="button"
            onClick={() => void test()}
            disabled={testing || !m.model}
            className="rounded-xl bg-draft-ink px-3.5 py-1.5 text-sm font-medium text-draft-paper hover:bg-draft-ink/85 disabled:opacity-40"
          >
            {testing ? 'Đang kiểm tra…' : 'Kiểm tra kết nối'}
          </button>
        </section>
      )}

      {provider.kind === 'anthropic' && (
        <div className="space-y-1.5">
          <span className="font-draft-mono text-[11px] tracking-wide text-draft-muted uppercase">Mức suy nghĩ (effort)</span>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-draft-ink/[0.05] p-1">
            {EFFORTS.map((e) => (
              <button
                key={e.id}
                type="button"
                aria-pressed={m.effort === e.id}
                onClick={() => set({ effort: e.id })}
                className={cn('rounded-lg py-1.5 text-sm transition-colors', m.effort === e.id ? 'bg-draft-paper font-medium shadow-sm' : 'text-draft-muted hover:text-draft-ink')}
              >
                {e.label}
              </button>
            ))}
          </div>
          <span className="block text-[11px] text-draft-subtle">Thấp: trả lời nhanh, rẻ. Cao: suy nghĩ kỹ hơn, chậm hơn.</span>
        </div>
      )}

      {provider.kind !== 'mo-phong' && (
        <Field label="Giới hạn token mỗi câu trả lời">
          <input
            type="number"
            min={256}
            max={128000}
            step={256}
            value={m.maxTokens}
            onChange={(e) => set({ maxTokens: Math.max(256, Math.min(128000, Number(e.target.value) || 256)) })}
            className={cn(inputCls, 'font-draft-mono')}
          />
        </Field>
      )}

      {provider.kind === 'mo-phong' && <Hint>Chế độ mô phỏng trả lời bằng mẫu soạn sẵn, không gọi mạng. Chọn một provider khác để dùng mô hình thật.</Hint>}
    </div>
  );
}

// ===== API: khóa đã lưu, provider tự thêm, thời gian chờ =====

function SecretInput({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        aria-label={label}
        className={cn(inputCls, 'pr-10 font-draft-mono')}
      />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Ẩn khóa' : 'Hiện khóa'} className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-draft-subtle hover:text-draft-ink">
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

function ApiTab({ harness, patch }: TabProps) {
  const a = harness.api;
  const saved = allProviders(harness).filter((p) => keyOf(harness, p));
  const [form, setForm] = useState({ name: '', baseUrl: '', models: '', keyOptional: false });
  const [error, setError] = useState<string | null>(null);

  const removeKey = (id: string) => patch('api', (x) => ({ ...x, keys: Object.fromEntries(Object.entries(x.keys).filter(([k]) => k !== id)) }));

  const addProvider = () => {
    const name = form.name.trim();
    const baseUrl = form.baseUrl.trim().replace(/\/+$/, '');
    if (!name) return setError('Cần đặt tên provider.');
    if (!/^https?:\/\/[^\s]+$/.test(baseUrl)) return setError('Base URL phải bắt đầu bằng http:// hoặc https://');
    const id = `tu-them-${Math.random().toString(36).slice(2, 7)}`;
    const models = form.models.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
    patch('customProviders', (l) => [...l, { id, name, kind: 'openai', baseUrl, keyOptional: form.keyOptional, models, custom: true }]);
    patch('model', (mm) => ({ ...mm, providerId: id, model: models[0] ?? '' }));
    setForm({ name: '', baseUrl: '', models: '', keyOptional: false });
    setError(null);
    toast.success(`Đã thêm provider "${name}" và chọn nó ở tab Model.`);
  };

  const removeProvider = (p: ProviderDef) => {
    patch('customProviders', (l) => l.filter((x) => x.id !== p.id));
    removeKey(p.id);
    if (harness.model.providerId === p.id) patch('model', (mm) => ({ ...mm, providerId: 'mo-phong', model: 'bark-mo-phong' }));
  };

  return (
    <div className="space-y-5">
      <Hint>Khóa lưu trong trình duyệt này và đi thẳng tới provider, không bao giờ nằm trong prompt. Dùng máy chung thì xóa khóa khi xong.</Hint>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Khóa đã lưu</h3>
        {saved.length === 0 ? (
          <p className="rounded-xl border border-dashed border-draft-line px-3 py-4 text-center text-xs text-draft-subtle">Chưa lưu khóa nào. Nhập khóa ở tab Model, mục Kết nối.</p>
        ) : (
          <ul className="divide-y divide-draft-line rounded-xl border border-draft-line">
            {saved.map((p) => (
              <li key={p.id} className="flex items-center gap-2 px-3 py-2">
                <span className="flex-1 text-sm">{p.name}</span>
                <span className="font-draft-mono text-[11px] tracking-widest text-draft-muted">••••••••</span>
                <button type="button" onClick={() => removeKey(p.id)} aria-label={`Xóa khóa ${p.name}`} className="rounded-lg p-1.5 text-draft-subtle hover:bg-draft-ink/5 hover:text-draft-orange">
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {saved.length > 0 && (
          <button
            type="button"
            onClick={() => {
              patch('api', (x) => ({ ...x, keys: {} }));
              toast.success('Đã xóa mọi khóa khỏi trình duyệt này.');
            }}
            className="text-xs text-draft-muted underline hover:text-draft-orange"
          >
            Xóa tất cả khóa
          </button>
        )}
      </section>

      <section className="space-y-3 border-t border-dashed border-draft-line pt-4">
        <h3 className="text-sm font-semibold">Thêm provider kiểu OpenAI</h3>
        {harness.customProviders.map((p) => (
          <div key={p.id} className="flex items-center gap-2 rounded-xl border border-draft-line px-3 py-2">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{p.name}</div>
              <div className="truncate font-draft-mono text-[11px] text-draft-muted">{p.baseUrl}</div>
            </div>
            <button type="button" onClick={() => removeProvider(p)} aria-label={`Xóa provider ${p.name}`} className="rounded-lg p-1.5 text-draft-subtle hover:bg-draft-ink/5 hover:text-draft-orange">
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
        <div className="grid gap-2 sm:grid-cols-2">
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Tên, ví dụ Unorouter xoay khóa" aria-label="Tên provider" className={inputCls} />
          <input value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} placeholder="http://127.0.0.1:4000/v1" aria-label="Base URL" spellCheck={false} className={cn(inputCls, 'font-draft-mono text-[12px]')} />
        </div>
        <input value={form.models} onChange={(e) => setForm({ ...form, models: e.target.value })} placeholder="Model, cách nhau bằng dấu phẩy (để trống rồi Tải danh sách)" aria-label="Danh sách model" spellCheck={false} className={cn(inputCls, 'font-draft-mono text-[12px]')} />
        <label className="flex items-center gap-2 text-xs text-draft-muted">
          <input type="checkbox" checked={form.keyOptional} onChange={(e) => setForm({ ...form, keyOptional: e.target.checked })} className="accent-draft-orange" />
          Không cần khóa (proxy trên máy, Ollama…)
        </label>
        {error && <p className="text-xs text-draft-orange">{error}</p>}
        <button type="button" onClick={addProvider} className="flex items-center gap-1.5 rounded-xl bg-draft-orange px-3.5 py-1.5 text-sm font-medium text-white hover:bg-draft-orange-hover">
          <Plus className="size-4" />
          Thêm provider
        </button>
      </section>

      <section className="border-t border-dashed border-draft-line pt-4">
        <Field label="Thời gian chờ tối đa (giây)" note="Quá thời gian thì chat tự quay về chế độ mô phỏng.">
          <input
            type="number"
            min={10}
            max={600}
            value={a.timeoutSec}
            onChange={(e) => patch('api', (x) => ({ ...x, timeoutSec: Math.max(10, Math.min(600, Number(e.target.value) || 60)) }))}
            className={cn(inputCls, 'font-draft-mono')}
          />
        </Field>
      </section>
    </div>
  );
}
