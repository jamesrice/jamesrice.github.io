import {
  Eye,
  EyeOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AmbientAudioEngine } from './audio/ambientAudio';
import { ChapterTransitionStage } from './components/ChapterTransitionStage';
import { ChapterView } from './components/ChapterView';
import { HologramPreviewProxy } from './components/HologramPreviewProxy';
import { LiquidNavDock } from './components/LiquidNavDock';
import {
  BLOG_FRAGMENTS,
  CHAPTERS,
  UNLOCK_MINI_FRAGMENT,
  type FragmentEntry,
} from './data/cv';
import type {
  BacklandsStageController,
  StageTelemetry,
} from './engine/BacklandsStage';

const LazyMiniPdfViewer = lazy(() =>
  import('./components/MiniPdfViewer').then((m) => ({ default: m.MiniPdfViewer }))
);
const LazyBlogReaderModal = lazy(() =>
  import('./components/BlogReaderModal').then((m) => ({ default: m.BlogReaderModal }))
);

function pushDataLayerEvent(payload: Record<string, unknown>) {
  const w = window as Window & { dataLayer?: Array<Record<string, unknown>> };
  w.dataLayer = w.dataLayer || [];
  w.dataLayer.push(payload);
}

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
  const mainScrollRef = useRef<HTMLDivElement | null>(null);
  const wheelLockRef = useRef<number>(0);

  const [chapterIndex, setChapterIndex] = useState<number>(getInitialChapterIndex);
  const [inspectMode, setInspectMode] = useState<boolean>(() =>
    new URLSearchParams(window.location.search).has('inspect')
  );
  // Ghost mode is site-wide default; Overclock is strictly unlocked inside Inspect Mode!
  const [rigOverclock, setRigOverclock] = useState<boolean>(() => {
    const p = new URLSearchParams(window.location.search);
    return p.has('inspect') && p.has('overclock');
  });
  const [opticsEnabled, setOpticsEnabled] = useState<boolean>(true);
  const textReadyRef = useRef<boolean>(false);
  const chapterIndexRef = useRef<number>(chapterIndex);
  const inspectModeRef = useRef<boolean>(inspectMode);
  const rigOverclockRef = useRef<boolean>(rigOverclock);
  const opticsEnabledRef = useRef<boolean>(opticsEnabled);
  chapterIndexRef.current = chapterIndex;
  inspectModeRef.current = inspectMode;
  rigOverclockRef.current = rigOverclock;
  opticsEnabledRef.current = opticsEnabled;
  const [audioEnabled, setAudioEnabled] = useState<boolean>(false);
  const [dragOverMedia, setDragOverMedia] = useState<boolean>(false);
  const [activePdf, setActivePdf] = useState<FragmentEntry | null>(() =>
    new URLSearchParams(window.location.search).has('miniPdf') ? UNLOCK_MINI_FRAGMENT : null
  );
  const [activeBlog, setActiveBlog] = useState<FragmentEntry | null>(() => {
    const blogParam = new URLSearchParams(window.location.search).get('blog');
    if (!blogParam) return null;
    return BLOG_FRAGMENTS.find((b) => b.blogSlug === blogParam || b.id === blogParam) ?? null;
  });
  const [toast, setToast] = useState<string | null>(null);
  const [forceProxy] = useState<boolean>(() =>
    new URLSearchParams(window.location.search).has('previewProxy')
  );
  const [telemetry, setTelemetry] = useState<StageTelemetry>({
    backend: 'webgpu',
    fps: 60,
    splatCount: 0,
    customSplatName: null,
    worldReady: false,
    buildProgress: { percent: 2, current: 0, total: 100, phase: 'boot' },
  });

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3400);
  }, []);

  const goToChapter = useCallback((nextIdx: number) => {
    const wrapped = ((nextIdx % CHAPTERS.length) + CHAPTERS.length) % CHAPTERS.length;
    textReadyRef.current = false;
    setChapterIndex(wrapped);
    if (CHAPTERS[wrapped]?.id !== 'fragments') {
      setActivePdf(null);
      setActiveBlog(null);
    }
    if (CHAPTERS[wrapped]?.id !== 'lab') {
      setDragOverMedia(false);
    }
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
    stageCtrlRef.current?.setChapter(wrapped);
    audioRef.current?.chimeChapter(wrapped);
    const nextChapter = CHAPTERS[wrapped];
    if (nextChapter) {
      pushDataLayerEvent({
        event: 'space_view',
        space_id: nextChapter.id,
        space_title: nextChapter.navLabel,
      });
    }
  }, []);

  // Defer WebGPU + Three.js r187 stage bootstrap slightly after first paint so page typography,
  // interactive CV controls, and HologramPreviewProxy render immediately with zero startup freeze!
  useEffect(() => {
    const container = stageContainerRef.current;
    if (!container) return;

    let cancelled = false;
    let bootTimer: number | null = null;
    const audio = new AmbientAudioEngine();
    audioRef.current = audio;

    const startStage = () => {
      if (cancelled) return;
      import('./engine/BacklandsStage')
        .then(({ createBacklandsStage }) => {
          if (cancelled) return null;
          return createBacklandsStage({
            container,
            initialChapter: chapterIndexRef.current,
            onTelemetry: (t) => {
              if (!cancelled) {
                setTelemetry((prev) =>
                  prev.backend === t.backend &&
                  prev.customSplatName === t.customSplatName &&
                  prev.worldReady === t.worldReady &&
                  prev.splatCount === t.splatCount &&
                  prev.buildProgress.percent === t.buildProgress.percent &&
                  prev.buildProgress.phase === t.buildProgress.phase
                    ? prev
                    : t
                );
              }
            },
            onStagePulse: (activeChapterIdx) => {
              const chId = CHAPTERS[activeChapterIdx]?.id;
              if (chId === 'origin') {
                audio.playWaterRipple();
              } else if (chId !== 'ventures' && chId !== 'identity') {
                audio.playClick();
              }
            },
            bioSoundHooks: {
              onPop: (pitchNorm) => audio.playBubblePop(pitchNorm),
              onBubbleStretch: (intensity, isRelease) => audio.playBubbleStretch(intensity, isRelease),
              onOrbChime: (orbIndex) => audio.playGlassChime(orbIndex),
            },
          });
        })
        .then((ctrl) => {
          if (!ctrl) return;
          if (cancelled) {
            ctrl.dispose();
            return;
          }
          stageCtrlRef.current = ctrl;
          ctrl.setRigMode(inspectModeRef.current && rigOverclockRef.current);
          ctrl.setOpticsEnabled(opticsEnabledRef.current);
          ctrl.setChapter(chapterIndexRef.current);
          if (inspectModeRef.current) {
            ctrl.setInspectMode(true);
          } else if (textReadyRef.current) {
            ctrl.notifyTextReady();
          }
        })
        .catch(() => {
          if (!cancelled) {
            setTelemetry((prev) => ({ ...prev, backend: 'fallback' }));
          }
        });
    };

    const rafId = window.requestAnimationFrame(() => {
      bootTimer = window.setTimeout(startStage, 90);
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (bootTimer !== null) window.clearTimeout(bootTimer);
      stageCtrlRef.current?.dispose();
      stageCtrlRef.current = null;
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  // Sync inspect mode, rig effort (Ghost default / Inspect-only Overclock), and macro Optics (DoF)
  useEffect(() => {
    if (!inspectMode) {
      setRigOverclock(false);
    }
    stageCtrlRef.current?.setInspectMode(inspectMode);
  }, [inspectMode]);

  useEffect(() => {
    stageCtrlRef.current?.setRigMode(inspectMode && rigOverclock);
  }, [inspectMode, rigOverclock]);

  useEffect(() => {
    stageCtrlRef.current?.setOpticsEnabled(opticsEnabled);
  }, [opticsEnabled]);

  // Keyboard navigation (Arrows, 1–6, I for inspect, Esc closes mini PDF viewer or inspect mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        if (activeBlog) {
          setActiveBlog(null);
          return;
        }
        if (activePdf) {
          setActivePdf(null);
          return;
        }
        if (inspectMode) {
          setInspectMode(false);
        }
        return;
      }

      if (activeBlog) return;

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
      } else if (e.key.toLowerCase() === 'f' && inspectMode) {
        e.preventDefault();
        setOpticsEnabled((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeBlog, activePdf, chapterIndex, goToChapter, inspectMode]);

  // Wheel / trackpad spatial chapter stepping (yields when scrolling inside embedded PDF mini-viewer or blog reader)
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-mini-pdf-viewer="true"], [data-blog-reader="true"]')) {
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

  // Transform dropped photo or sketch into a live 3DGS sculpture (scoped strictly to the Lab section)
  const handleDroppedFile = useCallback(
    async (file: File) => {
      if (!stageCtrlRef.current || CHAPTERS[chapterIndex]?.id !== 'lab') return;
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
    [chapterIndex, showToast]
  );

  const handleSculptPhotoUrl = useCallback(
    async (imageUrl: string, title: string) => {
      if (!stageCtrlRef.current || CHAPTERS[chapterIndex]?.id !== 'lab') return;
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
    [chapterIndex, showToast]
  );

  const handleToggleAudio = () => {
    const next = audioRef.current?.toggle() ?? false;
    setAudioEnabled(next);
    showToast(next ? 'Sound enabled' : 'Sound muted');
  };

  const currentChapter = CHAPTERS[chapterIndex];
  const isLabChapter = currentChapter.id === 'lab';

  return (
    <div
      className="relative w-full h-[100dvh] overflow-hidden select-none flex flex-col"
      onDragOver={(e) => {
        if (!isLabChapter) return;
        e.preventDefault();
        setDragOverMedia(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOverMedia(false);
      }}
      onDrop={(e) => {
        if (!isLabChapter) return;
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

      {/* Instant Dramatic Gradient Stage Backdrop (visible at t=0ms while WebGPU initializes, or as fallback) */}
      <div
        className="fixed inset-0 z-0 transition-all duration-700"
        style={{ background: currentChapter.fallbackGradient }}
        aria-hidden="true"
      />

      {/* Live WebGPU + Three.js r187 + TSL + 3DGS Full-Viewport Canvas */}
      <div
        ref={stageContainerRef}
        className="fixed inset-0 z-[2] cursor-grab active:cursor-grabbing"
        aria-label={`Interactive ${telemetry.customSplatName ?? currentChapter.relicName} WebGPU 3DGS stage`}
      />

      {/* Instant-Loading Interactive Glitching 3D Hologram Preview Proxy with Live Synthesis Counter */}
      <HologramPreviewProxy
        chapter={currentChapter.id}
        visible={forceProxy || !telemetry.worldReady}
        inspectMode={inspectMode}
        progress={telemetry.buildProgress}
      />

      {/* Subtle Readability Gradient Veil (dissolves cleanly in Inspect Mode) */}
      <div
        className={`bk-readability-veil ${currentChapter.id === 'origin' ? 'bk-readability-veil--origin' : ''} ${inspectMode ? 'opacity-0' : 'opacity-100'}`}
        aria-hidden="true"
      />

      {/* Safe 3-Zone Flex Shell: Header -> Bounded Narrative Stage -> Dock (mathematically zero header/dock overlap!) */}
      <div className="relative z-20 flex flex-col w-full h-full pointer-events-none">
        {/* Minimal Unboxed Top Bar */}
        <header className="bk-compact-header shrink-0 flex items-center justify-between gap-2 px-4 sm:px-10 lg:px-11 pt-[max(0.9rem,env(safe-area-inset-top))] sm:pt-6 pb-2 pointer-events-none">
          <button
            type="button"
            data-ui-interactive="true"
            onClick={() => {
              audioRef.current?.playClick();
              setInspectMode(false);
              goToChapter(0);
            }}
            className="pointer-events-auto inline-flex items-center gap-2.5 sm:gap-3 bg-transparent border-0 p-0 text-left cursor-pointer group min-w-0"
            aria-label="James Rice — Backlands home"
          >
            <span
              className="w-2 h-2 rounded-full bg-[var(--accent)] transition-transform group-hover:scale-125 shrink-0"
              aria-hidden="true"
            />
            <span className="text-[10.5px] min-[360px]:text-[11.5px] sm:text-[13px] font-extrabold tracking-[0.12em] min-[360px]:tracking-[0.16em] sm:tracking-[0.2em] text-[var(--ink)] uppercase truncate">
              JAMES RICE - BACKLANDS
            </span>
          </button>

          <div className="pointer-events-auto flex items-center gap-1 sm:gap-3.5 shrink-0">
            <span className="hidden lg:inline text-[11px] font-semibold text-[var(--ink)]/78 tracking-[0.06em] max-w-[180px] truncate">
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
              className={`inline-flex items-center justify-center gap-1.5 min-w-9 min-h-9 sm:min-w-0 sm:min-h-0 sm:px-2.5 sm:py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer border-0 ${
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
              className={`inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 rounded-full transition-colors cursor-pointer border-0 ${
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

        {/* Top-Anchored Bounded Living CV Stage — titles stay locked at the exact same vertical position across all sub-tabs */}
        <main
          className={`bk-stage-main flex-1 min-h-0 flex flex-col justify-start px-4 sm:px-10 lg:px-14 pb-2 overflow-hidden pointer-events-none transition-all duration-500 ${
            inspectMode ? 'opacity-0 translate-y-4 pointer-events-none' : 'opacity-100 translate-y-0'
          }`}
        >
          <div
            ref={mainScrollRef}
            className="w-full max-w-[740px] max-h-full overflow-y-auto overscroll-contain bk-scroll-pane pointer-events-auto select-text pr-1 pb-2"
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('button, a')) {
                audioRef.current?.playClick();
              }
            }}
          >
            <ChapterTransitionStage
              chapter={currentChapter.id}
              onTransitionComplete={() => {
                textReadyRef.current = true;
                stageCtrlRef.current?.notifyTextReady();
              }}
              renderChapter={(ch) => (
                <ChapterView
                  chapter={ch}
                  onNextChapter={() => goToChapter(chapterIndex + 1)}
                  activePdfId={activePdf?.id ?? null}
                  onTogglePdf={(fragment) => {
                    setActiveBlog(null);
                    setActivePdf((curr) => (curr?.id === fragment.id ? null : fragment));
                  }}
                  activeBlogSlug={activeBlog?.blogSlug ?? null}
                  onOpenBlog={(fragment) => {
                    setActivePdf(null);
                    setActiveBlog(fragment);
                    pushDataLayerEvent({
                      event: 'article_view',
                      article_slug: fragment.blogSlug ?? fragment.id,
                      article_title: fragment.title,
                    });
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
              )}
            />
          </div>
        </main>

        {/* Unboxed Floating Organic Amoeba Navigation */}
        <footer className="bk-compact-footer shrink-0 flex justify-center px-2 sm:px-4 pt-2 pb-[max(0.95rem,env(safe-area-inset-bottom))] sm:pb-6 pointer-events-none">
          <LiquidNavDock
            chapters={CHAPTERS}
            activeIndex={chapterIndex}
            onSelect={(idx) => {
              setInspectMode(false);
              goToChapter(idx);
            }}
          />
        </footer>
      </div>

      {/* Custom Zero-Scroll Embedded In-Page PDF Viewer (lazy-loaded so pdfjs-dist is excluded from initial bundle) */}
      {activePdf && !inspectMode && (
        <Suspense fallback={null}>
          <LazyMiniPdfViewer
            src={activePdf.href}
            title={activePdf.title}
            onClose={() => {
              audioRef.current?.playClick();
              setActivePdf(null);
            }}
            onFlipPage={() => audioRef.current?.playClick()}
          />
        </Suspense>
      )}

      {/* Magazine Editorial Blog Reader Overlay (lazy-loaded; keeps PWA navigation seamless) */}
      {activeBlog && (
        <Suspense fallback={null}>
          <LazyBlogReaderModal
            entry={activeBlog}
            articles={BLOG_FRAGMENTS}
            onSelectArticle={(nextEntry) => setActiveBlog(nextEntry)}
            onClose={() => setActiveBlog(null)}
            onPlayClick={() => audioRef.current?.playClick()}
          />
        </Suspense>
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

      {/* Whisper-quiet Cyberpunk Inspector Controls (visible strictly in Inspect Mode — fixed 1.0x tempo, no speed menu) */}
      {inspectMode && (
        <div
          data-ui-interactive="true"
          className="fixed bottom-20 sm:bottom-7 right-4 sm:right-10 z-30 flex items-center gap-2 pointer-events-auto"
        >
          <div
            role="group"
            aria-label="Render rig effort"
            className="bk-glass inline-flex items-center gap-0.5 p-1 rounded-full"
          >
            <button
              type="button"
              onClick={() => {
                audioRef.current?.playClick();
                setRigOverclock(false);
              }}
              aria-pressed={!rigOverclock}
              title="Ghost — lean low-overhead deck trace"
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border-0 cursor-pointer transition-colors ${
                !rigOverclock
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-bold'
                  : 'bg-transparent text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              Ghost
            </button>
            <button
              type="button"
              onClick={() => {
                audioRef.current?.playClick();
                setRigOverclock(true);
              }}
              aria-pressed={rigOverclock}
              title="Overclock — full Retina optics & max specimen fidelity"
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border-0 cursor-pointer transition-colors ${
                rigOverclock
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-bold'
                  : 'bg-transparent text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              Overclock
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              audioRef.current?.playClick();
              setOpticsEnabled((v) => !v);
            }}
            aria-pressed={opticsEnabled}
            title="Toggle Macro Bokeh Optics (F)"
            className={`bk-glass px-3 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
              opticsEnabled
                ? '!bg-[var(--accent)] !text-[var(--accent-ink)] font-bold border-0'
                : 'text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            Optics
          </button>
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
