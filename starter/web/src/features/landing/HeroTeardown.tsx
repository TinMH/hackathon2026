// Phần mở đầu: ổ khóa 3D dính màn hình, cuộn 240vh để tháo rời 6 lớp, bảng kê vật tư (BOM) cập nhật theo.
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Trans, useTranslation } from 'react-i18next';
import { ArrowRight, RotateCcw } from 'lucide-react';
import { BOM_SPECS } from './data';
import type { PadlockHandle, RenderBackend } from './ExplodedPadlock';

const ExplodedPadlock = lazy(() => import('./ExplodedPadlock'));

export function HeroTeardown() {
  const trackRef = useRef<HTMLElement>(null);
  const padlockRef = useRef<PadlockHandle>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  const counterRef = useRef<HTMLSpanElement>(null);
  const pctRef = useRef<HTMLSpanElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const last = useRef({ count: -1, pct: -1, copy: -1 });
  const [backend, setBackend] = useState<RenderBackend | null>(null);
  const { t } = useTranslation('landing');
  // Giữ t trong ref để onFrame ổn định (không khởi tạo lại cảnh 3D khi đổi ngôn ngữ).
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
    // Ép khung hình kế tiếp ghi lại các nhãn cập nhật trực tiếp vào DOM.
    last.current.pct = -1;
    last.current.count = -1;
  }, [t]);

  // Gọi mỗi khung hình: chỉ chạm DOM khi giá trị đổi, không re-render React.
  const onFrame = useCallback((p: number) => {
    const copy = Math.round(Math.max(0, 1 - p * 3.1) * 100) / 100;
    if (copy !== last.current.copy && copyRef.current) {
      last.current.copy = copy;
      copyRef.current.style.opacity = String(copy);
      copyRef.current.style.pointerEvents = copy < 0.1 ? 'none' : 'auto';
    }
    const pct = Math.round(p * 100);
    if (pct !== last.current.pct) {
      last.current.pct = pct;
      if (pctRef.current) pctRef.current.textContent = `${pct}%`;
      if (toggleRef.current) toggleRef.current.textContent = tRef.current(p > 0.5 ? 'hero.reassemble' : 'hero.explode');
    }
    const count = BOM_SPECS.filter((b) => p >= b.threshold).length;
    if (count !== last.current.count) {
      last.current.count = count;
      if (counterRef.current) counterRef.current.textContent = `${count} / ${BOM_SPECS.length}`;
      BOM_SPECS.forEach((b, i) => {
        const row = rowRefs.current[i];
        if (!row) return;
        const on = p >= b.threshold;
        row.dataset.on = on ? '1' : '0';
        row.querySelector('[data-st]')!.textContent = tRef.current(on ? 'hero.detached' : 'hero.attached');
      });
    }
  }, []);

  const scrollToProgress = (p: number) => {
    const track = trackRef.current;
    if (!track) return;
    const top = track.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + (track.offsetHeight - window.innerHeight) * p, behavior: 'smooth' });
  };

  return (
    <section id="cau-tao" ref={trackRef} className="relative h-[240vh]">
      <div className="sticky top-0 mx-auto flex h-dvh max-w-7xl flex-col justify-between overflow-hidden px-5 pt-20 pb-6 sm:px-10">
        {/* Khung bản vẽ: góc ghi chú kiểu title block */}
        <div className="pointer-events-none absolute inset-x-5 top-20 bottom-6 hidden border border-dashed border-draft-line sm:inset-x-10 lg:block" aria-hidden="true">
          <span className="absolute -top-2.5 left-4 bg-draft-bg px-2 font-draft-mono text-[10px] tracking-widest text-draft-subtle">
            {t('hero.drawingTitle')}
          </span>
          <span className="absolute -top-2.5 right-4 bg-draft-bg px-2 font-draft-mono text-[10px] tracking-widest text-draft-subtle">REV. IX · 2026</span>
        </div>

        <div className="relative flex flex-1 items-start pt-6 sm:items-center sm:pt-0">
          <div className="absolute inset-0 z-0">
            <Suspense fallback={<div className="absolute inset-0 hatch opacity-30" />}>
              <ExplodedPadlock ref={padlockRef} trackRef={trackRef} onFrame={onFrame} onReady={setBackend} />
            </Suspense>
          </div>

          <div ref={copyRef} className="relative z-10 w-full space-y-5 sm:w-[46%] lg:w-[42%]">
            <div className="flex items-center gap-2 font-draft-mono text-[10px] tracking-[0.16em] text-draft-muted uppercase">
              <span className="inline-block h-[1.5px] w-4 bg-draft-orange" />
              {t('hero.eyebrow')}
            </div>
            <h1 className="wordmark-tight text-5xl font-bold text-draft-ink sm:text-7xl lg:text-[88px]">
              bark<sup className="ml-0.5 align-super text-xl font-normal text-draft-muted">®</sup>
            </h1>
            <p className="max-w-sm text-base leading-snug text-draft-ink sm:text-xl">
              <Trans t={t} i18nKey="hero.lead" components={{ hl: <span className="font-medium text-draft-orange" /> }} />
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                to="/chat"
                className="flex items-center gap-2 rounded-xl bg-draft-orange px-5 py-3 text-sm font-semibold text-white shadow-md shadow-draft-orange/20 transition-colors hover:bg-draft-orange-hover"
              >
                {t('hero.tryChat')}
                <ArrowRight className="size-4" />
              </Link>
              <button
                type="button"
                onClick={() => scrollToProgress(1)}
                className="rounded-xl border border-draft-line bg-draft-paper/90 px-4 py-3 font-draft-mono text-xs text-draft-ink transition-colors hover:border-draft-orange hover:text-draft-orange"
              >
                {t('hero.explode6')}
              </button>
            </div>
          </div>
        </div>

        <div className="pointer-events-none relative z-20 flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-end">
          <div className="spec-sheet pointer-events-auto w-full overflow-hidden rounded-xl font-draft-mono text-[10px] sm:w-80 sm:text-[11px]">
            <div className="flex items-center justify-between border-b border-draft-line px-3 py-1.5 font-semibold tracking-wider text-draft-ink">
              <span>{t('hero.bomTitle')}</span>
              <span ref={counterRef} className="text-draft-orange">
                0 / 6
              </span>
            </div>
            <div className="hidden divide-y divide-draft-line/70 sm:block">
              {BOM_SPECS.map((b, i) => (
                <button
                  key={b.num}
                  type="button"
                  ref={(el) => { rowRefs.current[i] = el; }}
                  data-on="0"
                  onClick={() => scrollToProgress(Math.min(1, b.threshold + 0.04))}
                  className="flex w-full items-center justify-between px-3 py-1 text-left text-draft-muted transition-colors hover:bg-draft-bg/70 data-[on=1]:bg-draft-orange/10 data-[on=1]:font-semibold data-[on=1]:text-draft-orange"
                >
                  <span>
                    <span className="mr-2 opacity-60">{b.num}</span>
                    {t(`bom.${b.partKey}.name`)}
                  </span>
                  <span data-st className="text-[10px]">
                    {t('hero.attached')}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="spec-sheet pointer-events-auto flex items-center gap-2.5 self-start rounded-xl px-3 py-2 font-draft-mono text-[11px] sm:self-end">
            <button
              ref={toggleRef}
              type="button"
              onClick={() => scrollToProgress(last.current.pct > 50 ? 0 : 1)}
              className="rounded-lg bg-draft-ink px-2.5 py-1 text-draft-paper transition-opacity hover:opacity-90"
            >
              {t('hero.explode')}
            </button>
            <button
              type="button"
              onClick={() => padlockRef.current?.resetAngle()}
              className="flex items-center gap-1 rounded-lg border border-draft-line px-2.5 py-1 text-draft-ink transition-colors hover:bg-draft-bg"
            >
              <RotateCcw className="size-3" />
              {t('hero.resetAngle')}
            </button>
            {backend && (
              <span
                title={backend === 'WebGPU' ? t('hero.backendWebGPU') : t('hero.backendFallback')}
                className="hidden rounded-md border border-draft-line px-1.5 py-0.5 text-[10px] tracking-wider text-draft-muted md:inline"
              >
                {backend.toUpperCase()}
              </span>
            )}
            <span ref={pctRef} className="w-9 text-right font-semibold text-draft-orange">
              0%
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
