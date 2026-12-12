// Ổ khóa cơ khí 3D kiểu bản vẽ CAD, kết xuất bằng WebGPU (tự lùi về WebGL2 nếu trình duyệt chưa hỗ trợ).
// GSAP điều khiển chuyển động: lắp ráp khi mở trang, rồi ScrollTrigger tháo từng lớp theo đúng thứ tự các lớp.
// Component nặng nên được lazy-load từ HeroTeardown.
import { useEffect, useImperativeHandle, useRef, type Ref, type RefObject } from 'react';
import { DirectionalLight, HemisphereLight, MathUtils, PerspectiveCamera, Scene, Vector3, WebGPURenderer } from 'three/webgpu';
import { useTranslation } from 'react-i18next';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { BOM_SPECS, type PartKey } from './data';
import { C, buildPadlock } from './padlockModel';

gsap.registerPlugin(ScrollTrigger);

export type PadlockHandle = { resetAngle: () => void };
export type RenderBackend = 'WebGPU' | 'WebGL2';

type Props = {
  trackRef: RefObject<HTMLElement | null>;
  onFrame: (progress: number) => void;
  onReady?: (backend: RenderBackend) => void;
  ref?: Ref<PadlockHandle>;
};

const PART_KEYS = BOM_SPECS.map((b) => b.partKey);

