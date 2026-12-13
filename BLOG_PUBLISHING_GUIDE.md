# Backlands Blog Publishing Guide (LLM & Automation Reference)

This document explains how the `backlands.com` codebase works for blog publishing so any LLM or automated writing pipeline can add new articles cleanly, safely, and consistently without touching React components, WebGPU code, or HTML templates.

---

## 1. Architecture Overview (Single Source of Truth)

`backlands.com` is a Vite + React 19 + TypeScript + Three.js WebGPU site hosted on **GitHub Pages** from the `main` branch (`https://github.com/jamesrice/jamesrice.github.io`).

All blog articles live as plain Markdown files in **`content/blogs/`**. A zero-dependency Node build script (**`scripts/build-blogs.mjs`**) automatically runs on every `npm run blogs:build` and `npm run build` (including inside GitHub Actions CI) and generates four synced outputs from those Markdown files:

| Path | Role | Edit Manually? |
| --- | --- | --- |
| `content/blogs/<slug>.md` | **Authoritative article source** (YAML frontmatter + Markdown body) | **YES — create/edit here** |
| `public/assets/img/blogs/<slug>.jpg` | **Hero & inline article images** (`.jpg`, `.webp`, or `.png`) | **YES — save images here** |
| `src/data/blogs.json` | Lightweight Fragments menu index (sorted newest-first by `isoDate`) | **NO** (auto-generated) |
| `public/assets/data/blogs/<slug>.json` | Full pre-rendered editorial payload fetched lazily by the in-app Magazine Reader | **NO** (auto-generated) |
| `public/blogs/<slug>/index.html` | Standalone SEO + OpenGraph/Twitter Card magazine page (`https://backlands.com/blogs/<slug>/`) | **NO** (auto-generated) |
| `public/blogs/index.html` | Editorial archive index (`https://backlands.com/blogs/`) | **NO** (auto-generated) |

### How the Fragments Menu & Magazine Reader Work
- **`src/data/cv.ts`** imports `src/data/blogs.json`, builds `BLOG_FRAGMENTS`, and prepends them ahead of `CORE_FRAGMENTS` (the PDF field decks and field notes).
- **`src/components/ChapterView.tsx`** automatically renders every blog entry in the **Fragments** section with:
  - Filter pills (`All | Articles | Workshops`) so Fragments scales cleanly as articles accumulate.
  - Clean typographic listing (title, concise `topic` summary, `readTime`, and `date` — no inline thumbnails).
- Clicking an article row in Fragments opens **`src/components/BlogReaderModal.tsx`** (lazy-loaded full-screen **Archival Paper** Magazine Reader with top reading progress bar, copy-link Share button, standalone Permalink, collapsible `Short version` drawer attached to the base of the hero image, automatic bottom `← Previous` / `Next →` article pager, and `← Back to Fragments` / `Escape` close for seamless PWA / Home Screen navigation).
- Sharing `https://backlands.com/blogs/<slug>/` on LinkedIn, X, Slack, or iMessage serves the standalone static HTML page (`public/blogs/<slug>/index.html`) with full OpenGraph (`og:title`, `og:description`, `og:image`), Twitter Card (`summary_large_image`), JSON-LD `Article` schema, and the exact same magazine layout (`src/styles/blogEditorial.css`).

---

## 2. How to Publish a New Blog Article (4 Steps)

### Step 1: Choose a Clean URL Slug
Use lowercase kebab-case, 2–6 words, no dates or file extensions:
- Good: `seeing-around-corners`, `taste-beats-scale`, `post-agency-velocity`
- Resulting live URL: `https://backlands.com/blogs/<slug>/`

### Step 2: Save the Hero Image (and Optional Inline Images)
- Save the hero image to:
  `public/assets/img/blogs/<slug>.jpg` (`.webp` or `.png` also supported)
- **Recommended specs:**
  - Landscape orientation around **3:2** or **16:10** (e.g., `1400×940` or `1600×1000`), which looks sharp in the wide editorial hero frame and unfurls cleanly on LinkedIn/X OpenGraph cards.
  - Target file size **150–320 KB** (JPEG quality ~80–84 or WebP).
- Reference it in frontmatter using a root-relative path:
  `heroImage: /assets/img/blogs/<slug>.jpg`
- If an article uses additional inline images, save them as `public/assets/img/blogs/<slug>-02.jpg`, etc., and embed them in the Markdown body as:
  `![Descriptive alt text](/assets/img/blogs/<slug>-02.jpg)`

### Step 3: Create `content/blogs/<slug>.md`
Copy `content/blogs/_template.md` (files prefixed with `_` are ignored by the builder) and fill in the YAML frontmatter and Markdown body:

