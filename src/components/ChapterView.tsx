import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileText,
  ImagePlus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  BLOG_FRAGMENTS,
  CAREER_HISTORY,
  CARES,
  CONTACT_INFO,
  EDUCATION,
  FRAGMENTS,
  LAB_PLAY,
  LAB_WORK,
  ORIGIN_PARAGRAPHS,
  UNLOCK_MINI_FRAGMENT,
  VENTURES,
  type ChapterId,
  type FragmentEntry,
} from '../data/cv';

interface ChapterViewProps {
  chapter: ChapterId;
  onNextChapter: () => void;
  activePdfId: string | null;
  onTogglePdf: (fragment: FragmentEntry) => void;
  activeBlogSlug: string | null;
  onOpenBlog: (fragment: FragmentEntry) => void;
  onTriggerImageUpload: () => void;
  onSculptPhotoUrl: (imageUrl: string, title: string) => void;
  onPlayClick: () => void;
  customSceneName: string | null;
  onResetScene: () => void;
}

/** Shared display headline scale across all 6 spaces — width- AND height-aware for folded & landscape screens. */
const SECTION_HEADLINE_CLASS =
  'm-0 text-[clamp(1.38rem,min(3.8vw,5.2dvh),3.1rem)] font-extrabold leading-[1.03] tracking-[-0.036em] text-[var(--ink)] [text-wrap:balance]';

/** Spell out positive integers (0–99+) in English words for editorial headlines. */
function numberToEnglishWords(n: number): string {
  const ones = [
    'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
    'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
    'seventeen', 'eighteen', 'nineteen',
  ];
  const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const clamped = Math.max(0, Math.floor(n));
  if (clamped < 20) return ones[clamped];
  if (clamped < 100) {
    const t = Math.floor(clamped / 10);
    const r = clamped % 10;
    return r === 0 ? tens[t] : `${tens[t]}-${ones[r]}`;
  }
  return String(clamped);
}

