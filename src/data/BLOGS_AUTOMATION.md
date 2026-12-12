# Automated Blog Publishing (`backlands.com/blogs`)

To publish a new blog entry into the **Fragments** section on `backlands.com`:

1. Write the static HTML article to `public/blogs/<slug>/index.html`.
2. Append (or prepend) an entry to `src/data/blogs.json`:

```json
[
  {
    "id": "article-slug",
    "title": "Article Title",
    "topic": "Concise one-sentence summary shown in Fragments.",
    "date": "May 2026",
    "location": "Backlands",
    "href": "/blogs/article-slug/",
    "format": "Blog"
  }
]
```

3. Commit and push to `main` — GitHub Actions automatically builds Vite (`dist/`) and publishes both the updated **Fragments** listing and `https://backlands.com/blogs/<slug>/`.
