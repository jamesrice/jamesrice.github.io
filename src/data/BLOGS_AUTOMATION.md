# Automated Blog Publishing (`backlands.com/blogs`)

See the full LLM & automation reference in [`../../BLOG_PUBLISHING_GUIDE.md`](../../BLOG_PUBLISHING_GUIDE.md).

## Quick Recipe
1. Save hero image (landscape ~`1400×940`, 150–320 KB) to `public/assets/img/blogs/<slug>.jpg`.
2. Create `content/blogs/<slug>.md` using `content/blogs/_template.md` as the frontmatter + Markdown template.
3. Run `npm run blogs:build && npm run lint && npm run build` (auto-generates `src/data/blogs.json`, `public/assets/data/blogs/<slug>.json`, `public/blogs/<slug>/index.html`, and `public/blogs/index.html`).
4. Commit and push to `main` — GitHub Actions deploys automatically to `https://backlands.com` (Fragments menu + `https://backlands.com/blogs/<slug>/`).
