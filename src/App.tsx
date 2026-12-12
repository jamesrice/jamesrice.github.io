import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AmbientAudioEngine } from './audio/ambientAudio';
import { ChapterView } from './components/ChapterView';
import { MiniPdfViewer } from './components/MiniPdfViewer';
import { CHAPTERS, UNLOCK_MINI_FRAGMENT } from './data/cv';
import {
  createBacklandsStage,
  type BacklandsStageController,
  type StageTelemetry,
} from './engine/BacklandsStage';

function getInitialChapterIndex(): number {
  const params = new URLSearchParams(window.location.search);
  const rawSpace = params.get('space')?.toLowerCase();
  const space = rawSpace === 'talks' ? 'fragments' : rawSpace;
  if (space) {
    const idx = CHAPTERS.findIndex((c) => c.id === space);
    if (idx >= 0) return idx;
  }
  const ch = Number(params.get('chapter'));
  if (!Number.isNaN(ch) && ch >= 1 && ch <= CHAPTERS.length) return ch - 1;
  return 0;
}

export function App() {
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const stageCtrlRef = useRef<BacklandsStageController | null>(null);
  const audioRef = useRef<AmbientAudioEngine | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wheelLockRef = useRef<number>(0);

  const [chapterIndex, setChapterIndex] = useState<number>(getInitialChapterIndex);
  const [inspectMode, setInspectMode] = useState<boolean>(false);
  const [audioEnabled, setAudioEnabled] = useState<boolean>(false);
  const [dragOverMedia, setDragOverMedia] = useState<boolean>(false);
  const [miniPdfOpen, setMiniPdfOpen] = useState<boolean>(() =>
    new URLSearchParams(window.location.search).has('miniPdf')
  );
  const [toast, setToast] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<StageTelemetry>({
    backend: 'webgpu',
    fps: 60,
    splatCount: 26000,
    customSplatName: null,
  });

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3400);
  }, []);

  const goToChapter = useCallback((nextIdx: number) => {
    const wrapped = ((nextIdx % CHAPTERS.length) + CHAPTERS.length) % CHAPTERS.length;
    setChapterIndex(wrapped);
    if (CHAPTERS[wrapped]?.id !== 'fragments') {
      setMiniPdfOpen(false);
    }
    stageCtrlRef.current?.setChapter(wrapped);
    audioRef.current?.chimeChapter(wrapped);
  }, []);

  // Initialize WebGPU + Three.js r187 + TSL + 3DGS stage
  useEffect(() => {
    const container = stageContainerRef.current;
    if (!container) return;

    let cancelled = false;
    const audio = new AmbientAudioEngine();
    audioRef.current = audio;

    createBacklandsStage({
      container,
      initialChapter: getInitialChapterIndex(),
      onTelemetry: (t) => {
        if (!cancelled) setTelemetry(t);
      },
      onStagePulse: (activeChapterIdx) => {
        if (CHAPTERS[activeChapterIdx]?.id === 'origin') {
          audio.playWaterRipple();
        } else {
          audio.playClick();
        }
      },
    })
      .then((ctrl) => {
        if (cancelled) {
          ctrl.dispose();
          return;
        }
        stageCtrlRef.current = ctrl;
      })
      .catch(() => {
        if (!cancelled) {
          setTelemetry((prev) => ({ ...prev, backend: 'fallback' }));
        }
      });

    return () => {
      cancelled = true;
      stageCtrlRef.current?.dispose();
      stageCtrlRef.current = null;
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  // Sync inspect mode with WebGPU camera rig
  useEffect(() => {
    stageCtrlRef.current?.setInspectMode(inspectMode);
  }, [inspectMode]);

  // Keyboard navigation (Arrows, 1–6, I for inspect, Esc closes mini PDF viewer or inspect mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        if (miniPdfOpen) {
          setMiniPdfOpen(false);
          return;
        }
        if (inspectMode) {
          setInspectMode(false);
        }
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToChapter(chapterIndex + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToChapter(chapterIndex - 1);
      } else if (e.key >= '1' && e.key <= String(CHAPTERS.length)) {
        e.preventDefault();
        goToChapter(Number(e.key) - 1);
      } else if (e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setInspectMode((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [miniPdfOpen, chapterIndex, goToChapter, inspectMode]);

  // Wheel / trackpad spatial chapter stepping (yields when scrolling inside embedded PDF mini-viewer)
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-mini-pdf-viewer="true"]')) {
        return;
      }
      const scrollPane = target?.closest('.bk-scroll-pane') as HTMLElement | null;
      if (scrollPane && scrollPane.scrollHeight > scrollPane.clientHeight + 2) {
        return;
      }
      const dominant = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(dominant) < 26) return;
      const now = performance.now();
      if (now - wheelLockRef.current < 520) return;
      wheelLockRef.current = now;
      goToChapter(chapterIndex + (dominant > 0 ? 1 : -1));
    };
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => window.removeEventListener('wheel', onWheel);
  }, [chapterIndex, goToChapter]);

  // Transform dropped photo or sketch into a live 3DGS sculpture (also quietly supports .splat)
  const handleDroppedFile = useCallback(
    async (file: File) => {
      if (!stageCtrlRef.current) return;
      try {
        if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|bmp)$/i.test(file.name)) {
          const count = await stageCtrlRef.current.loadImageFile(file);
          showToast(`Sculpted ${count.toLocaleString()} 3DGS splats from ${file.name}`);
        } else if (file.name.toLowerCase().endsWith('.splat')) {
          const count = await stageCtrlRef.current.loadSplatFile(file);
          showToast(`Loaded ${count.toLocaleString()} Gaussian splats from ${file.name}`);
        } else {
          showToast('Drop a photo or sketch (PNG, JPG, WEBP, SVG) to sculpt into live 3DGS.');
        }
      } catch {
        showToast('Could not sculpt image — try a PNG, JPG, WEBP, or SVG photo or sketch.');
      }
    },
    [showToast]
  );

  const handleSculptPhotoUrl = useCallback(
    async (imageUrl: string, title: string) => {
      if (!stageCtrlRef.current) return;
      try {
        const res = await fetch(imageUrl);
        if (!res.ok) throw new Error('Image fetch failed');
        const blob = await res.blob();
        const file = new File([blob], `${title}.jpg`, { type: blob.type || 'image/jpeg' });
        const count = await stageCtrlRef.current.loadImageFile(file);
        showToast(`Sculpted ${count.toLocaleString()} points from ${title}`);
      } catch {
        showToast(`Could not sculpt ${title}`);
      }
    },
    [showToast]
  );

  const handleToggleAudio = () => {
    const next = audioRef.current?.toggle() ?? false;
    setAudioEnabled(next);
    showToast(next ? 'Sound enabled' : 'Sound muted');
  };

  const currentChapter = CHAPTERS[chapterIndex];

  return (
    <div
      className="relative w-full h-full overflow-hidden select-none"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOverMedia(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOverMedia(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOverMedia(false);
        const file = e.dataTransfer.files?.[0];
        if (file) void handleDroppedFile(file);
      }}
    >
      {/* Hidden Photo / Sketch file picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleDroppedFile(file);
          e.target.value = '';
        }}
      />

      {/* Fallback Dramatic Gradient Stage (only rendered if WebGPU & WebGL2 are unavailable) */}
      {telemetry.backend === 'fallback' && (
        <div
          className="fixed inset-0 z-0 transition-all duration-700"
          style={{ background: currentChapter.fallbackGradient }}
          aria-hidden="true"
        />
      )}

      {/* Live WebGPU + Three.js r187 + TSL + 3DGS Full-Viewport Canvas */}
      <div
        ref={stageContainerRef}
        className="fixed inset-0 z-[2] cursor-grab active:cursor-grabbing"
        aria-label={`Interactive ${telemetry.customSplatName ?? currentChapter.relicName} WebGPU 3DGS stage`}
      />

      {/* Subtle Readability Gradient Veil (dissolves cleanly in Inspect Mode) */}
      <div
        className={`bk-readability-veil ${inspectMode ? 'opacity-0' : 'opacity-100'}`}
        aria-hidden="true"
      />

      {/* Minimal Unboxed Top Bar */}
      <header className="fixed top-0 left-0 right-0 z-30 flex items-center justify-between px-6 sm:px-11 pt-6 sm:pt-7 pointer-events-none">
        <button
          type="button"
          data-ui-interactive="true"
          onClick={() => {
            audioRef.current?.playClick();
            setInspectMode(false);
            goToChapter(0);
          }}
          className="pointer-events-auto inline-flex items-center gap-3 bg-transparent border-0 p-0 text-left cursor-pointer group"
          aria-label="James Rice — Backlands home"
        >
          <span
            className="w-2 h-2 rounded-full bg-[var(--accent)] transition-transform group-hover:scale-125"
            aria-hidden="true"
          />
          <span className="text-[12.5px] sm:text-[13px] font-extrabold tracking-[0.2em] text-[var(--ink)] uppercase">
            JAMES RICE - BACKLANDS
          </span>
        </button>

        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-3.5">
          <span className="hidden md:inline text-[11px] font-semibold text-[var(--ink)]/78 tracking-[0.06em] max-w-[180px] truncate">
            {telemetry.customSplatName ?? currentChapter.relicName}
          </span>

          <button
            type="button"
            data-ui-interactive="true"
            onClick={() => {
              audioRef.current?.playClick();
              setInspectMode((v) => !v);
            }}
            aria-pressed={inspectMode}
            title={inspectMode ? 'Show living CV overlay (Esc)' : 'Inspect 3D world fullscreen (I)'}
            className={`inline-flex items-center justify-center gap-1.5 min-w-10 min-h-10 sm:min-w-0 sm:min-h-0 sm:px-2.5 sm:py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer border-0 ${
              inspectMode
                ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'bg-transparent text-[var(--ink)]/80 hover:text-[var(--ink)]'
            }`}
          >
            {inspectMode ? (
              <EyeOff className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
            ) : (
              <Eye className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{inspectMode ? 'Exit Inspect' : 'Inspect'}</span>
          </button>

          <button
            type="button"
            data-ui-interactive="true"
            onClick={handleToggleAudio}
            aria-pressed={audioEnabled}
            aria-label={audioEnabled ? 'Mute sound' : 'Enable sound'}
            title={audioEnabled ? 'Sound On' : 'Sound Muted'}
            className={`inline-flex items-center justify-center w-10 h-10 sm:w-8 sm:h-8 rounded-full transition-colors cursor-pointer border-0 ${
              audioEnabled
                ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'bg-transparent text-[var(--ink)]/80 hover:text-[var(--ink)]'
            }`}
          >
            {audioEnabled ? (
              <Volume2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Main Unboxed Living CV Narrative Stage */}
      <main
        className={`fixed inset-0 z-20 flex items-end px-5 sm:px-11 lg:px-14 pb-20 sm:pb-28 lg:pb-28 pt-16 sm:pt-24 pointer-events-none transition-all duration-500 ${
          inspectMode ? 'opacity-0 translate-y-4 pointer-events-none' : 'opacity-100 translate-y-0'
        }`}
      >
        <div
          className="w-full max-w-[700px] pointer-events-auto select-text"
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('button, a')) {
              audioRef.current?.playClick();
            }
          }}
        >
          <ChapterView
            chapter={currentChapter.id}
            onNextChapter={() => goToChapter(chapterIndex + 1)}
            miniPdfOpen={miniPdfOpen}
            onToggleMiniPdf={() => {
              setMiniPdfOpen((open) => !open);
            }}
            onTriggerImageUpload={() => fileInputRef.current?.click()}
            onSculptPhotoUrl={(url, title) => void handleSculptPhotoUrl(url, title)}
            onPlayClick={() => audioRef.current?.playClick()}
            customSceneName={telemetry.customSplatName}
            onResetScene={() => {
              stageCtrlRef.current?.resetSplat();
              showToast(`Restored ${currentChapter.relicName}`);
            }}
          />
        </div>
      </main>

      {/* Frosted Glass Horizon Navigation Dock (6 spaces fitting cleanly on desktop & 390px mobile) */}
      <footer className="fixed bottom-5 sm:bottom-7 left-0 right-0 z-30 flex justify-center px-2.5 sm:px-4 pointer-events-none">
        <nav
          data-ui-interactive="true"
          aria-label="Living CV chapters"
          className="bk-glass pointer-events-auto inline-flex items-center gap-0 sm:gap-1 p-1 sm:p-1.5 rounded-full max-w-full"
        >
          <button
            type="button"
            onClick={() => goToChapter(chapterIndex - 1)}
            aria-label="Previous chapter"
            className="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-full bg-transparent border-0 text-[var(--muted)] hover:text-[var(--ink)] hover:bg-white/6 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>

          {CHAPTERS.map((ch, idx) => {
            const active = idx === chapterIndex;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  setInspectMode(false);
                  goToChapter(idx);
                }}
                aria-current={active ? 'page' : undefined}
                className={`px-2 sm:px-3.5 py-2 rounded-full text-[10.5px] sm:text-[13px] whitespace-nowrap transition-all border-0 cursor-pointer ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-bold'
                    : 'bg-transparent text-[var(--muted)] hover:text-[var(--ink)] hover:bg-white/6 font-medium'
                }`}
              >
                {ch.navLabel}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => goToChapter(chapterIndex + 1)}
            aria-label="Next chapter"
            className="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-full bg-transparent border-0 text-[var(--muted)] hover:text-[var(--ink)] hover:bg-white/6 transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </nav>
      </footer>

      {/* Custom Zero-Scroll Embedded Mini-Viewer for Unlock Mini (PDF) — Left/Right navigation only */}
      {miniPdfOpen && !inspectMode && (
        <MiniPdfViewer
          src={UNLOCK_MINI_FRAGMENT.href}
          onClose={() => {
            audioRef.current?.playClick();
            setMiniPdfOpen(false);
          }}
          onFlipPage={() => audioRef.current?.playClick()}
        />
      )}

      {/* Drag-and-drop Photo / Sketch → 3DGS Overlay */}
      {dragOverMedia && (
        <div className="fixed inset-0 z-50 bg-[#050806]/84 backdrop-blur-md flex items-center justify-center p-8 pointer-events-none">
          <div className="bk-glass rounded-3xl px-10 py-8 text-center">
            <div className="text-2xl font-extrabold text-[var(--accent)]">
              Drop Photo or Sketch
            </div>
            <p className="mt-2 mb-0 text-sm text-[var(--ink)]/82 max-w-[38ch]">
              Release to sculpt your image into a live interactive 3DGS cloud on this stage.
            </p>
          </div>
        </div>
      )}

      {/* Transient Status Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="bk-glass fixed top-20 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full text-xs font-medium text-[var(--ink)] pointer-events-none"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