```markdown
---
slug: your-article-slug
title: Full Magazine Headline
subtitle: One-to-two sentence bold dek shown beneath the headline and in social link previews.
topic: Short one-sentence summary shown in the Fragments list menu (under ~110 characters).
date: January 2027
isoDate: 2027-01-15
location: Backlands
format: Blog
author: James Rice
heroImage: /assets/img/blogs/your-article-slug.jpg
heroAlt: Concise accessibility description of the hero photograph.
heroCaption: Optional short editorial caption beneath the hero frame.
tags: [AI Strategy, Leadership, Brand]
---

**Short version**
- First executive takeaway bullet.
- Second executive takeaway bullet.
- Third executive takeaway bullet.

Opening narrative paragraph. The builder automatically styles the first narrative paragraph with a refined editorial drop cap.

## Section Heading

Body copy supports **bold**, *italic*, `inline code`, and [markdown links](https://example.com).

**6.7%** growth in senior employment at AI-adopting firms — any paragraph starting with a bold number/percentage automatically becomes an oversized magazine stat callout band. *(Author Name, "Study Title," Publication, Month Year)*

> "Any Markdown blockquote automatically renders as a wide editorial pull quote."

## What to do

1. **Bold lead action.** Ordered lists automatically render as a numbered `01`–`05` editorial playbook.
2. **Second action.** Keep each step concrete and crisp.

---

### Sources
- Author Name, "Title," Publication, Date. https://example.com/source-url
```

#### Frontmatter Field Reference
| Field | Required | Purpose |
| --- | --- | --- |
| `slug` | Yes | URL slug (must match filename `<slug>.md`) |
| `title` | Yes | Display headline (Fragments menu, `<h1>`, `<title>`, `og:title`) |
| `subtitle` | Yes | Magazine dek below `<h1>` and `og:description` |
| `topic` | Yes | Concise 1-line summary in the Fragments menu list |
| `date` | Yes | Human-readable display date (e.g. `December 2026`) |
| `isoDate` | Yes | `YYYY-MM-DD` used to sort newest articles to the top of Fragments |
| `heroImage` | Recommended | Root-relative path `/assets/img/blogs/<slug>.jpg` |
| `heroAlt` | Recommended | Alt text for accessibility |
| `heroCaption` | Optional | Fine-print caption under the hero image |
| `readTime` | Optional | Auto-calculated at 225 wpm if omitted (e.g. `4 min read`) |
| `location` | Optional | Defaults to `Backlands` |
| `format` | Optional | Defaults to `Blog` |
| `author` | Optional | Defaults to `James Rice` |
| `tags` | Optional | Bracketed list `[Tag One, Tag Two]` |

#### Magazine Editorial Markdown Conventions (Auto-Styled by `scripts/build-blogs.mjs`)
1. **Collapsible Hero-Base "Short Version" Drawer:** Start the body with `**Short version**` (or `**TL;DR**`, `**Key takeaways**`, `**In brief**`) followed immediately by `- ` bullets. The builder automatically attaches it as a closed-by-default clickable drawer flush along the base of the hero image (clicking expands smoothly and pushes article prose downward).
2. **Editorial Lead-In:** Automatically applied to the first narrative paragraph.
3. **Oversized Stat Callout Band:** Start a standalone paragraph with a bold metric like `**6.7%**`, `**6%**`, `**$1.2B**`, or `**10x**`, followed by the explanation and an optional trailing `*(Citation text)*`.
4. **Editorial Pull Quote:** Standard Markdown `> "Quoted line."` renders as a rounded framed italic pull quote.
5. **Numbered Action Playbook:** Standard Markdown `1. **Action title.** Explanation.` renders with tabular `01`, `02`, `03` monospace index numerals.
6. **Sources Colophon:** Place `---` then `### Sources` followed by `- ` list items. Bare `https://...` URLs are automatically converted to clean clickable links that wrap safely on mobile.
7. **Hero Image Display:** Hero captions are intentionally omitted so the photo connects flush into the collapsible `Short version` base bar inside a unified `1rem` rounded frame. All articles render in warm Archival Paper mode (`#f6f2ea`).

### Step 4: Build, Verify, Commit & Push to Deploy
Run:
```bash
npm run blogs:build
npm run lint
npm run build
```
Then commit and push to `main`:
```bash
git add content/blogs/ public/assets/img/blogs/ src/data/blogs.json public/assets/data/blogs/ public/blogs/
git commit -m "Publish blog: <Article Title>"
git push origin main
```

Pushing to `main` triggers **`.github/workflows/deploy-pages.yml`**, which runs `npm ci`, `npm run lint && npm run build` (which re-runs `npm run blogs:build`), and deploys `dist/` live to **`https://backlands.com`** in ~45 seconds.

> **Fallback for API-only / no-shell LLM publishers:** If an external automation commits only `content/blogs/<slug>.md` and `public/assets/img/blogs/<slug>.jpg` directly via the GitHub API without running `npm run blogs:build` locally, GitHub Actions will still run `npm run blogs:build` during the deploy build and publish the article live! However, running `npm run blogs:build` locally before committing is preferred so `src/data/blogs.json` and `public/blogs/` stay in sync inside git.

---

## 3. Files You Should NOT Modify When Adding a Blog
- `src/components/ChapterView.tsx` — dynamically renders all items from `src/data/blogs.json`.
- `src/components/BlogReaderModal.tsx` — dynamically fetches `/assets/data/blogs/<slug>.json`.
- `src/styles/blogEditorial.css` — shared magazine design system (Obsidian dark + Warm Paper light modes).
- `src/engine/*` — WebGPU / Three.js 3D stages (completely decoupled from blogs).
- `src/data/cv.ts` — automatically merges `BLOG_FRAGMENTS` ahead of `CORE_FRAGMENTS`.
