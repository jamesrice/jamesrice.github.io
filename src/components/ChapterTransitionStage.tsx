import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { ChapterId } from '../data/cv';

interface ChapterTransitionStageProps {
  chapter: ChapterId;
  renderChapter: (chapter: ChapterId) => ReactNode;
  onTransitionComplete?: () => void;
}

interface PixelParticle {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  cx: number;
  cy: number;
  size: number;
  delay: number;
  dur: number;
  color: string;
  alpha: number;
}

/**
 * Orchestrates left-column narrative transitions across sections:
 *  - Spawns crisp luminous pixels across a full-viewport fixed canvas sampled from the exact DOM
 *    layout rects of the incoming headline, copy, pills, and cards — flying in and assembling
 *    cleanly into place on every section visit while the outgoing copy dissolves cleanly.
 */
export function ChapterTransitionStage({
  chapter,
  renderChapter,
  onTransitionComplete,
}: ChapterTransitionStageProps) {
  const incomingRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number>(0);
  const prevChapterRef = useRef<ChapterId>(chapter);
  const onCompleteRef = useRef(onTransitionComplete);
  onCompleteRef.current = onTransitionComplete;

  const [activeChapter, setActiveChapter] = useState<ChapterId>(chapter);
  const [exitingChapter, setExitingChapter] = useState<ChapterId | null>(null);
  const [transitionId, setTransitionId] = useState<number>(1);
  const [pixelActive, setPixelActive] = useState<boolean>(false);

  // Always play the full Pixel-Assembly transition every single time a section changes!
  useEffect(() => {
    const prev = prevChapterRef.current;
    if (chapter === prev) return;
    prevChapterRef.current = chapter;
    setExitingChapter(prev);
    setActiveChapter(chapter);
    setTransitionId((n) => n + 1);
  }, [chapter]);

  // Dedicated cleanup timer keyed on exitingChapter/transitionId so React never cancels it on activeChapter update
  useEffect(() => {
    if (!exitingChapter) return;
    const exitTimer = window.setTimeout(() => {
      setExitingChapter(null);
    }, 340);
    return () => window.clearTimeout(exitTimer);
  }, [exitingChapter, transitionId]);

  // Run the full-viewport high-DPI canvas Pixel-Fly-In Assembly every single time!
  useLayoutEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setPixelActive(false);
      onCompleteRef.current?.();
      return;
    }

    const incoming = incomingRef.current;
    const canvas = canvasRef.current;
    if (!incoming || !canvas) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isNarrow = vw < 740;
    const dpr = Math.min(window.devicePixelRatio || 1, isNarrow ? 1.5 : 2);

    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(vh * dpr);
    canvas.style.width = `${vw}px`;
    canvas.style.height = `${vh}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Sample actual rendered viewport rects inside the incoming chapter
    const targets = incoming.querySelectorAll('h1, h2, h3, p, button, a, li');
    const particles: PixelParticle[] = [];
    const maxParticles = isNarrow ? 460 : 1100;

    const rects: Array<{
      x: number;
      y: number;
      w: number;
      h: number;
      isHeading: boolean;
      isAccent: boolean;
      isGold: boolean;
    }> = [];

    targets.forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width < 6 || r.height < 6 || r.bottom < 0 || r.top > vh) return;
      const tag = el.tagName;
      const cls = typeof el.className === 'string' ? el.className : '';
      const isHeading = tag === 'H1' || tag === 'H2';
      const isAccent = cls.includes('--accent');
      const isGold = cls.includes('--gold');
      rects.push({
        x: r.left,
        y: r.top,
        w: r.width,
        h: Math.min(r.height, 260),
        isHeading,
        isAccent,
        isGold,
      });
    });

    if (rects.length === 0) {
      onCompleteRef.current?.();
      return;
    }

    // Deterministic fast PRNG per transition
    let seed = (transitionId * 2654435761) | 0;
    const rand = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    const totalArea = rects.reduce((acc, r) => acc + r.w * r.h * (r.isHeading ? 2.6 : 1.0), 0) || 1;
    const minY = Math.min(...rects.map((r) => r.y));
    const maxY = Math.max(...rects.map((r) => r.y + r.h));
    const spanY = Math.max(180, maxY - minY);

    for (const r of rects) {
      const share = (r.w * r.h * (r.isHeading ? 2.6 : 1.0)) / totalArea;
      const count = Math.max(r.isHeading ? 110 : 14, Math.min(280, Math.round(share * maxParticles)));

      for (let i = 0; i < count; i++) {
        if (particles.length >= maxParticles) break;
        const tx = r.x + rand() * r.w;
        const ty = r.y + rand() * r.h;

        // Swarming flight origin: sweep in organically from offscreen left/top/right space
        const fromLeft = rand() < 0.62;
        const angle = fromLeft
          ? Math.PI + (rand() - 0.5) * 1.15
          : (rand() - 0.5) * Math.PI * 1.5;
        const dist = 120 + rand() * 340;
        const sx = tx + Math.cos(angle) * dist;
        const sy = ty + Math.sin(angle) * dist * 0.65 - 18;

        const cx = (sx + tx) * 0.5 + (rand() - 0.5) * 110;
        const cy = (sy + ty) * 0.5 + (rand() - 0.5) * 85;

        const normY = Math.max(0, Math.min(1, (ty - minY) / spanY));
        const delay = normY * 0.1 + rand() * 0.09;
        const dur = 0.36 + rand() * 0.18;

        let color = '#f1f5f0';
        if (r.isAccent || rand() < 0.12) color = '#aaf714';
        else if (r.isGold || rand() < 0.06) color = '#d4a259';
        else if (!r.isHeading && rand() < 0.4) color = '#c7d2c9';

        particles.push({
          sx,
          sy,
          tx,
          ty,
          cx,
          cy,
          size: r.isHeading ? 2.4 + rand() * 2.2 : 1.7 + rand() * 1.7,
          delay,
          dur,
          color,
          alpha: r.isHeading ? 0.96 : 0.74,
        });
      }
    }

    setPixelActive(true);
    const startMs = performance.now();
    const totalMs = 680;

    const tick = (nowMs: number) => {
      const elapsedSec = (nowMs - startMs) / 1000;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);

      let anyAlive = false;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const localT = (elapsedSec - p.delay) / p.dur;
        if (localT < 0) {
          anyAlive = true;
          continue;
        }
        if (localT >= 1.18) continue;

        anyAlive = true;
        const clamped = Math.min(1, localT);
        const ease = 1 - Math.pow(1 - clamped, 5);
        const inv = 1 - ease;

        const x = inv * inv * p.sx + 2 * inv * ease * p.cx + ease * ease * p.tx;
        const y = inv * inv * p.sy + 2 * inv * ease * p.cy + ease * ease * p.ty;

        const fadeIn = Math.min(1, clamped * 4.5);
        const fadeOut = localT > 0.74 ? Math.max(0, 1 - (localT - 0.74) / 0.44) : 1;
        const a = p.alpha * fadeIn * fadeOut;

        if (a > 0.01) {
          ctx.globalAlpha = a;
          ctx.fillStyle = p.color;
          const sz = p.size * (1.35 - 0.45 * ease);
          ctx.fillRect(Math.round(x), Math.round(y), sz, sz);
        }
      }

      if (anyAlive && nowMs - startMs < totalMs + 160) {
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, vw, vh);
        setPixelActive(false);
        onCompleteRef.current?.();
      }
    };

    rafRef.current = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafRef.current);
      ctx.clearRect(0, 0, vw, vh);
    };
  }, [activeChapter, transitionId]);

  return (
    <div className="relative">
      {/* Outgoing section copy dissolves cleanly as incoming pixels assemble */}
      {exitingChapter && (
        <div
          key={`exit-${exitingChapter}-${transitionId}`}
          className="bk-copy-ethereal-exit absolute inset-x-0 top-0 pointer-events-none select-none"
          aria-hidden="true"
        >
          {renderChapter(exitingChapter)}
        </div>
      )}

      {/* Incoming section copy: always assembles via pixelation */}
      <div
        ref={incomingRef}
        key={`enter-${activeChapter}-${transitionId}`}
        className="bk-copy-pixel-reveal"
      >
        {renderChapter(activeChapter)}
      </div>

      {/* Full-viewport high-DPI pixel-assembly overlay */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-30 transition-opacity duration-200 ${
          pixelActive ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
}
