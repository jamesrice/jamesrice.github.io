# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Vite + React 19 + TypeScript + Three.js r187 (WebGPU + TSL + 3DGS with WebGL2 fallback), deployed to Cloudflare Workers (`backlands.com`). Preserves existing static `/resources/` route and downloadable PDFs under `/assets/pdf/`.

## Users

1. **Executive peers, clients, and board/advisory leads** arriving on `backlands.com` to quickly evaluate who James Rice is, his 30-year arc from 1995 web pioneer to agency founder/chairman, his perspective on brand + AI, and why to work with him.
2. **Speaking/workshop organizers and creative-tech collaborators** exploring his talks, published workshops, generative experiments, and open-source technical curiosity.

## Product Purpose

Transform `backlands.com` into a future-state **living CV** for James Rice — a full-viewport, non-traditional interactive experience built with WebGPU, Three.js r187, TSL, and 3DGS that makes his identity, history, companies, perspective, and maker ethos unmistakable within seconds while preserving his radical, explorative navigation attitude.

## Positioning

Unlike conventional creative-director portfolios or scrolling parallax resumes, `backlands.com` proves James Rice's thesis ("maker-to-leader who still builds") directly in the medium itself: a real-time WebGPU/TSL/3DGS spatial experience that fuses calm, narrative clarity with hands-on technical ambition and zero traditional vertical-scroll boilerplate.

## Operating Context

- Visited primarily on desktop browsers (with full responsive support on mobile/tablet) when someone clicks through from LinkedIn, a keynote deck, a Fiction Tribe / Tribe Global introduction, or `cortisol.backlands.com`.
- Visitors arrive with limited time and need immediate clarity on who James is and what sets him apart, paired with deep interactive exploration for those who stay.
- Must degrade gracefully when WebGPU is unavailable (WebGL2 fallback) while pushing WebGPU + TSL + 3DGS on capable GPUs.

## Capabilities and Constraints

- **Must preserve existing site content & functions:**
  - Identity & narrative bio ("Raised in the mile-high tundra of southern Idaho... Apple /// & Zork... grad school for critical theory... Cello & HoTMetaL → Netscape → Mediaphex (1995) → maker-to-leader building digital creative firms that work for those who work for them"; Portland, Oregon).
  - Companies & roles: Fiction Tribe (Co-Founder & CEO), Lagoon (startup launched 2023), Tribe Global (Chairman, announced Feb 2022), Lumi Labs, Ideba, Mediaphex (1995).
  - Workshops & talks with working links/PDFs: *Unlock Hyper Imagination* (Mexico City, June 2023 — `/assets/pdf/unlock_hyper_imagination.pdf`), *Build a 10X Future Brand* (Dubai, April 2022 — `https://bit.ly/10xfuturebrand`), *Imagination for a Post-Creative World* (Copenhagen, May 2023 — `/assets/pdf/imagine_prompting.pdf`), plus `/resources/` (Applied AI Association June 2025 resources & `/assets/pdf/unlock-mini.pdf`).
  - Explorative / maker artifacts: Handmade Leathercraft Templates (Cricut Design Space + Rodeo Wallet SVG), Comcast Internet Security Case Study (Vimeo), Web3 OpenSea gallery, MidJourney Generative Experiments gallery with prompts, Facer Watch Designs (2016), and `cortisol.backlands.com` (`low-cortisol` playground).
  - Direct contact & social channels: 350 SE Mill St. #8, Portland, OR 97214; +1 503-734-6474; `james@fictiontribe.com`; LinkedIn (`linkedin.com/in/jamesrice`), TikTok (`@jamesricepdx`), GitHub (`github.com/jamesrice`).
- **Navigation & structural constraint:** No traditional vertical scrolling or conventional parallax website. Full-viewport radical navigation with clear narrative flow.
- **Technical commitment:** WebGPU, Three.js r187, TSL (Three.js Shading Language), and 3DGS (3D Gaussian Splatting).
- **Explicitly undecided / pending facts:**
  - Full logged-in LinkedIn career history (exact role titles, tenure dates, education, boards, and recent 2024–2026 updates) — pending user export or live Chrome DevTools inspection. Never fabricate roles, dates, or credentials.
  - Custom 3DGS capture files (`.ply` / `.splat` / `.spz`) — pending confirmation whether James has personal scans to supply or whether we produce bespoke procedural/synthesized Gaussian splat scenes.

## Brand Commitments

- **Name & domain:** James Rice / `BACKLANDS` (`backlands.com`).
- **Voice:** Direct, witty, grounded GenX digital pioneer — unpretentious Idaho-ranch-meets-cyberpunk maker-leader; anti-corporate-bloat, pro-human craft.
- **Craft & interaction references (setting craft bar and interaction cues, not binding a single look):**
  - `cortisol.backlands.com` (`jamesrice/low-cortisol`) — calm, unboxed full-viewport spatial craft, restrained HUD chrome, WebGPU + Three.js r187 + TSL mastery.
  - `dianestember.com` — crisp narrative flow from human introduction to capabilities, flagship proof, and direct connection.
  - `tcosta.com` (especially *Fragments*) — interactive spatial world-building where atmosphere, camera choreography, and detail carry autobiography.

## Evidence on Hand

- Existing site repository at `/Users/jamesrice/dev-projects/backlands` (`index.html`, `assets/img/0.jpg`–`22.jpg`, company marks `ft.jpg`, `lagoon.jpg`, `tg.jpg`, `ideba.jpg`, `lumi.jpg`, `jr.gif`, `logo.png`, `image-header.jpg`, and workshop PDFs under `assets/pdf/`).
- Existing `/resources/` Applied AI Association June 2025 page.
- Reference WebGPU/TSL engine architecture in `jamesrice/low-cortisol`.
- **Absences not to fabricate:** Unconfirmed LinkedIn dates/roles, client revenue metrics, invented awards, or testimonials not provided by James.

## Product Principles

1. **Clarity inside radical navigation:** Full-viewport spatial exploration must immediately communicate who James Rice is, his trajectory, and what sets him apart — never hiding the CV behind mystery meat UI.
2. **The medium is the proof:** Real-time WebGPU, TSL, and 3DGS craft should dramatize James's maker-leader ethos rather than acting as decorative background wallpaper.
3. **Narrative flow without scroll fatigue:** Guide visitors through a clear arc (Identity → History & Ventures → Perspective & Talks → Explorative Lab → Connect) via fluid spatial choreography rather than vertical page scrolling.
4. **Quiet chrome, living world:** Keep interface controls whisper-quiet and subordinate to the spatial experience, honoring the calm composure of `low-cortisol`.
5. **Preserve the whole human:** Keep both the executive/chairman credibility and the idiosyncratic maker soul (Idaho farm, Apple ///, leathercraft, generative art, outdoor exploration) equally legible.
