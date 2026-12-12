import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist';
import { useCallback, useEffect, useRef, useState } from 'react';

GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

interface MiniPdfViewerProps {
  src: string;
  title?: string;
  onClose: () => void;
  onFlipPage?: () => void;
}

/**
 * Minimal, zero-scroll embedded PDF mini-viewer with strictly left/right page navigation
 * and a clean close button — automatically adapts its frame aspect ratio to square or
 * widescreen PDF decks so pages render edge-to-edge without scrollbars or browser chrome.
 */
export function MiniPdfViewer({ src, title, onClose, onFlipPage }: MiniPdfViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfRef = useRef<PDFDocumentProxy | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);

  const [pageNum, setPageNum] = useState<number>(1);
  const [numPages, setNumPages] = useState<number>(0);
  const [pageAspect, setPageAspect] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(true);
  const [resizeTick, setResizeTick] = useState<number>(0);

  // Load PDF document once per src
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setPageNum(1);
    setNumPages(0);
    const loadingTask = getDocument({
      url: src,
      wasmUrl: '/assets/pdfjs/wasm/',
      cMapUrl: '/assets/pdfjs/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: '/assets/pdfjs/standard_fonts/',
    });
    loadingTask.promise
      .then(async (doc) => {
        if (cancelled) return;
        pdfRef.current = doc;
        try {
          const firstPage = await doc.getPage(1);
          if (!cancelled) {
            const vp = firstPage.getViewport({ scale: 1 });
            if (vp.width > 0 && vp.height > 0) {
              setPageAspect(vp.width / vp.height);
            }
          }
        } catch {
          /* Keep default aspect ratio */
        }
        if (cancelled) return;
        setNumPages(doc.numPages);
        setPageNum(1);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
      pdfRef.current = null;
      void loadingTask.destroy();
    };
  }, [src]);

  // Re-fit canvas cleanly on viewport resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setResizeTick((t) => t + 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Render active single page fitted strictly inside the non-scrolling viewport frame
  useEffect(() => {
    const doc = pdfRef.current;
    const canvas = canvasRef.current;
    const box = containerRef.current;
    if (!doc || !canvas || !box || numPages === 0) return;

    let cancelled = false;
    renderTaskRef.current?.cancel();

    void doc.getPage(pageNum).then((page) => {
      if (cancelled) return;
      const baseVp = page.getViewport({ scale: 1 });
      const availW = Math.max(180, box.clientWidth);
      const availH = Math.max(140, box.clientHeight);
      const fitScale = Math.min(availW / baseVp.width, availH / baseVp.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const renderVp = page.getViewport({ scale: fitScale * dpr });

      canvas.width = Math.floor(renderVp.width);
      canvas.height = Math.floor(renderVp.height);
      canvas.style.width = `${Math.floor(baseVp.width * fitScale)}px`;
      canvas.style.height = `${Math.floor(baseVp.height * fitScale)}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const task = page.render({ canvasContext: ctx, viewport: renderVp, canvas });
      renderTaskRef.current = task;
      task.promise.catch(() => {
        /* Ignore cancelled render task on rapid page flip */
      });
    });

    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
    };
  }, [pageNum, numPages, pageAspect, resizeTick]);

  const goPrev = useCallback(() => {
    setPageNum((p) => {
      if (p <= 1) return p;
      onFlipPage?.();
      return p - 1;
    });
  }, [onFlipPage]);

  const goNext = useCallback(() => {
    setPageNum((p) => {
      if (numPages > 0 && p >= numPages) return p;
      onFlipPage?.();
      return p + 1;
    });
  }, [numPages, onFlipPage]);

  // Left/Right arrow keys flip pages while viewer is open
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        goPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        goNext();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [goPrev, goNext]);

  const canPrev = pageNum > 1;
  const canNext = numPages > 0 && pageNum < numPages;
  const isWideDeck = pageAspect > 1.2;

  return (
    <aside
      role="dialog"
      aria-label={title ? `${title} PDF viewer` : 'PDF viewer'}
      data-ui-interactive="true"
      data-mini-pdf-viewer="true"
      style={{ aspectRatio: String(pageAspect) }}
      className={`fixed z-40 left-4 right-4 top-1/2 -translate-y-1/2 max-h-[calc(100dvh-156px)] md:left-auto md:right-8 lg:right-12 rounded-2xl overflow-hidden bg-[#070a09]/92 backdrop-blur-xl border border-white/12 shadow-[0_28px_80px_rgba(0,0,0,0.72)] flex items-center justify-center select-none ${
        isWideDeck ? 'md:w-[min(640px,46vw)]' : 'md:w-[min(520px,43vw)]'
      }`}
    >
      <div
        ref={containerRef}
        className="relative w-full h-full flex items-center justify-center overflow-hidden"
      >
        <canvas ref={canvasRef} className="block max-w-full max-h-full" />

        {loading && (
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="w-6 h-6 rounded-full border-2 border-[var(--accent)]/35 border-t-[var(--accent)] animate-spin" />
          </div>
        )}

        <button
          type="button"
          onClick={goPrev}
          disabled={!canPrev}
          aria-label="Previous page"
          className={`absolute left-3 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-9 h-9 rounded-full bg-black/62 border border-white/16 text-[var(--ink)] transition-all ${
            canPrev
              ? 'opacity-90 hover:opacity-100 hover:bg-black/84 cursor-pointer'
              : 'opacity-25 cursor-default'
          }`}
        >
          <ChevronLeft className="w-5 h-5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={goNext}
          disabled={!canNext}
          aria-label="Next page"
          className={`absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-9 h-9 rounded-full bg-black/62 border border-white/16 text-[var(--ink)] transition-all ${
            canNext
              ? 'opacity-90 hover:opacity-100 hover:bg-black/84 cursor-pointer'
              : 'opacity-25 cursor-default'
          }`}
        >
          <ChevronRight className="w-5 h-5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close PDF viewer"
          className="absolute top-3 right-3 inline-flex items-center justify-center w-8 h-8 rounded-full bg-black/62 hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] border border-white/16 text-[var(--ink)] cursor-pointer transition-colors"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
