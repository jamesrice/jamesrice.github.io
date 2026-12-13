import { ArrowLeft, ArrowUpRight, Check, Moon, Share2, Sun, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FragmentEntry } from '../data/cv';
import '../styles/blogEditorial.css';

interface BlogArticlePayload {
  id: string;
  slug: string;
  title: string;
  subtitle?: string;
  topic: string;
  date: string;
  location: string;
  author?: string;
  readTime?: string;
  href: string;
  heroImage?: string;
  heroAlt?: string;
  heroCaption?: string;
  html: string;
}

interface BlogReaderModalProps {
  entry: FragmentEntry;
  onClose: () => void;
  onPlayClick?: () => void;
}

const articleCache = new Map<string, BlogArticlePayload>();

export function BlogReaderModal({ entry, onClose, onPlayClick }: BlogReaderModalProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const slug = entry.blogSlug || entry.id;

  const [article, setArticle] = useState<BlogArticlePayload | null>(
    () => articleCache.get(slug) ?? null
  );
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number>(0);
  const [copied, setCopied] = useState<boolean>(false);
  const [theme, setTheme] = useState<'dark' | 'paper'>(() => {
    try {
      return localStorage.getItem('bk-blog-theme') === 'paper' ? 'paper' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    let cancelled = false;
    const cached = articleCache.get(slug);
    if (cached) {
      setArticle(cached);
      setError(null);
      return;
    }

    setError(null);
    fetch(`/assets/data/blogs/${encodeURIComponent(slug)}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load article (${res.status})`);
        return res.json() as Promise<BlogArticlePayload>;
      })
      .then((data) => {
        if (cancelled) return;
        articleCache.set(slug, data);
        setArticle(data);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load this dispatch right now.');
      });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = 0;
    setProgress(0);
  }, [slug]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const max = Math.max(1, el.scrollHeight - el.clientHeight);
    setProgress(Math.min(100, Math.max(0, (el.scrollTop / max) * 100)));
  };

  const toggleTheme = () => {
    onPlayClick?.();
    setTheme((curr) => {
      const next = curr === 'paper' ? 'dark' : 'paper';
      try {
        localStorage.setItem('bk-blog-theme', next);
      } catch {
        /* Ignore storage restrictions */
      }
      return next;
    });
  };

  const handleShare = async () => {
    onPlayClick?.();
    const shareUrl = `${window.location.origin}${entry.href}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* Ignore clipboard errors */
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={entry.title}
      data-ui-interactive="true"
      data-blog-reader="true"
      data-blog-theme={theme}
      className="bk-blog-surface fixed inset-0 z-50 flex flex-col overflow-hidden select-text"
    >
      <header className="bk-blog-topbar shrink-0">
        <div className="bk-blog-topbar-inner">
          <button
            type="button"
            onClick={() => {
              onPlayClick?.();
              onClose();
            }}
            className="bk-blog-back"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Fragments</span>
          </button>

          <div className="bk-blog-controls">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'paper' ? 'Switch to Obsidian dark mode' : 'Switch to Paper reading mode'}
              className="bk-blog-pill-btn"
            >
              {theme === 'paper' ? (
                <>
                  <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Obsidian</span>
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Paper</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleShare()}
              className="bk-blog-pill-btn"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Share</span>
                </>
              )}
            </button>

            <a
              href={entry.href}
              target="_blank"
              rel="noopener noreferrer"
              title="Open standalone article permalink"
              className="bk-blog-pill-btn bk-blog-hide-mobile"
            >
              <span>Permalink</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </a>

            <button
              type="button"
              onClick={() => {
                onPlayClick?.();
                onClose();
              }}
              aria-label="Close article"
              className="bk-blog-pill-btn !px-2"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="bk-blog-progress-track" aria-hidden="true">
          <div className="bk-blog-progress-bar" style={{ width: `${progress.toFixed(1)}%` }} />
        </div>
      </header>

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain"
      >
        <main className="bk-blog-shell">
          {error ? (
            <div className="bk-blog-header text-center py-16">
              <p className="bk-blog-dek mx-auto">{error}</p>
              <div className="mt-6 flex justify-center gap-3">
                <a href={entry.href} className="bk-blog-pill-btn">
                  Open Standalone Page
                </a>
                <button type="button" onClick={onClose} className="bk-blog-pill-btn">
                  Return to Fragments
                </button>
              </div>
            </div>
          ) : !article ? (
            <div className="bk-blog-header py-20 flex justify-center">
              <span className="w-6 h-6 rounded-full border-2 border-[var(--blog-accent)]/35 border-t-[var(--blog-accent)] animate-spin" />
            </div>
          ) : (
            <article>
              <header className="bk-blog-header">
                <h1 className="bk-blog-title">{article.title}</h1>
                {article.subtitle && <p className="bk-blog-dek">{article.subtitle}</p>}
                <div className="bk-blog-byline">
                  <span>
                    By <strong>{article.author || 'James Rice'}</strong>
                  </span>
                  <span className="bk-blog-byline-meta">
                    {[article.date, article.readTime, article.location].filter(Boolean).join(' · ')}
                  </span>
                </div>
              </header>

              {article.heroImage && (
                <figure className="bk-blog-hero">
                  <div className="bk-blog-hero-frame">
                    <img
                      src={article.heroImage}
                      alt={article.heroAlt || article.title}
                      width={1400}
                      height={940}
                    />
                  </div>
                  {article.heroCaption && <figcaption>{article.heroCaption}</figcaption>}
                </figure>
              )}

              <div
                className="bk-blog-prose"
                dangerouslySetInnerHTML={{ __html: article.html }}
              />

              <footer className="bk-blog-footer">
                <div className="bk-blog-signoff">
                  <strong>James Rice</strong> — CEO of Fiction Tribe™ · Backlands
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onPlayClick?.();
                    onClose();
                  }}
                  className="bk-blog-pill-btn"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Back to Fragments</span>
                </button>
              </footer>
            </article>
          )}
        </main>
      </div>
    </div>
  );
}
