import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ChapterMeta } from '../data/cv';

interface LiquidNavDockProps {
  chapters: ReadonlyArray<ChapterMeta>;
  activeIndex: number;
  onSelect: (index: number) => void;
}

interface TabRect {
  left: number;
  right: number;
  width: number;
  cx: number;
  cy: number;
  height: number;
}

const PAD_X = 28;
const PAD_Y = 22;

/**
 * Unboxed floating horizon navigation with a living SVG-gooey metaball amoeba indicator.
 * Zero outer container, zero arrows — clicking any section launches a leading pseudopod
 * while the trailing body stretches with volume-conserving waist pinch and elastic jelly settle.
 */
export function LiquidNavDock({ chapters, activeIndex, onSelect }: LiquidNavDockProps) {
  const navRef = useRef<HTMLElement | null>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const rectsRef = useRef<TabRect[]>([]);

  // Direct SVG primitive refs for zero-React-rerender 60fps spring animation
  const leadBodyRef = useRef<SVGRectElement | null>(null);
  const trailBodyRef = useRef<SVGRectElement | null>(null);
  const neckRef = useRef<SVGRectElement | null>(null);
  const lobeLeftRef = useRef<SVGEllipseElement | null>(null);
  const lobeRightRef = useRef<SVGEllipseElement | null>(null);
  const dropletARef = useRef<SVGCircleElement | null>(null);
  const dropletBRef = useRef<SVGCircleElement | null>(null);

  const activeIdxRef = useRef(activeIndex);
  const hoverIdxRef = useRef<number | null>(null);
  activeIdxRef.current = activeIndex;

  const [navSize, setNavSize] = useState<{ w: number; h: number }>({ w: 460, h: 40 });

  // Measure button geometry relative to nav container
  const measure = () => {
    const nav = navRef.current;
    if (!nav) return;
    const w = Math.max(1, nav.offsetWidth);
    const h = Math.max(1, nav.offsetHeight);
    setNavSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));

    const nextRects: TabRect[] = chapters.map((_, idx) => {
      const btn = btnRefs.current[idx];
      if (!btn) {
        return { left: 0, right: 64, width: 64, cx: 32, cy: h * 0.5, height: h };
      }
      const left = btn.offsetLeft;
      const width = btn.offsetWidth;
      const height = btn.offsetHeight;
      return {
        left,
        right: left + width,
        width,
        cx: left + width * 0.5,
        cy: btn.offsetTop + height * 0.5,
        height,
      };
    });
    rectsRef.current = nextRects;
  };

  useLayoutEffect(() => {
    measure();
    const nav = navRef.current;
    if (!nav) return;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(nav);
    window.addEventListener('resize', measure);
    document.fonts?.ready.then(measure).catch(() => {});
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapters.length]);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Dual-spring state: leading pseudopod (fast) + trailing body (elastic lag)
    let initialized = false;
    let leadL = 0;
    let leadR = 72;
    let leadVL = 0;
    let leadVR = 0;

    let trailL = 0;
    let trailR = 72;
    let trailVL = 0;
    let trailVR = 0;

    let dropACx = 36;
    let dropBCx = 36;

    let rafId = 0;
    let lastMs = performance.now();
    let elapsed = 0;
    let paused = document.hidden;

    const applyRect = (
      el: SVGRectElement | null,
      x: number,
      y: number,
      w: number,
      h: number,
      rx: number
    ) => {
      if (!el) return;
      el.setAttribute('x', (PAD_X + x).toFixed(2));
      el.setAttribute('y', (PAD_Y + y).toFixed(2));
      el.setAttribute('width', Math.max(4, w).toFixed(2));
      el.setAttribute('height', Math.max(4, h).toFixed(2));
      el.setAttribute('rx', rx.toFixed(2));
    };

    const tick = (nowMs: number) => {
      if (paused) return;
      rafId = window.requestAnimationFrame(tick);

      const dt = Math.min(0.035, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      elapsed += dt;

      const rects = rectsRef.current;
      const target = rects[activeIdxRef.current];
      if (!target) return;

      // Subtle living pseudopod lean toward a hovered neighbor button
      let hoverBiasL = 0;
      let hoverBiasR = 0;
      const hoverIdx = hoverIdxRef.current;
      if (hoverIdx !== null && hoverIdx !== activeIdxRef.current && rects[hoverIdx]) {
        const dir = hoverIdx > activeIdxRef.current ? 1 : -1;
        if (dir > 0) hoverBiasR = 4.5;
        else hoverBiasL = -4.5;
      }

      const tgtL = target.left + hoverBiasL;
      const tgtR = target.right + hoverBiasR;

      if (!initialized || prefersReduced) {
        leadL = tgtL;
        leadR = tgtR;
        trailL = tgtL;
        trailR = tgtR;
        dropACx = target.cx;
        dropBCx = target.cx;
        leadVL = leadVR = trailVL = trailVR = 0;
        initialized = true;
      } else {
        // Directional asymmetry: whichever edge leads the jump springs MUCH faster than the trailing edge!
        const movingRight = (tgtL + tgtR) * 0.5 > (leadL + leadR) * 0.5 + 1.5;
        const movingLeft = (tgtL + tgtR) * 0.5 < (leadL + leadR) * 0.5 - 1.5;

        // Leading body spring (quick pseudopod reach with juicy overshoot)
        const kLeadL = movingLeft ? 340 : 195;
        const kLeadR = movingRight ? 340 : 195;
        const dLead = 20.5;

        leadVL += ((tgtL - leadL) * kLeadL - leadVL * dLead) * dt;
        leadVR += ((tgtR - leadR) * kLeadR - leadVR * dLead) * dt;
        leadL += leadVL * dt;
        leadR += leadVR * dt;

        // Trailing body spring (slower elastic peel-off -> creates dramatic organic stretch!)
        const kTrailL = movingRight ? 105 : 210;
        const kTrailR = movingLeft ? 105 : 210;
        const dTrail = 16.5;

        trailVL += ((tgtL - trailL) * kTrailL - trailVL * dTrail) * dt;
        trailVR += ((tgtR - trailR) * kTrailR - trailVR * dTrail) * dt;
        trailL += trailVL * dt;
        trailR += trailVR * dt;
      }

      const cy = target.cy;
      const baseH = Math.max(24, target.height - 2);

      const leadW = Math.max(18, leadR - leadL);
      const trailW = Math.max(18, trailR - trailL);
      const spanL = Math.min(leadL, trailL);
      const spanR = Math.max(leadR, trailR);
      const spanW = Math.max(leadW, spanR - spanL);

      // Measure how far the amoeba is currently stretched beyond the target button width
      const excessStretch = Math.max(0, spanW - target.width);
      const stretchNorm = Math.min(1, excessStretch / Math.max(60, target.width * 1.45));

      // Volume conservation: as the amoeba stretches horizontally, its connecting waist pinches thin
      // while the leading pseudopod swells organically!
      const neckH = baseH * (0.86 - stretchNorm * 0.52);
      const leadH = baseH * (1.0 + Math.sin(stretchNorm * Math.PI) * 0.14);
      const trailH = baseH * (0.94 - stretchNorm * 0.24);

      // Gentle living amoeba breathing at rest (subtle asymmetrical bio-pulse)
      const breathAmp = prefersReduced ? 0 : 1.0 - stretchNorm * 0.6;
      const b1x = Math.sin(elapsed * 2.1) * 2.4 * breathAmp;
      const b1y = Math.cos(elapsed * 1.7) * 1.5 * breathAmp;
      const b2x = Math.cos(elapsed * 2.5 + 1.4) * 2.6 * breathAmp;
      const b2y = Math.sin(elapsed * 2.0 + 0.9) * 1.6 * breathAmp;

      // 1. Connecting protoplasmic neck spanning lead <-> trail
      applyRect(neckRef.current, spanL + 3, cy - neckH * 0.5, Math.max(6, spanW - 6), neckH, neckH * 0.5);

      // 2. Leading pseudopod body
      applyRect(leadBodyRef.current, leadL, cy - leadH * 0.5, leadW, leadH, leadH * 0.5);

      // 3. Trailing body mass (melts back into lead on settle)
      applyRect(trailBodyRef.current, trailL, cy - trailH * 0.5, trailW, trailH, trailH * 0.5);

      // 4. Twin organic living side lobes (gives the settled shape a subtly undulating bio-contour)
      const leadCx = (leadL + leadR) * 0.5;
      if (lobeLeftRef.current) {
        lobeLeftRef.current.setAttribute('cx', (PAD_X + leadL + leadW * 0.28 + b1x).toFixed(2));
        lobeLeftRef.current.setAttribute('cy', (PAD_Y + cy + b1y).toFixed(2));
        lobeLeftRef.current.setAttribute('rx', Math.max(10, leadW * 0.34).toFixed(2));
        lobeLeftRef.current.setAttribute('ry', (leadH * 0.52).toFixed(2));
      }
      if (lobeRightRef.current) {
        lobeRightRef.current.setAttribute('cx', (PAD_X + leadL + leadW * 0.72 + b2x).toFixed(2));
        lobeRightRef.current.setAttribute('cy', (PAD_Y + cy + b2y).toFixed(2));
        lobeRightRef.current.setAttribute('rx', Math.max(10, leadW * 0.34).toFixed(2));
        lobeRightRef.current.setAttribute('ry', (leadH * 0.52).toFixed(2));
      }

      // 5. Two trailing liquid micro-droplets that pinch off & get pulled back during long leaps!
      const trailCx = (trailL + trailR) * 0.5;
      const dropEaseA = 1 - Math.exp(-dt * 11);
      const dropEaseB = 1 - Math.exp(-dt * 8.5);
      dropACx += (trailCx + (leadCx - trailCx) * 0.38 - dropACx) * dropEaseA;
      dropBCx += (trailCx + (leadCx - trailCx) * 0.16 - dropBCx) * dropEaseB;

      const dropAR = stretchNorm > 0.04 ? (4.5 + stretchNorm * 6.5) : 0.01;
      const dropBR = stretchNorm > 0.12 ? (3.5 + stretchNorm * 5.2) : 0.01;
      if (dropletARef.current) {
        dropletARef.current.setAttribute('cx', (PAD_X + dropACx).toFixed(2));
        dropletARef.current.setAttribute('cy', (PAD_Y + cy + Math.sin(elapsed * 8.5) * 2.2 * stretchNorm).toFixed(2));
        dropletARef.current.setAttribute('r', dropAR.toFixed(2));
      }
      if (dropletBRef.current) {
        dropletBRef.current.setAttribute('cx', (PAD_X + dropBCx).toFixed(2));
        dropletBRef.current.setAttribute('cy', (PAD_Y + cy - Math.cos(elapsed * 7.2) * 2.4 * stretchNorm).toFixed(2));
        dropletBRef.current.setAttribute('r', dropBR.toFixed(2));
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        paused = true;
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (paused) {
        paused = false;
        lastMs = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    if (!paused) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const svgW = navSize.w + PAD_X * 2;
  const svgH = navSize.h + PAD_Y * 2;

  return (
    <nav
      ref={navRef}
      data-ui-interactive="true"
      aria-label="Living CV chapters"
      className="relative pointer-events-auto inline-flex items-center gap-0.5 sm:gap-2 max-w-full"
    >
      {/* Living Gooey Metaball Amoeba Layer (unboxed, strictly behind crisp text labels) */}
      <svg
        width={svgW}
        height={svgH}
        viewBox={`0 0 ${svgW} ${svgH}`}
        aria-hidden="true"
        className="pointer-events-none absolute overflow-visible"
        style={{
          left: -PAD_X,
          top: -PAD_Y,
          width: svgW,
          height: svgH,
          zIndex: 0,
        }}
      >
        <defs>
          <filter
            id="bk-amoeba-goo"
            x="-20%"
            y="-40%"
            width="140%"
            height="180%"
            colorInterpolationFilters="sRGB"
          >
            <feGaussianBlur in="SourceGraphic" stdDeviation="6.5" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -10"
              result="goo"
            />
          </filter>
        </defs>

        <g filter="url(#bk-amoeba-goo)" fill="#aaf714">
          <rect ref={neckRef} x={PAD_X} y={PAD_Y} width="64" height="30" rx="15" />
          <rect ref={trailBodyRef} x={PAD_X} y={PAD_Y} width="64" height="32" rx="16" />
          <rect ref={leadBodyRef} x={PAD_X} y={PAD_Y} width="64" height="34" rx="17" />
          <ellipse ref={lobeLeftRef} cx={PAD_X + 20} cy={PAD_Y + 18} rx="16" ry="15" />
          <ellipse ref={lobeRightRef} cx={PAD_X + 44} cy={PAD_Y + 18} rx="16" ry="15" />
          <circle ref={dropletARef} cx={PAD_X + 32} cy={PAD_Y + 18} r="0.01" />
          <circle ref={dropletBRef} cx={PAD_X + 32} cy={PAD_Y + 18} r="0.01" />
        </g>
      </svg>

      {chapters.map((ch, idx) => {
        const active = idx === activeIndex;
        return (
          <button
            key={ch.id}
            ref={(el) => {
              btnRefs.current[idx] = el;
            }}
            type="button"
            onClick={() => onSelect(idx)}
            onMouseEnter={() => {
              hoverIdxRef.current = idx;
            }}
            onMouseLeave={() => {
              if (hoverIdxRef.current === idx) hoverIdxRef.current = null;
            }}
            aria-current={active ? 'page' : undefined}
            className={`relative z-10 px-2.5 sm:px-4 py-1.5 sm:py-2 bg-transparent border-0 text-[11px] sm:text-[13.5px] tracking-[0.01em] whitespace-nowrap cursor-pointer shrink-0 transition-colors duration-200 ${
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
