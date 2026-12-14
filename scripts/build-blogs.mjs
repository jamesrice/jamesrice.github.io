#!/usr/bin/env node
/**
 * Backlands Editorial Blog Builder (zero external dependencies)
 *
 * Reads every Markdown article in `content/blogs/*.md` and generates:
 *   1. `src/data/blogs.json`            — Fragments menu data + pre-rendered editorial HTML
 *   2. `public/blogs/<slug>/index.html` — Standalone magazine HTML with OpenGraph/Twitter SEO
 *   3. `public/blogs/index.html`        — Editorial archive index of all dispatches
 *
 * Runs automatically via `npm run blogs:build` and `npm run build` (including GitHub Actions CI).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONTENT_DIR = path.join(ROOT, 'content', 'blogs');
const DATA_OUT = path.join(ROOT, 'src', 'data', 'blogs.json');
const PUBLIC_BLOG_DATA_DIR = path.join(ROOT, 'public', 'assets', 'data', 'blogs');
const PUBLIC_BLOGS_DIR = path.join(ROOT, 'public', 'blogs');
const SITEMAP_OUT = path.join(ROOT, 'public', 'sitemap.xml');
const CSS_PATH = path.join(ROOT, 'src', 'styles', 'blogEditorial.css');
const SITE_ORIGIN = 'https://backlands.com';
const GTM_ID = 'GTM-PMCW5NGW';
const GTM_HEAD_SNIPPET = `<!-- Google Tag Manager -->
    <script>
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
      function gtag() { window.dataLayer.push(arguments); }
      gtag('js', new Date());
    </script>
    <script async src="https://www.googletagmanager.com/gtm.js?id=${GTM_ID}"></script>
    <!-- End Google Tag Manager -->`;
const GTM_BODY_NOSCRIPT = `<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${GTM_ID}" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>`;

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(str) {
  return escapeHtml(str).replace(/'/g, '&#39;');
}

function parseFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    throw new Error('Blog markdown file is missing YAML frontmatter delimited by ---');
  }
  const fmBlock = match[1];
  const body = match[2].trim();
  const meta = {};

  for (const line of fmBlock.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx === -1) continue;
    const key = trimmed.slice(0, colonIdx).trim();
    let val = trimmed.slice(colonIdx + 1).trim();

    if (val.startsWith('[') && val.endsWith(']')) {
      meta[key] = val
        .slice(1, -1)
        .split(',')
        .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
        .filter(Boolean);
    } else {
      val = val.replace(/^['"]|['"]$/g, '');
      meta[key] = val;
    }
  }
  return { meta, body };
}

function formatInline(text) {
  // 1. Escape HTML first
  let out = escapeHtml(text);

  // 2. Markdown links [label](https://...)
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)/g, (_m, label, url) => {
    const isExt = /^https?:\/\//.test(url);
    const attrs = isExt ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<a href="${url}"${attrs}>${label}</a>`;
  });

  // 3. Bare URLs not already inside an href="..."
  out = out.replace(/(^|[\s(·])(https?:\/\/[^\s<)]+)/g, (_m, lead, rawUrl) => {
    const cleanUrl = rawUrl.replace(/[.,;!?]+$/, '');
    const trailing = rawUrl.slice(cleanUrl.length);
    const display = cleanUrl.replace(/^https?:\/\/(www\.)?/, '');
    return `${lead}<a href="${cleanUrl}" target="_blank" rel="noopener noreferrer">${display}</a>${trailing}`;
  });

  // 4. Inline code `...`
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');

  // 5. Bold **...**
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  // 6. Italic *...*
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');

  return out;
}

function renderMarkdownToEditorialHtml(markdown) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const htmlParts = [];
  let i = 0;
  let assignedLead = false;
  let inSources = false;
  let shortVersion = null;

  while (i < lines.length) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    if (!line) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^---+$/.test(line)) {
      i++;
      // If followed by ### Sources, let .bk-blog-sources render its own divider
      let look = i;
      while (look < lines.length && !lines[look].trim()) look++;
      if (lines[look]?.trim().toLowerCase() === '### sources') {
        continue;
      }
      htmlParts.push('<hr />');
      continue;
    }

    // Inline editorial image: ![alt](src)
    const imgMatch = line.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch) {
      const alt = escapeAttr(imgMatch[1]);
      const src = escapeAttr(imgMatch[2]);
      htmlParts.push(
        `<figure class="bk-blog-hero"><div class="bk-blog-hero-card"><div class="bk-blog-hero-media"><img src="${src}" alt="${alt}" loading="lazy" decoding="async" /></div></div></figure>`
      );
      i++;
      continue;
    }

    // Headings
    if (line.startsWith('### ')) {
      const heading = line.slice(4).trim();
      if (heading.toLowerCase() === 'sources') {
        inSources = true;
        i++;
        const sourceItems = [];
        while (i < lines.length) {
          const sLine = lines[i].trim();
          if (!sLine) {
            i++;
            continue;
          }
          if (sLine.startsWith('- ') || sLine.startsWith('* ')) {
            sourceItems.push(`<li>${formatInline(sLine.slice(2).trim())}</li>`);
            i++;
          } else {
            break;
          }
        }
        htmlParts.push(
          `<section class="bk-blog-sources" aria-label="Sources"><h3>Sources</h3><ul>${sourceItems.join('')}</ul></section>`
        );
        continue;
      }
      htmlParts.push(`<h3>${formatInline(heading)}</h3>`);
      i++;
      continue;
    }

    if (line.startsWith('## ')) {
      inSources = false;
      htmlParts.push(`<h2>${formatInline(line.slice(3).trim())}</h2>`);
      i++;
      continue;
    }

    // Executive Brief ("Short version") -> extracted so it attaches as the collapsible base of the hero image
    const briefMatch = line.match(/^\*\*(Short version|TL;DR|Key takeaways|In brief)\*\*$/i);
    if (briefMatch && !shortVersion) {
      const label = briefMatch[1];
      i++;
      while (i < lines.length && !lines[i].trim()) i++;
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(formatInline(lines[i].trim().replace(/^[-*]\s+/, '')));
        i++;
      }
      if (items.length > 0) {
        shortVersion = { label, items };
      }
      continue;
    }

    // Pull Quote (> ...)
    if (line.startsWith('>')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      htmlParts.push(
        `<blockquote class="bk-blog-quote"><p>${formatInline(quoteLines.join(' '))}</p></blockquote>`
      );
      continue;
    }

    // Numbered Action Playbook (1. ...)
    if (/^\d+\.\s+/.test(line)) {
      const items = [];
      let step = 1;
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const text = lines[i].trim().replace(/^\d+\.\s+/, '');
        const num = String(step).padStart(2, '0');
        items.push(`<li><span class="bk-blog-step-num">${num}</span><div>${formatInline(text)}</div></li>`);
        step++;
        i++;
      }
      htmlParts.push(`<ol class="bk-blog-playbook">${items.join('')}</ol>`);
      continue;
    }

    // Standard bullet list
    if (/^[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(`<li>${formatInline(lines[i].trim().replace(/^[-*]\s+/, ''))}</li>`);
        i++;
      }
      htmlParts.push(`<ul class="bk-blog-list">${items.join('')}</ul>`);
      continue;
    }

    // Collect paragraph lines
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('>') &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !/^---+$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    const para = paraLines.join(' ');

    // Magazine Stat Callout: paragraph starting with **6.7%** / **6%** / **$4.2B** / **10x**
    const statMatch = para.match(/^\*\*([+$~]?\d+(?:\.\d+)?[%xXBMK+]*)\*\*\s+([\s\S]+)$/);
    if (statMatch) {
      const statNum = statMatch[1];
      let rest = statMatch[2];
      let citeHtml = '';
      const citeMatch = rest.match(/^(.*?)\s*\*\(([^)]+)\)\*\s*$/);
      if (citeMatch) {
        rest = citeMatch[1].trim();
        citeHtml = `<cite class="bk-blog-stat-cite">${escapeHtml(citeMatch[2])}</cite>`;
      }
      htmlParts.push(
        `<figure class="bk-blog-stat"><div class="bk-blog-stat-num">${escapeHtml(statNum)}</div><figcaption class="bk-blog-stat-body">${formatInline(rest)}${citeHtml}</figcaption></figure>`
      );
      continue;
    }

    const cls = !assignedLead && !inSources ? ' class="bk-blog-lead"' : '';
    if (!assignedLead && !inSources) assignedLead = true;
    htmlParts.push(`<p${cls}>${formatInline(para)}</p>`);
  }

  return { html: htmlParts.join('\n'), shortVersion };
}

function estimateReadTime(markdown) {
  const words = markdown
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[#>*_`[\]()-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;
  const mins = Math.max(1, Math.round(words / 225));
  return `${mins} min read`;
}

function buildStandaloneArticleHtml(article, editorialCss, prevArticle, nextArticle) {
  const canonical = `${SITE_ORIGIN}${article.href}`;
  const ogImage = article.heroImage
    ? article.heroImage.startsWith('http')
      ? article.heroImage
      : `${SITE_ORIGIN}${article.heroImage}`
    : `${SITE_ORIGIN}/og-image.jpg`;

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: article.title,
    description: article.subtitle || article.topic,
    image: ogImage,
    datePublished: article.isoDate,
    author: {
      '@type': 'Person',
      name: article.author || 'James Rice',
      url: SITE_ORIGIN,
    },
    publisher: {
      '@type': 'Person',
      name: 'James Rice — Backlands',
      url: SITE_ORIGIN,
    },
    mainEntityOfPage: canonical,
  });

  const renderBriefDrawerHtml = (brief, attached) => {
    const itemsHtml = brief.items.map((item) => `<li>${item}</li>`).join('');
    return `<div class="${attached ? 'bk-blog-brief-dock' : 'bk-blog-brief-standalone'}">
      <button type="button" class="bk-blog-brief-trigger" id="bk-brief-trigger" aria-expanded="false" aria-controls="bk-brief-panel">
        <span class="bk-blog-brief-trigger-left">
          <span class="bk-blog-brief-dot" aria-hidden="true"></span>
          <span class="bk-blog-brief-label">${escapeHtml(brief.label)}</span>
          <span class="bk-blog-brief-hint bk-blog-hide-mobile" id="bk-brief-hint">${brief.items.length} key takeaways</span>
        </span>
        <span class="bk-blog-brief-chevron" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
        </span>
      </button>
      <div class="bk-blog-brief-panel" id="bk-brief-panel" data-open="false">
        <div class="bk-blog-brief-inner">
          <ul class="bk-blog-brief-list">${itemsHtml}</ul>
        </div>
      </div>
    </div>`;
  };

  const heroBlock = article.heroImage
    ? `<figure class="bk-blog-hero">
        <div class="bk-blog-hero-card">
          <div class="bk-blog-hero-media">
            <img src="${escapeAttr(article.heroImage)}" alt="${escapeAttr(article.heroAlt || article.title)}" width="1400" height="940" fetchpriority="high" />
          </div>
          ${article.shortVersion ? renderBriefDrawerHtml(article.shortVersion, true) : ''}
        </div>
      </figure>`
    : article.shortVersion
      ? renderBriefDrawerHtml(article.shortVersion, false)
      : '';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    ${GTM_HEAD_SNIPPET}
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(article.title)} — James Rice · BACKLANDS</title>
    <meta name="description" content="${escapeAttr(article.subtitle || article.topic)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/site.webmanifest" />
    <link rel="canonical" href="${escapeAttr(canonical)}" />
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="BACKLANDS — James Rice" />
    <meta property="og:title" content="${escapeAttr(article.title)}" />
    <meta property="og:description" content="${escapeAttr(article.subtitle || article.topic)}" />
    <meta property="og:url" content="${escapeAttr(canonical)}" />
    <meta property="og:image" content="${escapeAttr(ogImage)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeAttr(article.title)}" />
    <meta name="twitter:description" content="${escapeAttr(article.subtitle || article.topic)}" />
    <meta name="twitter:image" content="${escapeAttr(ogImage)}" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;700&family=Plus+Jakarta+Sans:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400;1,600&display=swap" rel="stylesheet" />
    <script type="application/ld+json">${jsonLd}</script>
    <style>
      *, *::before, *::after { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; min-height: 100%; }
      ${editorialCss}
    </style>
  </head>
  <body class="bk-blog-surface">
    ${GTM_BODY_NOSCRIPT}
    <header class="bk-blog-topbar">
      <div class="bk-blog-topbar-inner">
        <a class="bk-blog-back" href="/?space=fragments">
          <span aria-hidden="true">←</span>
          <span>Back to Fragments</span>
        </a>
        <div class="bk-blog-controls">
          <button type="button" class="bk-blog-pill-btn" id="bk-copy-link">
            Share
          </button>
        </div>
      </div>
      <div class="bk-blog-progress-track" aria-hidden="true">
        <div class="bk-blog-progress-bar" id="bk-progress-bar"></div>
      </div>
    </header>

    <main class="bk-blog-shell">
      <article>
        <header class="bk-blog-header">
          <h1 class="bk-blog-title">${escapeHtml(article.title)}</h1>
          ${article.subtitle ? `<p class="bk-blog-dek">${escapeHtml(article.subtitle)}</p>` : ''}
          <div class="bk-blog-byline">
            <span>By <strong>${escapeHtml(article.author || 'James Rice')}</strong></span>
            <span class="bk-blog-byline-meta">${escapeHtml(article.date)} · ${escapeHtml(article.readTime)} · ${escapeHtml(article.location)}</span>
          </div>
        </header>

        ${heroBlock}

        <div class="bk-blog-prose">
          ${article.html}
        </div>

        ${
          prevArticle || nextArticle
            ? `<nav class="bk-blog-pager" aria-label="More articles">
          ${
            prevArticle
              ? `<a class="bk-blog-pager-card" href="${escapeAttr(prevArticle.href)}">
            <span class="bk-blog-pager-dir">← Previous</span>
            <span class="bk-blog-pager-title">${escapeHtml(prevArticle.title)}</span>
            <span class="bk-blog-pager-date">${escapeHtml(prevArticle.date)}</span>
          </a>`
              : ''
          }
          ${
            nextArticle
              ? `<a class="bk-blog-pager-card bk-blog-pager-card--next" href="${escapeAttr(nextArticle.href)}">
            <span class="bk-blog-pager-dir">Next →</span>
            <span class="bk-blog-pager-title">${escapeHtml(nextArticle.title)}</span>
            <span class="bk-blog-pager-date">${escapeHtml(nextArticle.date)}</span>
          </a>`
              : ''
          }
        </nav>`
            : ''
        }

        <footer class="bk-blog-footer">
          <div class="bk-blog-signoff">
            <strong>James Rice</strong> — CEO of Fiction Tribe™ · Backlands
          </div>
          <a class="bk-blog-pill-btn" href="/?space=fragments">← All Fragments</a>
        </footer>
      </article>
    </main>

    <script>
      (() => {
        const copyBtn = document.getElementById('bk-copy-link');
        const progress = document.getElementById('bk-progress-bar');
        const briefTrigger = document.getElementById('bk-brief-trigger');
        const briefPanel = document.getElementById('bk-brief-panel');
        const briefHint = document.getElementById('bk-brief-hint');
        const defaultHint = briefHint?.textContent || '';

        briefTrigger?.addEventListener('click', () => {
          const isOpen = briefPanel?.getAttribute('data-open') === 'true';
          const next = !isOpen;
          briefPanel?.setAttribute('data-open', next ? 'true' : 'false');
          briefTrigger.setAttribute('aria-expanded', next ? 'true' : 'false');
          if (briefHint) briefHint.textContent = next ? 'Hide summary' : defaultHint;
        });

        copyBtn?.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(window.location.href);
            copyBtn.textContent = 'Copied';
            setTimeout(() => { copyBtn.textContent = 'Share'; }, 1800);
          } catch {}
        });

        const updateProgress = () => {
          const doc = document.documentElement;
          const max = Math.max(1, doc.scrollHeight - window.innerHeight);
          const pct = Math.min(100, Math.max(0, (window.scrollY / max) * 100));
          if (progress) progress.style.width = pct.toFixed(1) + '%';
        };
        window.addEventListener('scroll', updateProgress, { passive: true });
        window.addEventListener('resize', updateProgress, { passive: true });
        updateProgress();
      })();
    </script>
  </body>
</html>
`;
}

function buildBlogArchiveIndexHtml(articles, editorialCss) {
  const cards = articles
    .map(
      (a) => `
      <a href="${escapeAttr(a.href)}" style="display:grid;grid-template-columns:1fr;gap:1.1rem;padding:1.4rem;border-radius:1rem;border:1px solid var(--blog-hairline);background:var(--blog-card);text-decoration:none;color:inherit;transition:border-color 180ms ease;">
        ${
          a.heroImage
            ? `<div style="border-radius:0.75rem;overflow:hidden;border:1px solid var(--blog-hairline);aspect-ratio:16/9;"><img src="${escapeAttr(a.heroImage)}" alt="${escapeAttr(a.heroAlt || a.title)}" style="width:100%;height:100%;object-fit:cover;display:block;" loading="lazy" /></div>`
            : ''
        }
        <div>
          <div class="bk-blog-kicker" style="margin-bottom:0.5rem;">
            <span class="bk-blog-kicker-dot"></span>
            <span>${escapeHtml(a.date)}</span>
            <span>·</span>
            <span>${escapeHtml(a.readTime)}</span>
          </div>
          <h2 style="margin:0;font-size:clamp(1.25rem,1rem + 0.8vw,1.65rem);font-weight:800;letter-spacing:-0.025em;color:var(--blog-ink);line-height:1.18;">${escapeHtml(a.title)}</h2>
          <p style="margin:0.65rem 0 0;font-size:0.96rem;line-height:1.58;color:var(--blog-muted);">${escapeHtml(a.subtitle || a.topic)}</p>
        </div>
      </a>`
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    ${GTM_HEAD_SNIPPET}
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Dispatches — James Rice · BACKLANDS</title>
    <meta name="description" content="Essays and dispatches from James Rice on creative velocity, AI, leadership, and brand." />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/site.webmanifest" />
    <link rel="canonical" href="${SITE_ORIGIN}/blogs/" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="BACKLANDS — James Rice" />
    <meta property="og:url" content="${SITE_ORIGIN}/blogs/" />
    <meta property="og:title" content="Dispatches — James Rice · BACKLANDS" />
    <meta property="og:description" content="Essays and dispatches from James Rice on creative velocity, AI, leadership, and brand." />
    <meta property="og:image" content="${SITE_ORIGIN}/og-image.jpg" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="Dispatches — James Rice · BACKLANDS" />
    <meta name="twitter:description" content="Essays and dispatches from James Rice on creative velocity, AI, leadership, and brand." />
    <meta name="twitter:image" content="${SITE_ORIGIN}/og-image.jpg" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
    <style>
      *, *::before, *::after { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; min-height: 100%; }
      ${editorialCss}
    </style>
  </head>
  <body class="bk-blog-surface">
    ${GTM_BODY_NOSCRIPT}
    <header class="bk-blog-topbar">
      <div class="bk-blog-topbar-inner">
        <a class="bk-blog-back" href="/?space=fragments">
          <span aria-hidden="true">←</span>
          <span>Back to Backlands</span>
        </a>
        <span class="bk-blog-byline-meta">JAMES RICE · FRAGMENTS</span>
      </div>
    </header>
    <main class="bk-blog-shell" style="max-width:860px;">
      <header class="bk-blog-header" style="margin-bottom:2.2rem;">
        <h1 class="bk-blog-title">Articles</h1>
        <p class="bk-blog-dek">Notes on pattern recognition, AI, leadership, and creative velocity.</p>
      </header>
      <div style="display:grid;gap:1.5rem;">
        ${cards}
      </div>
    </main>
  </body>
</html>
`;
}

function main() {
  if (!fs.existsSync(CONTENT_DIR)) {
    fs.mkdirSync(CONTENT_DIR, { recursive: true });
  }
  const editorialCss = fs.readFileSync(CSS_PATH, 'utf8');
  const mdFiles = fs
    .readdirSync(CONTENT_DIR)
    .filter((f) => f.endsWith('.md') && !f.startsWith('_'))
    .sort();

  const articles = [];

  for (const file of mdFiles) {
    const fullPath = path.join(CONTENT_DIR, file);
    const raw = fs.readFileSync(fullPath, 'utf8');
    const { meta, body } = parseFrontmatter(raw);
    const slug = (meta.slug || file.replace(/\.md$/, ''))
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');

    if (!meta.title) {
      throw new Error(`Missing required "title" in frontmatter of ${file}`);
    }

    const { html, shortVersion } = renderMarkdownToEditorialHtml(body);
    const readTime = meta.readTime || estimateReadTime(body);
    const href = `/blogs/${slug}/`;

    const article = {
      id: slug,
      slug,
      title: meta.title,
      subtitle: meta.subtitle || '',
      topic: meta.topic || meta.subtitle || '',
      date: meta.date || '',
      isoDate: meta.isoDate || '2026-01-01',
      location: meta.location || 'Backlands',
      format: meta.format || 'Article',
      author: meta.author || 'James Rice',
      readTime,
      href,
      heroImage: meta.heroImage || '',
      heroAlt: meta.heroAlt || meta.title,
      shortVersion,
      tags: Array.isArray(meta.tags) ? meta.tags : [],
      html,
    };

    articles.push(article);
  }

  // Sort newest-first by isoDate so prev/next pager links match archive chronology
  articles.sort((a, b) => (b.isoDate || '').localeCompare(a.isoDate || ''));

  // Write standalone SEO/OpenGraph HTML for each article with Previous / Next article links
  for (let idx = 0; idx < articles.length; idx++) {
    const article = articles[idx];
    const prevArticle = idx + 1 < articles.length ? articles[idx + 1] : null;
    const nextArticle = idx > 0 ? articles[idx - 1] : null;
    const outDir = path.join(PUBLIC_BLOGS_DIR, article.slug);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(
      path.join(outDir, 'index.html'),
      buildStandaloneArticleHtml(article, editorialCss, prevArticle, nextArticle),
      'utf8'
    );
  }

  // 1. Write lightweight index to src/data/blogs.json (keeps main app bundle tiny even at 100+ essays)
  const indexEntries = articles.map(({ html: _html, shortVersion: _sv, ...metaOnly }) => metaOnly);
  fs.writeFileSync(DATA_OUT, JSON.stringify(indexEntries, null, 2) + '\n', 'utf8');

  // 2. Write per-article JSON payloads to public/assets/data/blogs/<slug>.json for instant lazy in-app reader
  fs.mkdirSync(PUBLIC_BLOG_DATA_DIR, { recursive: true });
  for (const article of articles) {
    fs.writeFileSync(
      path.join(PUBLIC_BLOG_DATA_DIR, `${article.slug}.json`),
      JSON.stringify(article, null, 2) + '\n',
      'utf8'
    );
  }

  // 3. Write editorial archive index to public/blogs/index.html
  fs.mkdirSync(PUBLIC_BLOGS_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(PUBLIC_BLOGS_DIR, 'index.html'),
    buildBlogArchiveIndexHtml(articles, editorialCss),
    'utf8'
  );

  // 4. Write sitemap.xml covering main site, blog archive, and every article
  const todayIso = new Date().toISOString().slice(0, 10);
  const sitemapUrls = [
    { loc: `${SITE_ORIGIN}/`, lastmod: todayIso, priority: '1.0' },
    { loc: `${SITE_ORIGIN}/blogs/`, lastmod: articles[0]?.isoDate || todayIso, priority: '0.85' },
    ...articles.map((a) => ({
      loc: `${SITE_ORIGIN}${a.href}`,
      lastmod: a.isoDate || todayIso,
      priority: '0.8',
    })),
  ];
  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls
  .map(
    (u) => `  <url>
    <loc>${escapeHtml(u.loc)}</loc>
    <lastmod>${escapeHtml(u.lastmod)}</lastmod>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`;
  fs.writeFileSync(SITEMAP_OUT, sitemapXml, 'utf8');

  console.log(
    `Built ${articles.length} blog article(s) -> src/data/blogs.json, public/assets/data/blogs/, public/blogs/, & public/sitemap.xml`
  );
}

main();
