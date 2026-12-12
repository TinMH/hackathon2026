import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, LockKeyhole, RotateCcw } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { layers } from './padlock-layers';
import type { PadlockScene, ProjectedLayer } from './padlock-scene';

export function PadlockBlueprint({ hasToken }: { hasToken: boolean }) {
  const track = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const progressRef = useRef(0);
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<PadlockScene | null>(null);
  const drag = useRef<{ pointer: number; x: number; y: number } | null>(null);
  const [progress, setProgress] = useState(0);
  const [anchors, setAnchors] = useState<ProjectedLayer[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');

  useEffect(() => {
    const canvasHost = host.current;
    if (!canvasHost) return;
    let cancelled = false;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      void import('./padlock-scene').then(({ mountPadlock }) => {
        if (cancelled) return;
        scene.current = mountPadlock(canvasHost, progressRef.current / 100, setAnchors);
        setStatus('ready');
      }).catch(() => {
        if (!cancelled) setStatus('unavailable');
      });
    }, {
      rootMargin: '180px',
    });
    observer.observe(canvasHost);

    return () => {
      cancelled = true;
      observer.disconnect();
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    const section = track.current;
    const stickyStage = stage.current;
    if (!section || !stickyStage) return;

    let frame: number | null = null;
    function refresh() {
      frame = null;
      if (!section || !stickyStage) return;
      const travel = section.offsetHeight - stickyStage.offsetHeight;
      const value = travel > 0 ? Math.round(
        Math.max(0, Math.min(100, (-section.getBoundingClientRect().top / travel) * 100)),
      ) : 0;
      if (progressRef.current === value) return;
      progressRef.current = value;
      setProgress(value);
      scene.current?.setProgress(value / 100);
    }
    function schedule() {
      if (frame === null) frame = requestAnimationFrame(refresh);
    }
    refresh();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, []);

  function scrollToProgress(value: number) {
    const section = track.current;
    const stickyStage = stage.current;
    if (!section || !stickyStage) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    window.scrollTo({
      top: window.scrollY + section.getBoundingClientRect().top
        + (section.offsetHeight - stickyStage.offsetHeight) * (value / 100),
      behavior: motion.matches ? 'instant' : 'smooth',
    });
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!scene.current || !event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY };
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const previous = drag.current;
    if (previous?.pointer !== event.pointerId) return;
    scene.current?.rotate((event.clientX - previous.x) * 0.009, (event.clientY - previous.y) * 0.007);
    drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY };
  }

  const shownLayers = layers.filter((layer) => progress >= layer.threshold).length;
  const activeLayer = layers[shownLayers - 1];

  return (
    <section ref={track} aria-labelledby="padlock-title" className="bark-landing-grid relative h-[240svh]">
      <div ref={stage} className="bark-landing-wrap sticky top-0 flex h-svh flex-col pt-20 pb-4 sm:pb-6">
      <div className="relative isolate flex min-h-0 flex-1 items-start sm:items-center">
        <div
          ref={host}
          className="absolute inset-x-0 top-[24%] bottom-0 touch-pan-y sm:inset-0 select-none data-[ready=true]:cursor-grab data-[ready=true]:active:cursor-grabbing"
          data-ready={status === 'ready'}
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onLostPointerCapture={() => { drag.current = null; }}
        />
        {status !== 'ready' && (
          <div className="pointer-events-none absolute inset-x-0 top-[24%] bottom-0 grid place-content-center sm:inset-0 justify-items-center gap-3 px-5 text-center text-muted-foreground" role="status">
            <LockKeyhole className="size-16 text-primary" strokeWidth={1.25} aria-hidden="true" />
            <p className="text-sm">{status === 'loading' ? 'Đang chuẩn bị mô hình 3D…' : 'WebGL không khả dụng. Bạn vẫn có thể xem sáu lớp bên dưới.'}</p>
          </div>
        )}
        {status === 'ready' && progress > 0 && (
          <div className="pointer-events-none absolute inset-0 hidden select-none lg:block" aria-hidden="true">
            <svg className="absolute inset-0 size-full overflow-hidden">
              {layers.map((layer, index) => {
                const anchor = anchors[index];
                if (!anchor || progress < layer.threshold) return null;
                const left = layer.side === 'left';
                const labelX = left ? '29%' : '71%';
                const elbowX = left ? '33%' : '67%';
                const labelY = `${layer.y}%`;
                return (
                  <g key={layer.part} className="stroke-foreground/38">
                    <line x1={`${anchor.x}%`} y1={`${anchor.y}%`} x2={elbowX} y2={labelY} />
                    <line x1={elbowX} y1={labelY} x2={labelX} y2={labelY} />
                    <circle cx={`${anchor.x}%`} cy={`${anchor.y}%`} r={3} className="fill-primary stroke-none" />
                  </g>
                );
              })}
            </svg>
            {layers.map((layer) => progress >= layer.threshold && (
              <div
                key={layer.part}
                className={`absolute w-[17%] border border-border bg-card/95 px-3 py-2 shadow-sm rounded-lg text-sm -translate-y-1/2 ${layer.side === 'left' ? 'left-[12%]' : 'right-[12%]'}`}
                style={{ top: `${layer.y}%` }}
              >
                <p className="leading-snug font-semibold text-primary">{layer.name}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{layer.detail}</p>
              </div>
            ))}
          </div>
        )}
        {activeLayer && progress >= 31 && (
          <div className="pointer-events-none absolute inset-x-0 top-2 rounded-lg border bg-card/90 px-3 py-2 lg:hidden">
            <p className="text-sm font-semibold text-primary">{activeLayer.name}</p>
            <p className="text-xs leading-relaxed text-muted-foreground">{activeLayer.detail}</p>
          </div>
        )}
        <div
          inert={progress >= 31}
          className="pointer-events-none relative z-10 w-full space-y-3 pt-1 sm:w-[43%] sm:space-y-5"
          style={{ opacity: Math.max(0, 1 - progress / 31) }}
        >
          <h1 id="padlock-title" className="text-6xl leading-[0.94] font-bold tracking-[-0.04em] sm:text-7xl lg:text-[84px]">
            bark<sup className="ml-1 align-super text-xl font-normal text-muted-foreground">®</sup>
          </h1>
          <p className="max-w-sm text-base leading-snug sm:text-xl">
            Lớp <strong className="font-medium text-primary">cách ly và kiểm duyệt</strong> cho trợ lý AI chạy trên máy.
            Bark giữ lại các hành động cần bạn phê duyệt.
          </p>
          <div className="pointer-events-auto flex flex-wrap gap-2 pt-1" style={{ pointerEvents: progress >= 31 ? 'none' : undefined }}>
            <Button asChild className="min-h-11"><Link to="/runs">Mở Bàn khóa <ArrowRight aria-hidden="true" /></Link></Button>
            <Button type="button" variant="outline" className="min-h-11 bg-card" onClick={() => scrollToProgress(94)}>
              <ArrowDown aria-hidden="true" /> Xem cấu tạo 3D
            </Button>
          </div>
          {!hasToken && <p className="max-w-xs text-xs text-muted-foreground">Dùng link phiên do Bark cấp để mở bàn duyệt.</p>}
        </div>
      </div>

      <div className="relative z-20 flex flex-col items-stretch justify-between gap-2 sm:flex-row sm:items-end">
        <div className="overflow-hidden rounded-xl border bg-card/95 sm:w-80">
          <div className="flex justify-between gap-2 border-b px-3 py-1.5 font-mono text-xs font-semibold">
            <h2>6 lớp khóa bảo vệ</h2><span className="tabular-nums text-primary">{shownLayers} / 6</span>
          </div>
          <ol className="grid grid-cols-2 divide-y sm:grid-cols-1">
            {layers.map((layer, index) => (
              <li key={layer.part}>
                <button
                  type="button"
                  onClick={() => scrollToProgress(Math.min(100, layer.threshold + 4))}
                  className={`flex min-h-7 w-full items-center justify-between gap-1 px-2 py-1 text-left font-mono text-[11px] hover:bg-accent sm:px-3 ${progress >= layer.threshold ? 'bg-primary/10 font-semibold text-primary' : 'text-muted-foreground'}`}
                >
                  <span><span className="mr-1.5 tabular-nums">{String(index + 1).padStart(2, '0')}</span>{layer.name}</span>
                  <span aria-hidden="true" className="hidden sm:inline">{progress >= layer.threshold ? 'HIỆN' : 'CHỜ'}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start rounded-xl border bg-card/95 p-2 font-mono text-xs sm:self-end">
          <Button type="button" size="sm" variant="secondary" onClick={() => scrollToProgress(progress >= 50 ? 0 : 94)}>
            {progress >= 50 ? <ArrowUp aria-hidden="true" /> : <ArrowDown aria-hidden="true" />}
            {progress >= 50 ? 'Lắp lại ổ khóa' : 'Tách lớp 3D'}
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={status !== 'ready'} onClick={() => scene.current?.reset()}>
            <RotateCcw aria-hidden="true" /> Đặt lại góc
          </Button>
          <span className="min-w-8 text-right font-semibold tabular-nums text-primary">{progress}%</span>
        </div>
      </div>
      </div>
    </section>
  );
}
