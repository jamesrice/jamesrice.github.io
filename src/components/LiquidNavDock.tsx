import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ChapterMeta } from '../data/cv';

interface LiquidNavDockProps {
  chapters: ReadonlyArray<ChapterMeta>;
  activeIndex: number;
  onSelect: (index: number) => void;
}

interface TabRect {
  left: number;
  width: number;
  top: number;
  height: number;
  cx: number;
  cy: number;
}

const PAD_X = 36;
const PAD_Y = 34;

/**
 * Unboxed floating horizon navigation with Cortisol arc-string reverberation echoes.
 * - At rest: a 100% solid, motionless fixed rounded pill (#aaf714) — zero idle motion or CPU usage.
 * - On section change: glides smoothly into the new position while plucking glowing neon-lime
 *   acoustic arc-string harmonics & fading reverberation echo lines between the old and new
 *   positions, which ring out and fade cleanly to transparent once settled.
 */
export function LiquidNavDock({ chapters, activeIndex, onSelect }: LiquidNavDockProps) {
  const navRef = useRef<HTMLElement | null>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const rectsRef = useRef<TabRect[]>([]);
  const prevIndexRef = useRef<number>(activeIndex);
  const activeIndexRef = useRef<number>(activeIndex);
  activeIndexRef.current = activeIndex;
  const rafRef = useRef<number>(0);
  const animatingRef = useRef<boolean>(false);

  const [navSize, setNavSize] = useState<{ w: number; h: number }>({ w: 460, h: 40 });

  const readRects = (): { w: number; h: number; rects: TabRect[] } | null => {
    const nav = navRef.current;
    if (!nav) return null;
    const w = Math.max(1, nav.offsetWidth);
    const h = Math.max(1, nav.offsetHeight);
    const rects: TabRect[] = chapters.map((_, idx) => {
      const btn = btnRefs.current[idx];
      if (!btn) {
        return { left: 0, width: 64, top: 0, height: h, cx: 32, cy: h * 0.5 };
      }
      const left = btn.offsetLeft;
      const width = btn.offsetWidth;
      const top = btn.offsetTop;
      const height = btn.offsetHeight;
      return { left, width, top, height, cx: left + width * 0.5, cy: top + height * 0.5 };
    });
    rectsRef.current = rects;
    return { w, h, rects };
  };

  const measureAndSync = () => {
    const measured = readRects();
    if (!measured) return;
    setNavSize((prev) =>
      prev.w === measured.w && prev.h === measured.h ? prev : { w: measured.w, h: measured.h }
    );
    // Only snap pill position on mount/resize when NOT mid-transition
    if (!animatingRef.current && pillRef.current) {
      const current = measured.rects[activeIndexRef.current];
      if (current) {
        pillRef.current.style.transform = `translate3d(${current.left}px, ${current.top}px, 0)`;
        pillRef.current.style.width = `${current.width}px`;
        pillRef.current.style.height = `${current.height}px`;
        pillRef.current.style.opacity = '1';
      }
    }
  };

  useLayoutEffect(() => {
    measureAndSync();
    const nav = navRef.current;
    if (!nav) return;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measureAndSync) : null;
    ro?.observe(nav);
    window.addEventListener('resize', measureAndSync);
    document.fonts?.ready.then(measureAndSync).catch(() => {});
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measureAndSync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapters.length]);

  // Fire Cortisol arc-string reverberation echoes on EVERY section position shift (never cancelled by resize!)
  useEffect(() => {
    const fromIdx = prevIndexRef.current;
    prevIndexRef.current = activeIndex;

    const measured = readRects();
    const pill = pillRef.current;
    const canvas = canvasRef.current;
    if (!measured || !pill) return;

    const fromRect = measured.rects[fromIdx];
    const toRect = measured.rects[activeIndex];
    if (!toRect) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (fromIdx === activeIndex || !fromRect || !canvas || prefersReduced) {
      animatingRef.current = false;
      pill.style.transform = `translate3d(${toRect.left}px, ${toRect.top}px, 0)`;
      pill.style.width = `${toRect.width}px`;
      pill.style.height = `${toRect.height}px`;
      pill.style.opacity = '1';
      return;
    }

    window.cancelAnimationFrame(rafRef.current);
    animatingRef.current = true;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const cssW = measured.w + PAD_X * 2;
    const cssH = measured.h + PAD_Y * 2;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;

    const startMs = performance.now();
    const travelSec = 0.34;
    const totalSec = 0.86;
    const spanDist = Math.abs(toRect.cx - fromRect.cx);
    const dir = toRect.cx >= fromRect.cx ? 1 : -1;
    const baseAmp = Math.min(20, 7 + spanDist * 0.055);
    const sparkU = 0.42 + ((activeIndex * 17 + fromIdx * 7) % 24) / 100;

    // 5 harmonic reverberation echo string layers (matching Cortisol arc-string standing waves)
    const echoModes = [
      { harmonic: 1, freq: 18, phase: 0.0, ampMul: 1.0, width: 1.5, alpha: 0.48, color: '#b8ff3b' },
      { harmonic: 2, freq: 24, phase: 1.2, ampMul: 0.72, width: 1.2, alpha: 0.34, color: '#9df214' },
      { harmonic: 1, freq: 14, phase: 2.6, ampMul: -0.84, width: 1.1, alpha: 0.24, color: '#aaf714' },
      { harmonic: 3, freq: 31, phase: 0.7, ampMul: 0.46, width: 0.9, alpha: 0.18, color: '#e6ff9a' },
      { harmonic: 2, freq: 20, phase: 3.8, ampMul: -0.58, width: 0.8, alpha: 0.13, color: '#7ad40e' },
    ];

    const drawGlowingNode = (cx: number, cy: number, radius: number, alpha: number) => {
      if (alpha <= 0.01) return;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      g.addColorStop(0, `rgba(248, 255, 224, ${alpha.toFixed(3)})`);
      g.addColorStop(0.28, `rgba(170, 247, 20, ${(alpha * 0.85).toFixed(3)})`);
      g.addColorStop(0.65, `rgba(130, 220, 16, ${(alpha * 0.24).toFixed(3)})`);
      g.addColorStop(1, 'rgba(170, 247, 20, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
    };

    const tick = (nowMs: number) => {
      const t = (nowMs - startMs) / 1000;

      // 1. Glide the solid rounded pill smoothly into the new active section and lock fixed
      const moveU = Math.min(1, t / travelSec);
      const easeMove = 1 - Math.pow(1 - moveU, 4);
      const curLeft = fromRect.left + (toRect.left - fromRect.left) * easeMove;
      const curWidth = fromRect.width + (toRect.width - fromRect.width) * easeMove;
      const curTop = fromRect.top + (toRect.top - fromRect.top) * easeMove;
      const curHeight = fromRect.height + (toRect.height - fromRect.height) * easeMove;

      pill.style.transform = `translate3d(${curLeft.toFixed(2)}px, ${curTop.toFixed(2)}px, 0)`;
      pill.style.width = `${curWidth.toFixed(2)}px`;
      pill.style.height = `${curHeight.toFixed(2)}px`;
      // Slightly ethereal during peak dash, solidifies to full 1.0 as it lands
      pill.style.opacity = (0.76 + 0.24 * Math.min(1, moveU * 1.15)).toFixed(3);

      // 2. Render Cortisol arc-string reverberation echo lines on high-DPI canvas
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      if (t < totalSec) {
        // Envelope: instant energetic pluck -> smooth acoustic reverberation fade after arrival
        const attack = Math.min(1, t / 0.045);
        const decay = Math.exp(-Math.max(0, t - 0.14) * 5.2);
        const fadeOut = t > totalSec - 0.22 ? Math.max(0, (totalSec - t) / 0.22) : 1;
        const env = attack * decay * fadeOut;

        if (env > 0.008) {
          const x0 = PAD_X + fromRect.cx;
          const y0 = PAD_Y + fromRect.cy;
          // Destination tip leads cleanly with the arriving pill center
          const tipCx = fromRect.cx + (toRect.cx - fromRect.cx) * Math.min(1, easeMove * 1.04);
          const x1 = PAD_X + tipCx;
          const y1 = PAD_Y + toRect.cy;
          const dx = x1 - x0;
          const dy = y1 - y0;
          const segs = 44;

          ctx.globalCompositeOperation = 'lighter';
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';

          // A. 5 layered reverberating harmonic echo arcs (translucent standing-wave echoes)
          for (let m = 0; m < echoModes.length; m++) {
            const mode = echoModes[m];
            const waveTime = Math.sin(t * mode.freq + mode.phase);
            const echoAmp = baseAmp * mode.ampMul * (0.45 + 0.55 * waveTime) * (0.35 + 0.65 * decay);

            ctx.beginPath();
            for (let s = 0; s <= segs; s++) {
              const u = s / segs;
              const pinch = Math.sin(u * Math.PI);
              const standing = Math.sin(u * Math.PI * mode.harmonic);
              const px = x0 + dx * u;
              const py = y0 + dy * u + standing * pinch * echoAmp;
              if (s === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.strokeStyle = mode.color;
            ctx.lineWidth = mode.width;
            ctx.globalAlpha = mode.alpha * env;
            ctx.stroke();
          }

          // B. Primary glowing Cortisol arc-string spine (outer bloom + mid neon + incandescent white-lime filament)
          const mainAmp = baseAmp * 0.34 * Math.sin(t * 21.0) * decay;
          const traceMain = () => {
            ctx.beginPath();
            for (let s = 0; s <= segs; s++) {
              const u = s / segs;
              const pinch = Math.sin(u * Math.PI);
              const sway = Math.sin(u * Math.PI * 2 + t * 9.0) * 0.32 + 0.68;
              const px = x0 + dx * u;
              const py = y0 + dy * u + pinch * sway * mainAmp;
              if (s === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
          };

          // Wide soft green aura
          traceMain();
          ctx.strokeStyle = '#8ef012';
          ctx.lineWidth = 7.5;
          ctx.globalAlpha = 0.2 * env;
          ctx.stroke();

          // Crisp lime string body
          traceMain();
          ctx.strokeStyle = '#c4ff48';
          ctx.lineWidth = 2.4;
          ctx.globalAlpha = 0.68 * env;
          ctx.stroke();

          // Razor white-hot inner filament
          traceMain();
          ctx.strokeStyle = '#f5ffd6';
          ctx.lineWidth = 1.05;
          ctx.globalAlpha = 0.88 * env;
          ctx.stroke();

          // C. Subtle harmonic scale ticks & delicate electric micro-branch during early pluck peak
          const tickAlpha = 0.34 * env * Math.max(0, 1 - t / 0.55);
          if (tickAlpha > 0.02 && Math.abs(dx) > 28) {
            ctx.strokeStyle = '#dfff8c';
            ctx.lineWidth = 0.85;
            ctx.globalAlpha = tickAlpha;
            const ticks = Math.max(5, Math.min(11, Math.round(Math.abs(dx) / 34)));
            for (let k = 1; k < ticks; k++) {
              const u = k / ticks;
              const px = x0 + dx * u;
              const py = y0 + dy * u + Math.sin(u * Math.PI) * mainAmp * 0.7;
              const hTick = (k % 2 === 0 ? 4.5 : 2.6) * Math.sin(u * Math.PI);
              ctx.beginPath();
              ctx.moveTo(px, py - hTick);
              ctx.lineTo(px, py + hTick);
              ctx.stroke();
            }
          }

          if (t < 0.3 && Math.abs(dx) > 36) {
            const sparkEnv = Math.sin((t / 0.3) * Math.PI) * env;
            const sx = x0 + dx * sparkU;
            const sy = y0 + dy * sparkU + Math.sin(sparkU * Math.PI) * mainAmp;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx + dir * 5, sy + 7);
            ctx.lineTo(sx - dir * 4, sy + 13);
            ctx.lineTo(sx + dir * 3, sy + 19);
            ctx.strokeStyle = '#eaff99';
            ctx.lineWidth = 1.1;
            ctx.globalAlpha = 0.72 * sparkEnv;
            ctx.stroke();
            drawGlowingNode(sx + dir * 3, sy + 19, 6, 0.58 * sparkEnv);
          }

          // D. Glowing acoustic anchor flares at departure and arrival
          drawGlowingNode(x0, y0, 14, 0.72 * env * Math.max(0, 1 - t * 1.8));
          drawGlowingNode(x1, y1, 16, 0.85 * env);
        }

        ctx.restore();
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        // Fully settled: canvas completely empty, pill 100% solid & fixed, RAF stopped!
        ctx.restore();
        animatingRef.current = false;
        pill.style.transform = `translate3d(${toRect.left}px, ${toRect.top}px, 0)`;
        pill.style.width = `${toRect.width}px`;
        pill.style.height = `${toRect.height}px`;
        pill.style.opacity = '1';
      }
    };

    rafRef.current = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafRef.current);
      animatingRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);

  const canvasW = navSize.w + PAD_X * 2;
  const canvasH = navSize.h + PAD_Y * 2;

  return (
    <nav
      ref={navRef}
      data-ui-interactive="true"
      aria-label="Living CV chapters"
      className="relative pointer-events-auto inline-flex items-center gap-0 min-[390px]:gap-0.5 sm:gap-2 max-w-full"
    >
      {/* Cortisol Arc-String Reverberation Echo Canvas (active ONLY during section shift, cleared at rest) */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute"
        style={{
          left: -PAD_X,
          top: -PAD_Y,
          width: canvasW,
          height: canvasH,
          zIndex: 1,
        }}
      />

      {/* Fixed Solid Rounded Active Shape (motionless at rest, glides cleanly on click) */}
      <div
        ref={pillRef}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 rounded-full bg-[var(--accent)]"
        style={{
          zIndex: 2,
          willChange: 'transform, width, opacity',
        }}
      />

      {chapters.map((ch, idx) => {
        const active = idx === activeIndex;
        return (
          <button
            key={ch.id}
            ref={(el) => {
              btnRefs.current[idx] = el;
            }}
            type="button"
            data-label={ch.navLabel}
            onClick={() => onSelect(idx)}
            aria-current={active ? 'page' : undefined}
            className={`relative z-10 inline-flex flex-col items-center justify-center px-[6px] min-[360px]:px-2 sm:px-4 py-1.5 sm:py-2 bg-transparent border-0 text-[10px] min-[360px]:text-[11px] sm:text-[13.5px] tracking-[0.01em] whitespace-nowrap cursor-pointer shrink-0 transition-colors duration-200 after:content-[attr(data-label)] after:h-0 after:invisible after:overflow-hidden after:font-extrabold after:pointer-events-none after:select-none ${
              active
                ? 'text-[var(--accent-ink)] font-extrabold'
                : 'text-[#cfd9d1] hover:text-[var(--ink)] font-semibold [text-shadow:0_1px_12px_rgba(0,0,0,0.9)]'
            }`}
          >
            {ch.navLabel}
          </button>
        );
      })}
    </nav>
  );
}