export default function ExplodedPadlock({ trackRef, onFrame, onReady, ref }: Props) {
  const { t } = useTranslation('landing');
  const hostRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef({ yaw: 0, pitch: 0 });

  useImperativeHandle(
    ref,
    () => ({ resetAngle: () => void gsap.to(drag.current, { yaw: 0, pitch: 0, duration: 0.9, ease: 'power3.out' }) }),
    [],
  );

  // Giữ callback mới nhất mà không dựng lại cảnh.
  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    const host = hostRef.current;
    const svg = svgRef.current;
    const track = trackRef.current;
    if (!host || !svg || !track) return;

    let disposed = false;
    const cleanups: (() => void)[] = [];
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const renderer = new WebGPURenderer({ antialias: true, alpha: true });
    const maxDpr = () => Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(maxDpr());
    renderer.setClearColor(0x000000, 0);
    const canvas = renderer.domElement;
    canvas.style.cssText = 'width:100%;height:100%;display:block;opacity:0';

    let w = host.clientWidth || 1000;
    let h = host.clientHeight || 600;
    renderer.setSize(w, h, false);

    const scene = new Scene();
    const camera = new PerspectiveCamera(32, w / h, 0.1, 100);
    camera.position.set(0, 0.25, 12.2);
    camera.lookAt(0, 0.08, 0);
    // Toon chia màu cho π. Tổng ≈ 1,2π (đo pixel: cam #C85824, mặt giấy #F0E8E0, khớp token draft-*).
    scene.add(new HemisphereLight(C.white, C.ground, 0.6 * Math.PI));
    const key = new DirectionalLight(C.white, 0.42 * Math.PI);
    key.position.set(7, 10, 8);
    scene.add(key);
    const fill = new DirectionalLight(C.white, 0.18 * Math.PI);
    fill.position.set(-8, -1, 5);
    scene.add(fill);

    const { root, parts, gears, dashMat } = buildPadlock();
    scene.add(root);

    // ===== Trạng thái hoạt cảnh (GSAP tween các object thường, vòng lặp vẽ ghép lại) =====
    const explode = Object.fromEntries(PART_KEYS.map((k) => [k, { v: 0 }])) as Record<PartKey, { v: number }>;
    const intro = Object.fromEntries(PART_KEYS.map((k) => [k, { v: reduceMotion ? 0 : 1 }])) as Record<PartKey, { v: number }>;
    const fan = { v: 0 };
    const view = { yaw: -0.46, pitch: 0.24, lift: 0, guides: 0 };
    const enter = { scale: reduceMotion ? 1 : 0.86, spin: reduceMotion ? 0 : -1.1 };

    // Cuộn trang: mỗi lớp tách ra ngay trước ngưỡng của nó, không tách cùng lúc.
    const tl = gsap.timeline({ paused: true, defaults: { ease: 'power2.inOut' } });
    tl.to(view, { yaw: 0.18, pitch: 0.18, lift: 1, duration: 1, ease: 'none' }, 0);
    tl.to(view, { guides: 1, duration: 0.2, ease: 'power1.out' }, 0.04);
    BOM_SPECS.forEach((b) => tl.to(explode[b.partKey], { v: 1, duration: 0.14 }, Math.max(0, b.threshold - 0.12)));
    tl.to(fan, { v: 1, duration: 0.16, ease: 'back.out(1.7)' }, 0.3);

    const trigger = ScrollTrigger.create({
      trigger: track,
      start: 'top top',
      end: 'bottom bottom',
      scrub: reduceMotion ? true : 0.7,
      animation: tl,
    });
    cleanups.push(() => {
      trigger.kill();
      tl.kill();
    });

    // Mở trang: các lớp bay vào lắp thành ổ khóa. Gọi sau khi shader đã biên dịch, để không bị nhảy cóc.
    const playIntro = () => {
      gsap.to(canvas, { opacity: 1, duration: reduceMotion ? 0 : 0.5, ease: 'power1.out' });
      if (reduceMotion) return;
      const introTl = gsap.timeline();
      introTl.to(enter, { scale: 1, spin: 0, duration: 1.6, ease: 'expo.out' }, 0);
      PART_KEYS.forEach((k, i) => introTl.to(intro[k], { v: 0, duration: 1.2, ease: 'expo.out' }, 0.08 * i));
      cleanups.push(() => introTl.kill());
    };

    // Kéo để xoay; rê chuột để nghiêng nhẹ.
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let yaw = 0;
    let pitch = 0;
    let parX = 0;
    let parY = 0;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      host.style.cursor = 'grabbing';
    };
    const onMove = (e: PointerEvent) => {
      if (dragging) {
        drag.current.yaw += (e.clientX - lastX) * 0.0085;
        drag.current.pitch = MathUtils.clamp(drag.current.pitch + (e.clientY - lastY) * 0.007, -0.65, 0.65);
        lastX = e.clientX;
        lastY = e.clientY;
      } else if (!reduceMotion) {
        parX = (e.clientX / window.innerWidth - 0.5) * 0.16;
        parY = (e.clientY / window.innerHeight - 0.5) * 0.1;
      }
    };
    const onUp = () => {
      dragging = false;
      host.style.cursor = '';
    };
    host.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    cleanups.push(() => {
      host.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    });

    let sized = true;
    const ro = new ResizeObserver(([e]) => {
      const nw = Math.round(e.contentRect.width);
      const nh = Math.round(e.contentRect.height);
      if (nw > 20 && nh > 20 && (nw !== w || nh !== h)) {
        w = nw;
        h = nh;
        sized = false;
      }
    });
    ro.observe(host);
    cleanups.push(() => ro.disconnect());

    let visible = true;
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
    });
    io.observe(host);
    cleanups.push(() => io.disconnect());

    // ===== Chú thích 2D bám theo điểm neo 3D =====
    const groups = BOM_SPECS.map((_, i) => svg.querySelector<SVGGElement>(`[data-callout="${i}"]`));
    const proj = new Vector3();
    const drawCallouts = (p: number) => {
      if (svg.getAttribute('viewBox') !== `0 0 ${w} ${h}`) svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      const show = window.innerWidth >= 768;
      BOM_SPECS.forEach((b, i) => {
        const g = groups[i];
        if (!g) return;
        const on = show && p >= b.threshold;
        g.style.opacity = on ? '1' : '0';
        if (!on) return;
        parts[b.partKey].anchor.getWorldPosition(proj);
        proj.project(camera);
        const sx = (proj.x * 0.5 + 0.5) * w;
        const sy = (-proj.y * 0.5 + 0.5) * h;
        const dir = b.side === 'right' ? 1 : -1;
        const ex = sx + dir * Math.max(48, (b.reach ?? 0) * h);
        const ey = MathUtils.clamp(sy + b.dy, 46, h - 46);
        const [t1, t2] = g.querySelectorAll('text');
        // Thẻ nền rộng theo dòng chữ dài nhất, và luôn nằm trọn trong khung.
        const tw = Math.max(t1.getComputedTextLength(), t2.getComputedTextLength()) + 24;
        const left = MathUtils.clamp(dir === 1 ? ex : ex - tw, 8, Math.max(8, w - tw - 8));
        const near = dir === 1 ? left : left + tw;
        const far = dir === 1 ? left + tw : left;
        const card = g.querySelector('rect')!;
        card.setAttribute('x', left.toFixed(1));
        card.setAttribute('y', (ey - 28).toFixed(1));
        card.setAttribute('width', tw.toFixed(1));
        const dot = g.querySelector('circle')!;
        dot.setAttribute('cx', sx.toFixed(1));
        dot.setAttribute('cy', sy.toFixed(1));
        g.querySelector('polyline')!.setAttribute('points', `${sx.toFixed(1)},${sy.toFixed(1)} ${near.toFixed(1)},${ey.toFixed(1)} ${far.toFixed(1)},${ey.toFixed(1)}`);
        const tx = (left + 12).toFixed(1);
        t1.setAttribute('x', tx);
        t1.setAttribute('y', (ey - 8).toFixed(1));
        t2.setAttribute('x', tx);
        t2.setAttribute('y', (ey + 19).toFixed(1));
      });
    };

    const start = performance.now();
    const frame = (now: number) => {
      if (!visible) return;
      const t = reduceMotion ? 0 : (now - start) / 1000;

      const dpr = maxDpr();
      if (dpr !== renderer.getPixelRatio()) renderer.setPixelRatio(dpr);
      if (!sized) {
        sized = true;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }

      yaw += (drag.current.yaw - yaw) * 0.12;
      pitch += (drag.current.pitch - pitch) * 0.12;

      const visH = 2 * Math.tan(MathUtils.degToRad(camera.fov) / 2) * camera.position.z;
      const split = w >= 640;
      // Điện thoại: chữ ở trên, ổ khóa đặt thấp xuống nửa dưới khung.
      const baseY = split ? 0.04 : -visH * 0.27;
      const lift = view.lift;
      root.position.set(
        (split ? visH * camera.aspect * 0.245 : 0) * (1 - lift),
        baseY * (1 - lift * 0.6) - lift * (split ? 0.95 : 0.32) + Math.sin(t * 1.25) * 0.035,
        0,
      );
      // Lắp ráp: to gấp 1,3 lần bản trước. Tháo rời: thu về cỡ vừa khung để móc khóa (bay cao nhất) không bị cắt.
      const [assembled, exploded] = w < 640 ? [0.78, 0.52] : w < 1024 ? [1.09, 0.92] : [1.25, 1.0];
      root.scale.setScalar((assembled + (exploded - assembled) * lift) * enter.scale * 0.9);
      root.rotation.y = view.yaw + enter.spin + yaw + parX;
      root.rotation.x = view.pitch + pitch + parY;

      for (const k of PART_KEYS) {
        const part = parts[k];
        const e = explode[k].v + intro[k].v * 0.7;
        part.group.position.set(part.base.x + part.delta.x * e, part.base.y + part.delta.y * e, part.base.z + part.delta.z * e);
      }
      // 3 bánh răng xòe chéo xuống phải sau khi lõi tách ra, không nấp sau mặt lõi.
      gears.forEach((g, i) => {
        const k = i + 1;
        g.rotation.z = t * (i % 2 === 0 ? 0.55 : -0.72) * (0.28 + fan.v * 1.15);
        g.position.set(fan.v * 0.64 * k, -fan.v * 0.27 * k, -0.22 - i * (0.24 + fan.v * 0.1));
      });
      dashMat.opacity = 0.68 * view.guides;

      renderer.render(scene, camera);
      const p = tl.progress();
      drawCallouts(p);
      onFrameRef.current(p);
    };

    // WebGPURenderer cần init() bất đồng bộ trước khi vẽ.
    renderer
      .init()
      .then(async () => {
        if (disposed) return;
        // Biên dịch sẵn mọi pipeline: tránh khựng 200–400 ms ở các khung hình đầu.
        await renderer.compileAsync(scene, camera);
        if (disposed) return;
        host.prepend(canvas);
        playIntro();
        const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL2';
        host.dataset.backend = backend;
        onReadyRef.current?.(backend);
        void renderer.setAnimationLoop(frame);
      })
      .catch(() => {
        if (!disposed) host.dataset.nogpu = '1';
      });

    return () => {
      disposed = true;
      cleanups.forEach((fn) => fn());
      void renderer.setAnimationLoop(null);
      scene.traverse((o) => {
        const m = o as { geometry?: { dispose: () => void }; material?: { dispose: () => void; map?: { dispose: () => void } | null } | { dispose: () => void }[] };
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        mats.forEach((mat) => {
          (mat as { map?: { dispose: () => void } | null }).map?.dispose();
          mat.dispose();
        });
      });
      renderer.dispose();
      canvas.remove();
    };
  }, [trackRef]);

  return (
    <div ref={hostRef} className="absolute inset-0 cursor-grab touch-pan-y" aria-label={t('hero.modelAria')} role="img">
      <svg ref={svgRef} className="pointer-events-none absolute inset-0 size-full overflow-visible select-none" aria-hidden="true">
        {BOM_SPECS.map((b, i) => (
          <g key={b.num} data-callout={i} style={{ opacity: 0, transition: 'opacity 0.22s ease' }}>
            <rect height="56" rx="8" className="fill-draft-paper stroke-draft-line" />
            <polyline points="0,0 0,0 0,0" fill="none" className="stroke-draft-ink" strokeWidth="1.25" />
            <circle cx="0" cy="0" r="4" className="fill-draft-orange" />
            <text className="fill-draft-ink font-draft-mono" fontSize="15" fontWeight="700">
              <tspan className="fill-draft-orange">{b.num}</tspan> / {t(`bom.${b.partKey}.name`).toUpperCase()}
            </text>
            <text className="fill-draft-ink font-draft-mono" fontSize="13">
              {t(`bom.${b.partKey}.code`)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
