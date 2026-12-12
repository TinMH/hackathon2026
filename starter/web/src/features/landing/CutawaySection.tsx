// Mặt cắt A–A: bổ đôi Bark theo đường đi của một yêu cầu, mỗi lớp nhận gì và trả gì.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pause, Play } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CUT_LAYERS, type CutLayer } from './data';

const VERDICT: Record<CutLayer['verdict'], string> = {
  pass: 'bg-draft-safe/10 text-draft-safe',
  mask: 'bg-draft-orange/10 text-draft-orange',
  hold: 'bg-draft-ink/10 text-draft-ink',
  block: 'bg-draft-orange text-white',
};

export function CutawaySection() {
  const { t } = useTranslation('landing');
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!playing || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = setInterval(() => setActive((a) => (a + 1) % CUT_LAYERS.length), 3600);
    return () => clearInterval(id);
  }, [playing]);

  const layer = CUT_LAYERS[active];
  const pick = (i: number) => {
    setActive(i);
    setPlaying(false);
  };

  return (
    <section id="mat-cat" className="relative border-t border-draft-line py-24">
      <div className="mx-auto max-w-6xl space-y-10 px-5 sm:px-10">
        <div className="grid grid-cols-1 items-end gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            <div className="font-draft-mono text-[10px] tracking-widest text-draft-orange uppercase">{t('cutaway.eyebrow')}</div>
            <h2 className="text-3xl leading-tight font-semibold tracking-tight text-draft-ink sm:text-5xl">{t('cutaway.title')}</h2>
          </div>
          <p className="text-sm leading-relaxed text-draft-muted lg:col-span-5">
            {t('cutaway.intro')}
          </p>
        </div>

        {/* Bản vẽ mặt cắt */}
        <div className="spec-sheet relative overflow-hidden rounded-2xl p-4 sm:p-8">
          <div className="mb-4 flex items-center justify-between font-draft-mono text-[10px] tracking-widest text-draft-subtle">
            <span className="flex items-center gap-2">
              <span className="flex size-5 items-center justify-center rounded-full border border-draft-ink font-bold text-draft-ink">A</span>
              <span className="hidden sm:inline">{t('cutaway.viewLeft')}</span>
            </span>
            <span>{t('cutaway.sectionLabel')}</span>
            <span className="flex items-center gap-2">
              <span className="hidden sm:inline">{t('cutaway.viewRight')}</span>
              <span className="flex size-5 items-center justify-center rounded-full border border-draft-ink font-bold text-draft-ink">A</span>
            </span>
          </div>

          <div className="relative">
            {/* Ống dẫn chạy xuyên các lớp */}
            <svg className="pointer-events-none absolute inset-x-0 top-1/2 h-4 w-full -translate-y-1/2" preserveAspectRatio="none" viewBox="0 0 100 4" aria-hidden="true">
              <line x1="0" y1="2" x2="100" y2="2" className="stroke-draft-line" strokeWidth="4" vectorEffect="non-scaling-stroke" />
              <line x1="0" y1="2" x2="100" y2="2" className="animate-packet stroke-draft-orange" strokeWidth="2" strokeDasharray="6 6" vectorEffect="non-scaling-stroke" />
            </svg>

            <ol className="relative grid grid-cols-5 gap-2 sm:gap-4">
              {CUT_LAYERS.map((l, i) => {
                const on = i === active;
                const passed = i < active;
                return (
                  <li key={l.id}>
                    <button
                      type="button"
                      onClick={() => pick(i)}
                      aria-pressed={on}
                      aria-label={t('cutaway.layerAria', { code: l.code, name: t(`cutaway.layers.${l.id}.name`) })}
                      className={cn(
                        'group relative flex h-40 w-full flex-col justify-between overflow-hidden rounded-lg border bg-draft-paper p-2 text-left transition-all sm:h-52 sm:p-3',
                        on ? 'border-draft-orange shadow-lg shadow-draft-orange/15 -translate-y-1' : 'border-draft-line hover:border-draft-ink/40',
                      )}
                    >
                      {/* Mặt bị cắt: gạch chéo ở mép trái */}
                      <span className={cn('absolute inset-y-0 left-0 w-2 border-r sm:w-3', on ? 'hatch-orange border-draft-orange' : 'hatch border-draft-line')} aria-hidden="true" />
                      <span className="flex items-center justify-between pl-2 sm:pl-3">
                        <span className={cn('flex size-6 items-center justify-center rounded-full border font-draft-mono text-[11px] font-bold', on ? 'border-draft-orange bg-draft-orange text-white' : 'border-draft-ink text-draft-ink')}>
                          {l.code}
                        </span>
                        {passed && <span className="hidden font-draft-mono text-[10px] text-draft-safe sm:inline">✓</span>}
                      </span>
                      {/* Lỗ ống đi qua */}
                      <span className={cn('mx-auto size-4 rounded-full border-2 transition-colors', on ? 'border-draft-orange bg-draft-orange' : 'border-draft-line bg-draft-bg')} aria-hidden="true" />
                      <span className="pl-2 sm:pl-3">
                        <span className="block text-[11px] leading-tight font-semibold text-draft-ink sm:text-sm">
                          <span className="sm:hidden">{t(`cutaway.layers.${l.id}.short`)}</span>
                          <span className="hidden sm:inline">{t(`cutaway.layers.${l.id}.name`)}</span>
                        </span>
                        <span className={cn('mt-1 hidden rounded px-1.5 py-0.5 font-draft-mono text-[9px] tracking-wider sm:inline-block', VERDICT[l.verdict])}>
                          {t(`cutaway.layers.${l.id}.verdict`)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Đường kích thước */}
          <div className="mt-4 flex items-center gap-2 font-draft-mono text-[10px] text-draft-subtle" aria-hidden="true">
            <span>|◄</span>
            <span className="h-px flex-1 bg-draft-subtle/60" />
            <span>{t('cutaway.dimension')}</span>
            <span className="h-px flex-1 bg-draft-subtle/60" />
            <span>►|</span>
          </div>

          {/* Chi tiết lớp đang chọn */}
          <div key={layer.id} className="animate-enter mt-6 grid grid-cols-1 gap-4 border-t border-dashed border-draft-line pt-6 lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-4">
              <div className="flex items-center gap-2">
                <span className="font-draft-mono text-xs font-bold text-draft-orange">{t('cutaway.detail', { code: layer.code })}</span>
                <span className={cn('rounded px-1.5 py-0.5 font-draft-mono text-[10px] tracking-wider', VERDICT[layer.verdict])}>{t(`cutaway.layers.${layer.id}.verdict`)}</span>
              </div>
              <h3 className="text-xl font-semibold tracking-tight text-draft-ink">{t(`cutaway.layers.${layer.id}.name`)}</h3>
              <p className="text-sm leading-relaxed text-draft-muted">{t(`cutaway.layers.${layer.id}.role`)}</p>
              <p className="font-draft-mono text-[11px] text-draft-subtle">{layer.file}</p>
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-draft-line px-2.5 py-1 font-draft-mono text-[11px] text-draft-ink hover:bg-draft-bg"
              >
                {playing ? <Pause className="size-3" /> : <Play className="size-3" />}
                {playing ? t('cutaway.pause') : t('cutaway.resume')}
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-8">
              <CodeBlock label={t('cutaway.in')} text={t(`cutaway.layers.${layer.id}.input`)} />
              <CodeBlock label={t('cutaway.out')} text={t(`cutaway.layers.${layer.id}.output`)} accent />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function CodeBlock({ label, text, accent }: { label: string; text: string; accent?: boolean }) {
  return (
    <div className={cn('overflow-hidden rounded-xl border', accent ? 'border-draft-orange/40' : 'border-draft-line')}>
      <div className={cn('border-b px-3 py-1.5 font-draft-mono text-[10px] font-semibold tracking-widest', accent ? 'border-draft-orange/30 bg-draft-orange/10 text-draft-orange' : 'border-draft-line bg-draft-bg text-draft-muted')}>
        {label}
      </div>
      <pre className="overflow-x-auto bg-draft-dark p-3 font-draft-mono text-[11px] leading-relaxed whitespace-pre-wrap text-draft-paper">
        {text.split(/(⟦[^⟧]+⟧)/g).map((part, i) =>
          part.startsWith('⟦') ? (
            <span key={i} className="rounded bg-draft-orange/25 px-0.5 text-draft-orange">
              {part}
            </span>
          ) : (
            part
          ),
        )}
      </pre>
    </div>
  );
}