/** Render numeric tokens in tabular JetBrains Mono while keeping surrounding words in Plus Jakarta Sans. */
function renderMixedDate(text: string) {
  const parts = text.split(/(\d+\+?)/g);
  return parts.map((part, idx) =>
    /^\d+\+?$/.test(part) ? (
      <span key={idx} className="font-mono-nums">
        {part}
      </span>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
}

const decodedGalleryUrls = new Set<string>();
const decodingGalleryPromises = new Map<string, Promise<void>>();

function preloadAndDecodeImage(src: string): Promise<void> {
  if (decodedGalleryUrls.has(src)) return Promise.resolve();
  const existing = decodingGalleryPromises.get(src);
  if (existing) return existing;

  const promise = new Promise<void>((resolve) => {
    const img = new Image();
    img.src = src;
    const done = () => {
      decodedGalleryUrls.add(src);
      decodingGalleryPromises.delete(src);
      resolve();
    };
    if (typeof img.decode === 'function') {
      img.decode().then(done).catch(done);
    } else if (img.complete) {
      done();
    } else {
      img.onload = done;
      img.onerror = done;
    }
  });
  decodingGalleryPromises.set(src, promise);
  return promise;
}

export function ChapterView({
  chapter,
  onNextChapter,
  activePdfId,
  onTogglePdf,
  activeBlogSlug,
  onOpenBlog,
  onTriggerImageUpload,
  onSculptPhotoUrl,
  onPlayClick,
  customSceneName,
  onResetScene,
}: ChapterViewProps) {
  const [ventureTab, setVentureTab] = useState<'current' | 'history' | 'education'>('current');
  const [activeVentureId, setActiveVentureId] = useState<string>(VENTURES[0].id);
  const [activeHistoryId, setActiveHistoryId] = useState<string>(CAREER_HISTORY[0].id);
  const [activeEduId, setActiveEduId] = useState<string>(EDUCATION[0].id);
  const [fragmentsFilter, setFragmentsFilter] = useState<'all' | 'blog' | 'decks'>('all');

  const [labTab, setLabTab] = useState<'play' | 'work'>(() =>
    new URLSearchParams(window.location.search).get('labTab') === 'work' ? 'work' : 'play'
  );
  const [activePlayId, setActivePlayId] = useState<string>(() =>
    new URLSearchParams(window.location.search).get('labItem') ?? LAB_PLAY[0].id
  );
  const [activeWorkId, setActiveWorkId] = useState<string>(() =>
    new URLSearchParams(window.location.search).get('labItem') ?? LAB_WORK[0].id
  );
  const [studyIndex, setStudyIndex] = useState<number>(0);
  const [displayedStudyIndex, setDisplayedStudyIndex] = useState<number>(0);

  const visibleVentures =
    ventureTab === 'current'
      ? VENTURES
      : ventureTab === 'history'
        ? CAREER_HISTORY
        : EDUCATION;

  const activeVenture =
    ventureTab === 'current'
      ? VENTURES.find((v) => v.id === activeVentureId) ?? VENTURES[0]
      : ventureTab === 'history'
        ? CAREER_HISTORY.find((v) => v.id === activeHistoryId) ?? CAREER_HISTORY[0]
        : EDUCATION.find((v) => v.id === activeEduId) ?? EDUCATION[0];

  const visibleLab = labTab === 'play' ? LAB_PLAY : LAB_WORK;
  const activeLab =
    labTab === 'play'
      ? LAB_PLAY.find((a) => a.id === activePlayId) ?? LAB_PLAY[0]
      : LAB_WORK.find((a) => a.id === activeWorkId) ?? LAB_WORK[0];

  // Background preload + decode all Generative Studies slides (neighbors first) so first pass never jumps
  useEffect(() => {
    if (chapter !== 'lab' || !activeLab.gallery || activeLab.gallery.length === 0) return;
    const slides = activeLab.gallery;
    const n = slides.length;
    const ordered: number[] = [];
    for (let offset = 0; offset < n; offset++) {
      ordered.push((studyIndex + offset) % n);
      if (offset > 0) {
        const back = (studyIndex - offset + n) % n;
        if (!ordered.includes(back)) ordered.push(back);
      }
    }
    ordered.forEach((idx) => {
      void preloadAndDecodeImage(slides[idx].imageSrc);
    });
  }, [chapter, activeLab.gallery, studyIndex]);

  // Swap displayed image only once decoded so the previous photo never shifts to the next photo's focalPoint
  useEffect(() => {
    const slides = activeLab.gallery;
    if (!slides || slides.length === 0) return;
    const safeIdx = ((studyIndex % slides.length) + slides.length) % slides.length;
    const targetSrc = slides[safeIdx].imageSrc;
    if (decodedGalleryUrls.has(targetSrc)) {
      setDisplayedStudyIndex(safeIdx);
      return;
    }
    let cancelled = false;
    void preloadAndDecodeImage(targetSrc).then(() => {
      if (!cancelled) setDisplayedStudyIndex(safeIdx);
    });
    return () => {
      cancelled = true;
    };
  }, [activeLab.gallery, studyIndex]);

  if (chapter === 'identity') {
    return (
      <div key="identity" className="max-w-[560px]">
        <h1
          aria-label="James Rice"
          className={`${SECTION_HEADLINE_CLASS} whitespace-nowrap drop-shadow-[0_6px_28px_rgba(0,0,0,0.65)]`}
        >
          J Λ M Ξ S R I C Ξ °
        </h1>

        <p className="mt-4 sm:mt-5 mb-0 text-[clamp(1rem,1.3vw,1.16rem)] font-medium leading-[1.56] text-[var(--ink)]/92 max-w-[46ch] [text-wrap:pretty] drop-shadow-[0_2px_14px_rgba(0,0,0,0.75)]">
          A story cowboy with data punk machinations. Lifelong builder fighting against an
          apologetically weak future since 1994. CEO of Fiction Tribe, a frontier creative studio,
          and investor &amp; commercial strategist across innovative ventures. Seasoned by every
          major economic and technological shift of the last three decades, pairing trusted judgment
          with frontier AI fluency.
        </p>

        <div className="mt-5 sm:mt-6 flex items-center">
          <button
            type="button"
            data-ui-interactive="true"
            onClick={() => {
              onPlayClick();
              onNextChapter();
            }}
            className="inline-flex items-center gap-2.5 px-5 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-bold tracking-[-0.01em] hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer border-0"
          >
            <span>Explore Story</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  if (chapter === 'origin') {
    return (
      <div key="origin" className="max-w-[580px]">
        <h2 className={`${SECTION_HEADLINE_CLASS} drop-shadow-[0_4px_20px_rgba(0,0,0,0.85)]`}>
          Let Humans Reign.
        </h2>

        <div
          data-ui-interactive="true"
          className="mt-3.5 sm:mt-5 space-y-3 sm:space-y-3.5 text-[0.86rem] sm:text-[0.95rem] leading-[1.56] sm:leading-[1.64] text-[var(--ink)]/94 max-w-[56ch] drop-shadow-[0_1px_10px_rgba(0,0,0,0.95)]"
        >
          {ORIGIN_PARAGRAPHS.map((para, idx) => (
            <p key={idx} className="m-0">
              {para}
            </p>
          ))}
        </div>

        <p className="mt-4 sm:mt-5 mb-0 pt-3 sm:pt-3.5 border-t border-[var(--hairline)] text-[0.82rem] sm:text-[0.86rem] text-[var(--ink)]/82 max-w-[54ch] drop-shadow-[0_1px_8px_rgba(0,0,0,0.9)]">
          <strong className="text-[var(--gold)] font-semibold">Cares:</strong> {CARES}
        </p>
      </div>
    );
  }

  if (chapter === 'ventures') {
    const yearsWords = numberToEnglishWords(new Date().getFullYear() - 1994);
    const yearsLabel = yearsWords.charAt(0).toUpperCase() + yearsWords.slice(1);
    return (
      <div key="ventures" className="max-w-[680px]">
        <h2 className={SECTION_HEADLINE_CLASS}>
          {yearsLabel} years building digital consultancies and products defining the future of
          brand.
        </h2>

        <div className="mt-2.5 sm:mt-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <p className="m-0 text-[0.88rem] sm:text-[0.95rem] leading-[1.46] text-[var(--muted)] max-w-[44ch]">
            Active companies &amp; investments, early founding arc, and academic foundations.
          </p>

          <div
            data-ui-interactive="true"
            className="inline-flex items-center gap-0.5 sm:gap-1 p-0.5 sm:p-1 rounded-full bg-white/5 border border-[var(--hairline)]"
          >
            <button
              type="button"
              onClick={() => setVentureTab('current')}
              aria-pressed={ventureTab === 'current'}
              className={`px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-semibold transition-colors border-0 cursor-pointer ${
                ventureTab === 'current'
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'bg-transparent text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              Active
            </button>
            <button
              type="button"
              onClick={() => setVentureTab('history')}
              aria-pressed={ventureTab === 'history'}
              className={`px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-semibold transition-colors border-0 cursor-pointer ${
                ventureTab === 'history'
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'bg-transparent text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              1994–2015
            </button>
            <button
              type="button"
              onClick={() => setVentureTab('education')}
              aria-pressed={ventureTab === 'education'}
              className={`px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-semibold transition-colors border-0 cursor-pointer ${
                ventureTab === 'education'
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'bg-transparent text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              Education
            </button>
          </div>
        </div>

        <div
          data-ui-interactive="true"
          className="mt-3 sm:mt-4 grid grid-cols-1 md:grid-cols-[224px_1fr] gap-2.5 sm:gap-5 items-start"
        >
          <div
            role="tablist"
            aria-label={
              ventureTab === 'current'
                ? 'Active companies and investments'
                : ventureTab === 'history'
                  ? 'Career history 1994 to 2015'
                  : 'Education'
            }
            className="flex flex-wrap md:flex-col gap-1"
          >
            {visibleVentures.map((venture) => {
              const selected = venture.id === activeVenture.id;
              return (
                <div
                  key={venture.id}
                  className={`md:w-full rounded-xl border transition-colors flex items-center justify-between gap-1 ${
                    selected
                      ? 'bg-[var(--accent-soft)] border-[var(--glass-border)] text-[var(--ink)]'
                      : 'bg-white/[0.04] md:bg-transparent border-white/[0.08] md:border-transparent text-[var(--muted)] hover:text-[var(--ink)] hover:bg-white/[0.05]'
                  }`}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => {
                      if (ventureTab === 'current') setActiveVentureId(venture.id);
                      else if (ventureTab === 'history') setActiveHistoryId(venture.id);
                      else setActiveEduId(venture.id);
                    }}
                    className="flex-1 text-left py-1.5 md:py-2 pl-2.5 sm:pl-3 md:pl-3.5 pr-1.5 bg-transparent border-0 cursor-pointer text-inherit min-w-0"
                  >
                    <span
                      className={`text-[0.76rem] md:text-[0.88rem] whitespace-nowrap block truncate ${
                        selected ? 'font-bold text-[var(--accent)]' : 'font-semibold'
                      }`}
                    >
                      {venture.shortName ?? venture.name}
                    </span>
                  </button>
                  {venture.href && (
                    <a
                      href={venture.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${venture.name}`}
                      title={`Open ${venture.hrefLabel ?? venture.name}`}
                      className="hidden md:inline-flex items-center justify-center w-7 h-7 mr-1.5 rounded-lg text-[var(--accent)] hover:bg-[var(--accent)]/14 transition-colors shrink-0"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              );
            })}
          </div>

          <div
            role="tabpanel"
            className="bk-glass-quiet rounded-2xl p-3.5 sm:p-4 lg:p-5 flex flex-col gap-2 lg:gap-3 min-h-[140px] lg:min-h-[232px]"
          >
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="m-0 text-base sm:text-xl font-extrabold tracking-[-0.02em] text-[var(--ink)]">
                {activeVenture.name}
              </h3>
              <span className="font-semibold text-xs text-[var(--gold)] shrink-0">
                {renderMixedDate(activeVenture.period)}
              </span>
            </div>
            <p className="m-0 text-sm font-semibold text-[var(--accent)]">{activeVenture.role}</p>
            <p className="m-0 text-[0.86rem] sm:text-[0.94rem] leading-[1.56] text-[var(--ink)]/88">
              {activeVenture.summary}
            </p>
            {activeVenture.href && (
              <a
                href={activeVenture.href}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-auto pt-1.5 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink)] hover:text-[var(--accent)] transition-colors no-underline"
              >
                <span>{activeVenture.hrefLabel}</span>
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (chapter === 'fragments') {
    const miniPdfOpen = activePdfId === UNLOCK_MINI_FRAGMENT.id;
    const hasBlogs = BLOG_FRAGMENTS.length > 0;
    const visibleFragments =
      fragmentsFilter === 'blog'
        ? FRAGMENTS.filter((f) => Boolean(f.blogSlug))
        : fragmentsFilter === 'decks'
          ? FRAGMENTS.filter((f) => !f.blogSlug)
          : FRAGMENTS;

    return (
      <div key="fragments" className="max-w-[590px]">
        <h2 className={SECTION_HEADLINE_CLASS}>
          The post-creative world begs for human ingenuity.
        </h2>

        <p className="mt-2.5 sm:mt-3 mb-0 text-[0.88rem] sm:text-[0.95rem] leading-[1.48] text-[var(--muted)] max-w-[52ch]">
          AI can give you thousands of answers, but still requires human imagination to guide it.
          Essays, dispatches, and field decks on story, brand, and creative velocity.
        </p>

        <div
          data-ui-interactive="true"
          className="mt-3 sm:mt-3.5 flex flex-wrap items-center justify-start gap-2"
        >
          {hasBlogs && (
            <div className="inline-flex items-center gap-0.5 sm:gap-1 p-0.5 sm:p-1 rounded-full bg-white/5 border border-[var(--hairline)]">
              {(
                [
                  ['all', 'All'],
                  ['blog', 'Articles'],
                  ['decks', 'Workshops'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    onPlayClick();
                    setFragmentsFilter(key);
                  }}
                  aria-pressed={fragmentsFilter === key}
                  className={`px-3 sm:px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-semibold transition-colors border-0 cursor-pointer ${
                    fragmentsFilter === key
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'bg-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => onTogglePdf(UNLOCK_MINI_FRAGMENT)}
            aria-expanded={miniPdfOpen}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border-0 text-[11px] sm:text-xs font-bold cursor-pointer transition-all bg-[var(--accent)] text-[var(--accent-ink)] hover:brightness-105 ${
              miniPdfOpen ? 'ring-2 ring-[var(--ink)]/50' : ''
            }`}
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Hypermind Mini</span>
          </button>
        </div>

        <ul
          data-ui-interactive="true"
          className="mt-3 sm:mt-4 m-0 p-0 list-none border-t border-[var(--hairline)]"
        >
          {visibleFragments.map((item) => {
            const isPdfOpen = activePdfId === item.id;
            const isBlogOpen = Boolean(item.blogSlug && activeBlogSlug === item.blogSlug);

            if (item.blogSlug) {
              return (
                <li key={item.id} className="border-b border-[var(--hairline)]">
                  <button
                    type="button"
                    onClick={() => onOpenBlog(item)}
                    aria-expanded={isBlogOpen}
                    className={`group w-full text-left border-0 py-2 sm:py-3 px-1.5 flex flex-col sm:flex-row sm:items-baseline justify-between gap-0.5 sm:gap-6 text-inherit transition-colors cursor-pointer ${
                      isBlogOpen ? 'bg-[var(--accent-soft)]' : 'bg-transparent hover:bg-white/4'
                    }`}
                  >
                    <div className="min-w-0">
                      <span
                        className={`block text-[0.9rem] sm:text-[0.98rem] font-bold tracking-[-0.015em] leading-[1.28] transition-colors ${
                          isBlogOpen
                            ? 'text-[var(--accent)]'
                            : 'text-[var(--ink)] group-hover:text-[var(--accent)]'
                        }`}
                      >
                        {item.title}
                        <BookOpen
                          className={`inline-block align-[-0.14em] ml-1.5 w-3.5 h-3.5 transition-colors ${
                            isBlogOpen
                              ? 'text-[var(--accent)]'
                              : 'text-[var(--accent)]/80 group-hover:text-[var(--accent)]'
                          }`}
                          aria-hidden="true"
                        />
                      </span>
                      <p className="mt-0.5 mb-0 hidden sm:block text-[0.83rem] leading-[1.42] text-[var(--muted)] max-w-[42ch] line-clamp-2">
                        {item.topic}
                      </p>
                    </div>
                    <div className="flex sm:flex-col items-center sm:items-end gap-2 sm:gap-0.5 shrink-0 text-[11px] text-[var(--dim)]">
                      <span className="font-semibold text-[var(--accent)]">
                        {item.readTime ?? item.format}
                      </span>
                      <span className="font-medium whitespace-nowrap">
                        {renderMixedDate(item.date)}
                      </span>
                    </div>
                  </button>
                </li>
              );
            }

            if (item.embedInPagePdf) {
              return (
                <li key={item.id} className="border-b border-[var(--hairline)]">
                  <button
                    type="button"
                    onClick={() => onTogglePdf(item)}
                    aria-expanded={isPdfOpen}
                    className={`group w-full text-left border-0 py-2 sm:py-3 px-1.5 flex flex-col sm:flex-row sm:items-baseline justify-between gap-0.5 sm:gap-6 text-inherit transition-colors cursor-pointer ${
                      isPdfOpen ? 'bg-[var(--accent-soft)]' : 'bg-transparent hover:bg-white/4'
                    }`}
                  >
                    <div className="min-w-0">
                      <span
                        className={`block text-[0.9rem] sm:text-[0.98rem] font-bold tracking-[-0.015em] leading-[1.28] transition-colors ${
                          isPdfOpen
                            ? 'text-[var(--accent)]'
                            : 'text-[var(--ink)] group-hover:text-[var(--accent)]'
                        }`}
                      >
                        {item.title}
                        <FileText
                          className={`inline-block align-[-0.14em] ml-1.5 w-3.5 h-3.5 transition-colors ${
                            isPdfOpen
                              ? 'text-[var(--accent)]'
                              : 'text-[var(--dim)] group-hover:text-[var(--accent)]'
                          }`}
                          aria-hidden="true"
                        />
                      </span>
                      <p className="mt-0.5 mb-0 hidden sm:block text-[0.83rem] leading-[1.42] text-[var(--muted)] max-w-[42ch]">
                        {item.topic}
                      </p>
                    </div>
                    <div className="flex sm:flex-col items-center sm:items-end gap-2 sm:gap-0.5 shrink-0 text-[11px] text-[var(--dim)]">
                      <span className="font-medium text-[var(--gold)]">{item.location}</span>
                      <span className="font-medium whitespace-nowrap">
                        {renderMixedDate(item.date)} · {item.format}
                      </span>
                    </div>
                  </button>
                </li>
              );
            }

            return (
              <li key={item.id} className="border-b border-[var(--hairline)]">
                <a
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group w-full text-left py-2 sm:py-3 px-1.5 flex flex-col sm:flex-row sm:items-baseline justify-between gap-0.5 sm:gap-6 text-inherit no-underline hover:bg-white/4 transition-colors"
                >
                  <div className="min-w-0">
                    <span className="block text-[0.9rem] sm:text-[0.98rem] font-bold tracking-[-0.015em] leading-[1.28] text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors">
                      {item.title}
                      <ArrowUpRight
                        className="inline-block align-[-0.14em] ml-1.5 w-3.5 h-3.5 sm:w-4 sm:h-4 text-[var(--dim)] group-hover:text-[var(--accent)] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                        aria-hidden="true"
                      />
                    </span>
                    <p className="mt-0.5 mb-0 hidden sm:block text-[0.83rem] leading-[1.42] text-[var(--muted)] max-w-[42ch]">
                      {item.topic}
                    </p>
                  </div>
                  <div className="flex sm:flex-col items-center sm:items-end gap-2 sm:gap-0.5 shrink-0 text-[11px] text-[var(--dim)]">
                    <span className="font-medium text-[var(--gold)]">{item.location}</span>
                    <span className="font-medium whitespace-nowrap">
                      {renderMixedDate(item.date)} · {item.format}
                    </span>
                  </div>
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  if (chapter === 'lab') {
    return (
      <div key="lab" className="max-w-[740px]">
        <h2 className={SECTION_HEADLINE_CLASS}>
          Cut me. I bleed digital.
        </h2>

        <p className="mt-2 sm:mt-3 mb-0 text-[0.88rem] sm:text-[0.95rem] leading-[1.48] text-[var(--muted)] max-w-[56ch]">
          The solivagant workshop where ideas are built to test what happens when human taste steers
          the machine.
        </p>

        <div
          data-ui-interactive="true"
          className="mt-2.5 sm:mt-3.5 flex flex-wrap items-center justify-start gap-2"
        >
          <div className="inline-flex items-center gap-0.5 sm:gap-1 p-0.5 sm:p-1 rounded-full bg-white/5 border border-[var(--hairline)]">
            <button
              type="button"
              onClick={() => {
                onPlayClick();
                setLabTab('play');
              }}
              aria-pressed={labTab === 'play'}
              className={`px-3 sm:px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-semibold transition-colors border-0 cursor-pointer ${
                labTab === 'play'
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'bg-transparent text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              Play
            </button>
            <button
              type="button"
              onClick={() => {
                onPlayClick();
                setLabTab('work');
              }}
              aria-pressed={labTab === 'work'}
              className={`px-3 sm:px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-semibold transition-colors border-0 cursor-pointer ${
                labTab === 'work'
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'bg-transparent text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              Work
            </button>
          </div>

          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={onTriggerImageUpload}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full bg-white/8 hover:bg-white/14 border border-[var(--hairline)] text-[11px] sm:text-xs font-semibold text-[var(--ink)] cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span className="max-w-[140px] truncate">
                {customSceneName ? customSceneName : 'Sculpt Photo / Sketch'}
              </span>
            </button>
            {customSceneName && (
              <button
                type="button"
                onClick={onResetScene}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-transparent border border-[var(--hairline)] text-[11px] sm:text-xs font-medium text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        <div
          data-ui-interactive="true"
          className="mt-3 sm:mt-4 grid grid-cols-1 md:grid-cols-[204px_1fr] gap-2.5 sm:gap-4 items-start"
        >
          <div
            role="tablist"
            aria-label={
              labTab === 'play'
                ? 'Play — sensory experiments, craft, and generative studies'
                : 'Work — velocity experiments and brand intelligence tools'
            }
            className="flex flex-wrap md:flex-col gap-1"
          >
            {visibleLab.map((item) => {
              const selected = item.id === activeLab.id;
              return (
                <div
                  key={item.id}
                  className={`md:w-full rounded-xl border transition-colors flex items-center justify-between gap-1 ${
                    selected
                      ? 'bg-[var(--accent-soft)] border-[var(--glass-border)] text-[var(--ink)]'
                      : 'bg-white/[0.04] md:bg-transparent border-white/[0.08] md:border-transparent text-[var(--muted)] hover:text-[var(--ink)] hover:bg-white/[0.05]'
                  }`}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => {
                      onPlayClick();
                      if (labTab === 'play') setActivePlayId(item.id);
                      else setActiveWorkId(item.id);
                    }}
                    className="flex-1 text-left py-1.5 md:py-2 pl-2.5 sm:pl-3 md:pl-3.5 pr-1.5 bg-transparent border-0 cursor-pointer text-inherit min-w-0"
                  >
                    <span
                      className={`text-[0.76rem] md:text-[0.88rem] whitespace-nowrap block truncate ${
                        selected ? 'font-bold text-[var(--accent)]' : 'font-semibold'
                      }`}
                    >
                      {item.shortTitle}
                    </span>
                  </button>
                  {item.href && (
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${item.shortTitle}`}
                      title={`Open ${item.hrefLabel ?? item.shortTitle}`}
                      className="hidden md:inline-flex items-center justify-center w-7 h-7 mr-1.5 rounded-lg text-[var(--accent)] hover:bg-[var(--accent)]/14 transition-colors shrink-0"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              );
            })}
          </div>

          <div
            role="tabpanel"
            className={`bk-glass-quiet rounded-2xl overflow-hidden min-h-[168px] lg:min-h-[246px] ${
              activeLab.gallery && activeLab.gallery.length > 0
                ? 'flex flex-col'
                : 'grid grid-cols-1 sm:grid-cols-[2fr_1fr]'
            }`}
          >
            {activeLab.gallery && activeLab.gallery.length > 0 ? (
              (() => {
                const slides = activeLab.gallery;
                const safeIdx = ((displayedStudyIndex % slides.length) + slides.length) % slides.length;
                const slide = slides[safeIdx];
                return (
                  <>
                    <div className="relative h-[164px] sm:h-[214px] bg-black/60 overflow-hidden group">
                      <button
                        type="button"
                        onClick={() => {
                          onPlayClick();
                          setStudyIndex((i) => (i + 1) % slides.length);
                        }}
                        aria-label="Next generative study"
                        className="w-full h-full p-0 border-0 bg-transparent block cursor-pointer"
                      >
                        <img
                          key={slide.id}
                          src={slide.imageSrc}
                          alt={slide.title}
                          loading="lazy"
                          decoding="async"
                          style={{ objectPosition: slide.focalPoint ?? '50% 50%' }}
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onPlayClick();
                          setStudyIndex((i) => (i - 1 + slides.length) % slides.length);
                        }}
                        aria-label="Previous study"
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-8 h-8 rounded-full bg-black/65 hover:bg-black/85 border border-white/15 text-[var(--ink)] cursor-pointer transition-colors"
                      >
                        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onPlayClick();
                          setStudyIndex((i) => (i + 1) % slides.length);
                        }}
                        aria-label="Next study"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-8 h-8 rounded-full bg-black/65 hover:bg-black/85 border border-white/15 text-[var(--ink)] cursor-pointer transition-colors"
                      >
                        <ChevronRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="px-3.5 sm:px-5 pt-3 pb-3.5 sm:pb-4 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="m-0 text-sm sm:text-base font-extrabold tracking-[-0.02em] text-[var(--ink)]">
                          {slide.title}
                        </h3>

                        <button
                          type="button"
                          onClick={() => {
                            onPlayClick();
                            onSculptPhotoUrl(slide.imageSrc, slide.title);
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[11px] font-bold border-0 cursor-pointer hover:brightness-105 shrink-0 transition-all"
                        >
                          <Sparkles className="w-3 h-3" aria-hidden="true" />
                          <span>Sculpt Scene</span>
                        </button>
                      </div>

                      <p className="m-0 min-h-[3.75rem] text-[0.8rem] sm:text-[0.86rem] leading-[1.46] text-[var(--ink)]/84 line-clamp-3">
                        {slide.caption}
                      </p>
                    </div>
                  </>
                );
              })()
            ) : (
              <>
                <div className="p-3.5 sm:p-5 flex flex-col gap-2 sm:gap-2.5 min-w-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="m-0 text-base sm:text-lg font-extrabold tracking-[-0.02em] text-[var(--ink)]">
                      {activeLab.title}
                    </h3>
                    {activeLab.year && (
                      <span className="font-semibold text-xs text-[var(--gold)] shrink-0">
                        {renderMixedDate(activeLab.year)}
                      </span>
                    )}
                  </div>
                  <p className="m-0 text-[0.84rem] sm:text-[0.9rem] leading-[1.54] text-[var(--ink)]/88">
                    {activeLab.summary}
                  </p>
                  {activeLab.href && (
                    <div className="mt-auto pt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm font-semibold">
                      <a
                        href={activeLab.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[var(--accent)] hover:brightness-110 no-underline"
                      >
                        <span>{activeLab.hrefLabel}</span>
                        <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                      </a>
                      {activeLab.secondaryHref && activeLab.secondaryLabel && (
                        <a
                          href={activeLab.secondaryHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-[var(--ink)]/84 hover:text-[var(--accent)] no-underline transition-colors"
                        >
                          <span>{activeLab.secondaryLabel}</span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-[var(--dim)]" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  )}
                </div>

                {/* 1/3 right-hand mini-preview column for every Play & Work project */}
                {activeLab.previewSrc && (
                  <a
                    href={
                      activeLab.id === 'leathercraft' && activeLab.secondaryHref
                        ? activeLab.secondaryHref
                        : (activeLab.href ?? '#')
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Preview ${activeLab.title}`}
                    className="relative min-h-[136px] sm:min-h-full bg-black/55 border-t sm:border-t-0 sm:border-l border-[var(--hairline)] overflow-hidden group block"
                  >
                    <img
                      src={activeLab.previewSrc}
                      alt={`${activeLab.shortTitle} preview`}
                      loading="lazy"
                      decoding="async"
                      style={{ objectPosition: activeLab.previewPosition ?? '50% 50%' }}
                      className={`w-full h-full transition-transform duration-500 group-hover:scale-[1.05] ${
                        activeLab.previewFit === 'contain' ? 'object-contain p-2' : 'object-cover'
                      }`}
                    />
                    <span
                      className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent pointer-events-none"
                      aria-hidden="true"
                    />
                    <span className="absolute right-2 bottom-2 inline-flex items-center justify-center w-6 h-6 rounded-full bg-black/70 border border-white/15 text-[var(--accent)] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  </a>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Chapter 6: Connect
  return (
    <div key="connect" className="max-w-[580px]">
      <h2 className={SECTION_HEADLINE_CLASS}>
        Let’s build something worthy of a memory.
      </h2>

      <p className="mt-3.5 sm:mt-4 mb-0 text-[0.96rem] sm:text-[1.02rem] leading-[1.55] text-[var(--muted)] max-w-[48ch]">
        For executive advisory, creative transformation, investment conversations, or commercial
        insights on AI and brand.
      </p>

      <div data-ui-interactive="true" className="mt-5 sm:mt-7 flex flex-wrap items-center gap-3">
        <a
          href={`mailto:${CONTACT_INFO.email}`}
          className="inline-flex items-center gap-2 px-5 py-2.5 sm:py-3 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-bold tracking-[-0.01em] hover:brightness-105 transition-all no-underline"
        >
          <span>{CONTACT_INFO.email}</span>
          <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
        </a>
      </div>

      <div
        data-ui-interactive="true"
        className="mt-5 sm:mt-7 pt-4 sm:pt-5 border-t border-[var(--hairline)] grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5 text-sm"
      >
        <div>
          <div className="font-semibold text-[var(--ink)]">{CONTACT_INFO.addressLine1}</div>
          <div className="text-[var(--muted)] mt-0.5">{CONTACT_INFO.addressLine2}</div>
          <a
            href={CONTACT_INFO.phoneHref}
            className="inline-block mt-1.5 sm:mt-2 font-mono-nums text-[var(--gold)] hover:text-[var(--accent)] no-underline transition-colors"
          >
            {CONTACT_INFO.phone}
          </a>
        </div>

        <div className="flex flex-col gap-2 content-start">
          <div className="flex flex-wrap gap-x-4 sm:gap-x-5 gap-y-1.5">
            {CONTACT_INFO.primaryLinks.map((link) => (
              <a
                key={link.label}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[var(--ink)]/88 hover:text-[var(--accent)] transition-colors no-underline"
              >
                <span>{link.label}</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[var(--dim)]" aria-hidden="true" />
              </a>
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 sm:gap-x-5 gap-y-1.5">
            {CONTACT_INFO.socialLinks.map((link) => (
              <a
                key={link.label}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[var(--ink)]/88 hover:text-[var(--accent)] transition-colors no-underline"
              >
                <span>{link.label}</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[var(--dim)]" aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
