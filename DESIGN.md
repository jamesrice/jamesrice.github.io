---
name: Backlands
description: Living CV spatial design system for James Rice — five dramatic procedural TSL atmospheric gradient stages unified inside a WebGPU HDR post-processing pipeline with five GPU-simulated Three.js r187 + TSL + 3DGS living worlds, heavyweight Plus Jakarta Sans typography, numeric-only JetBrains Mono telemetry, and whisper-quiet frosted chrome.
colors:
  bio-neon-chartreuse: "#aaf714"
  obsidian-accent-ink: "#060b04"
  bio-neon-wash: "rgba(170, 247, 20, 0.16)"
  bio-neon-hairline: "rgba(170, 247, 20, 0.22)"
  sandstone-gold: "#d8b56c"
  woodland-obsidian: "#050806"
  deep-basalt: "#0b100d"
  frosted-glass: "rgba(8, 12, 10, 0.68)"
  frosted-glass-quiet: "rgba(8, 12, 10, 0.72)"
  pale-stone-ink: "#f1f5f0"
  weathered-lichen: "#b6c4b8"
  slate-moss: "#9bb0a0"
  stone-hairline: "rgba(238, 242, 236, 0.14)"
  nebula-amber: "#ffbe4f"
  nebula-violet: "#8e70e8"
  nebula-cerulean: "#66c8ff"
  silk-sapphire: "#0a2ea6"
  silk-magenta: "#db1498"
  silk-copper: "#ff4e1a"
  ridge-magenta: "#ff1a7a"
  ridge-violet: "#8e44f5"
  ridge-glacier: "#82dcff"
  caldera-obsidian: "#121c24"
  echo-cyan: "#00e6ff"
  echo-laser-cyan: "#00f0ff"
  echo-crimson: "#ff0a24"
  silver-gelatin-shadow: "#181c1b"
  silver-gelatin-mid: "#cbd4d0"
  silver-gelatin-halide: "#ffffff"
typography:
  display:
    fontFamily: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "clamp(3.15rem, 6.5vw, 5.4rem)"
    fontWeight: 800
    lineHeight: 0.92
    letterSpacing: "-0.04em"
  headline-connect:
    fontFamily: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "clamp(2rem, 4.6vw, 3.9rem)"
    fontWeight: 800
    lineHeight: 0.98
    letterSpacing: "-0.038em"
  headline:
    fontFamily: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "clamp(1.75rem, 4.1vw, 3.35rem)"
    fontWeight: 800
    lineHeight: 1.03
    letterSpacing: "-0.036em"
  title:
    fontFamily: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 800
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  body-lead:
    fontFamily: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "clamp(1.02rem, 1.35vw, 1.2rem)"
    fontWeight: 500
    lineHeight: 1.52
    letterSpacing: "0em"
  body-connect:
    fontFamily: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1.02rem"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "0em"
  body:
    fontFamily: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.98rem"
    fontWeight: 400
    lineHeight: 1.52
    letterSpacing: "0em"
  body-panel:
    fontFamily: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.95rem"
    fontWeight: 400
    lineHeight: 1.58
    letterSpacing: "0em"
  list-tab:
    fontFamily: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.94rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.015em"
  body-drawer:
    fontFamily: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.9rem"
    fontWeight: 400
    lineHeight: 1.62
    letterSpacing: "0em"
  ui-label:
    fontFamily: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  body-caption:
    fontFamily: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.85rem"
    fontWeight: 400
    lineHeight: 1.46
    letterSpacing: "0em"
  body-footnote:
    fontFamily: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.84rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  brand-wordmark:
    fontFamily: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "0.22em"
  ui-micro:
    fontFamily: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.33
    letterSpacing: "0em"
  mono-meta:
    fontFamily: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace"
    fontSize: "0.6875rem"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0.11em"
    fontFeature: "tnum"
rounded:
  none: "0px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "20px"
  xl: "24px"
  2xl: "28px"
  stage-x-mobile: "20px"
  stage-x-tablet: "44px"
  stage-x-desktop: "56px"
  stage-bottom-mobile: "80px"
  stage-bottom: "112px"
components:
  button-primary:
    backgroundColor: "{colors.bio-neon-chartreuse}"
    textColor: "{colors.obsidian-accent-ink}"
    typography: "{typography.ui-label}"
    rounded: "{rounded.pill}"
    padding: "10px 20px"
  button-secondary:
    backgroundColor: "rgba(255, 255, 255, 0.06)"
    textColor: "{colors.pale-stone-ink}"
    typography: "{typography.ui-label}"
    rounded: "{rounded.pill}"
    padding: "12px 16px"
  button-secondary-hover:
    backgroundColor: "rgba(255, 255, 255, 0.12)"
    textColor: "{colors.pale-stone-ink}"
  nav-horizon-dock:
    backgroundColor: "{colors.frosted-glass}"
    rounded: "{rounded.pill}"
    padding: "6px"
  nav-horizon-item:
    backgroundColor: "transparent"
    textColor: "{colors.weathered-lichen}"
    rounded: "{rounded.pill}"
    padding: "8px 16px"
  nav-horizon-item-active:
    backgroundColor: "{colors.bio-neon-chartreuse}"
    textColor: "{colors.obsidian-accent-ink}"
    rounded: "{rounded.pill}"
    padding: "8px 16px"
  glass-panel-quiet:
    backgroundColor: "{colors.frosted-glass-quiet}"
    textColor: "{colors.pale-stone-ink}"
    rounded: "{rounded.lg}"
    padding: "20px"
  master-detail-tab:
    backgroundColor: "transparent"
    textColor: "{colors.weathered-lichen}"
    typography: "{typography.list-tab}"
    rounded: "{rounded.md}"
    padding: "10px 14px"
  master-detail-tab-selected:
    backgroundColor: "{colors.bio-neon-wash}"
    textColor: "{colors.bio-neon-chartreuse}"
    typography: "{typography.list-tab}"
    rounded: "{rounded.md}"
    padding: "10px 14px"
  segmented-switch:
    backgroundColor: "rgba(255, 255, 255, 0.05)"
    rounded: "{rounded.pill}"
    padding: "4px"
  editorial-row:
    backgroundColor: "transparent"
    textColor: "{colors.pale-stone-ink}"
    rounded: "{rounded.none}"
    padding: "14px 6px"
  status-toast:
    backgroundColor: "{colors.frosted-glass}"
    textColor: "{colors.pale-stone-ink}"
    rounded: "{rounded.pill}"
    padding: "8px 16px"
---

# Design System: Backlands

## Overview

**Creative North Star: "The Volumetric Field Monograph"**

Backlands is a zero-scroll, full-viewport living CV where five bespoke dramatic procedural TSL studio gradient stages, five GPU-simulated WebGPU + Three.js r187 + TSL + 3DGS living worlds, and unboxed heavyweight editorial typography share one optical lens. Each chapter steps smoothly into its own theatrical light well—Luminous Nebula Bloom, Stippled Silk-Wave, Fibrous Glacial Ridge, Chromatic Echo Matrix, and Silver-Gelatin Cloud—rendering both the 4-stop breathing atmospheric gradient backdrop and real-time volumetric artwork through one unified HDR bloom, radial chromatic aberration, ACES Filmic, vignette, and shadow-weighted film grain pipeline.

The interface rejects conventional vertical-scroll parallax portfolios, sterile single-palette monoliths, multi-card dashboard clutter, and uppercase eyebrow or kicker preambles. Controls stay whisper-quiet, frosted, and subordinate to the photography and living WebGPU artwork so executive peers read James Rice's trajectory in seconds while remaining free to drag-orbit, click-pulse, inspect fullscreen, toggle ambient harmonic sound, or drop standard 32-byte `.splat` 3DGS captures directly onto the stage.

**Key Characteristics:**
- Zero-scroll full-viewport spatial choreography (`100vw × 100vh`, `overflow: hidden`) stepping across five distinct chapter spaces (`Identity`, `Ventures`, `Talks & AI`, `Maker Lab`, `Connect`) via wheel, keyboard, click, drag-orbit, or URL deep-links (`?space=`, `?chapter=`).
- Camera-locked dramatic photographic backdrops (`/assets/img/0.jpg`, `6.jpg`, `2.jpg`, `9.jpg`, `11.jpg`) rendered inside the WebGPU HDR pipeline (`createPhotoBackdrop`, smoothstep cross-fades, per-space `focusY` cover framing) with a DOM fallback stage only when both WebGPU and WebGL2 are unavailable.
- Five signature GPU-simulated living worlds (`26k` Nebula Bloom optical spores + `36` ruffled silk petals, `52k` Stippled Silk-Wave bokeh particles, `36k` combed Fibrous Glacial Ridge blades around a `#121c24` mirror obsidian pool, `34k` Chromatic Echo Matrix scan-lines + crimson echoes, and `44k` monochrome Silver-Gelatin Cloud halide grain) unified by `tslCore.ts` HDR post-processing.
- Heavyweight `Plus Jakarta Sans Variable` (`800` ExtraBold) display authority with zero eyebrow/kicker labels, paired with `JetBrains Mono Variable` (`tnum`) restricted strictly to numeric values, engine telemetry, dates, inline code tokens, and phone numbers.
- Responsive desktop (`1440×900`) and mobile (`390×844`) master-detail layouts where all Ventures and Maker Lab entries stay simultaneously visible without scroll clipping, anchored by unboxed lower-left typography and deep frosted-glass capsules (`blur(16px)`–`blur(18px)`).

## Colors

A nocturnal Pacific Northwest obsidian UI foundation (`#050806` to `#f1f5f0`) with a single fierce Bio-Neon Chartreuse UI beacon (`#aaf714`) and warm Sandstone-Gold metadata (`#d8b56c`), framing five rich, chapter-specific HDR shader and lighting palettes across the WebGPU stage.

### Primary
- **Bio-Neon Chartreuse** (`#aaf714`, `--accent`): Primary CTA fills (`Explore Story`, `mailto:` button), active horizon dock pill, active segmented switch, active master-detail title, inline `.splat` code highlight, keyboard focus rings (`2px solid`), top-left `BACKLANDS` beacon dot, active telemetry token (`webgpu`), and whispered darkroom spores inside World 05.
- **Obsidian Accent Ink** (`#060b04`, `--accent-ink`): Maximum-contrast near-black ink reserved exclusively for text and vector icons placed on Bio-Neon Chartreuse fills.
- **Bio-Neon Wash** (`rgba(170, 247, 20, 0.16)`, `--accent-soft`): Tinted active surface for selected Ventures tabs, Maker Lab artifact tabs, and Generative Archive thumbnails.
- **Bio-Neon Hairline** (`rgba(170, 247, 20, 0.22)`, `--glass-border`): Luminous `1px` perimeter framing primary `.bk-glass` chrome and selected master-detail or generative selector buttons.

### Secondary
- **Sandstone-Gold** (`#d8b56c`, `--gold`): Warm mineral metadata accent for venture periods inside the detail panel, keynote locations, Lab artifact years, and the direct telephone link (`+1 503-734-6474`).

### Neutral
- **Woodland-Obsidian** (`#050806`, `--bg`): Root canvas floor, scene clear color, browser `theme-color`, fallback photographic stage base, `.splat` drag-and-drop veil (`rgba(5, 8, 6, 0.84)`), and directional cinema readability veil.
- **Deep Basalt** (`#0b100d`, `--surface`): Solid dark neutral step for recessed surfaces and structural shadow anchors.
- **Frosted Glass** (`rgba(8, 12, 10, 0.68)`, `--glass`): Primary translucent floating chrome fill for the horizon navigation dock, transient status toast, and `.splat` drag-and-drop overlay card.
- **Frosted Glass Quiet** (`rgba(8, 12, 10, 0.72)`): Denser translucent disclosure fill for `.bk-glass-quiet` panels (Origin Story drawer, Venture detail panel, Lab detail panel, Generative Archive preview frame) holding legibility over bright HDR highlights.
- **Pale Stone Ink** (`#f1f5f0`, `--ink`): Primary display headlines, active panel headings, primary prose (`>=10:1` contrast over `.bk-readability-veil`), and bright control icons.
- **Weathered Lichen** (`#b6c4b8`, `--muted`): Chapter summaries, resting navigation dock items, inactive master-detail tabs, talk topic descriptions, and quiet secondary copy.
- **Slate Moss** (`#9bb0a0`, `--dim`): High-legibility muted sage for timeline years, tab periods, talk dates/formats, and resting external-link arrows.
- **Stone Hairline** (`rgba(238, 242, 236, 0.14)`, `--hairline`): Crisp `1px` dividers across Talks & AI rows, Connect footer rule, `.bk-glass-quiet` outlines, secondary button borders, and link underlines.

### 5-World Shader & Lighting Palette
- **World 01 — Nebula Bloom (`Identity`):** Molten Amber-Gold (`#ffbe4f`, `#ff7b29`, `#ff9d3b` bounce), Smoked Amethyst Violet (`#8e70e8`), and Icy Cerulean (`#66c8ff`, `#5ec8ff` rim) under warm key light (`#fff2dc`) over `0.jpg`.
- **World 02 — Stippled Silk-Wave (`Ventures`):** Midnight Sapphire (`#0a2ea6`) and Ice Cyan (`#2894ff`) sweeping through Electric Magenta (`#db1498`, `#e030a8` rim) into Molten Copper (`#ff4e1a`, `#ff7a3c` bounce) and Warm Gold glints (`#ffbc5c`) under cool key light (`#d8e6ff`) over `6.jpg`.
- **World 03 — Fibrous Glacial Ridge (`Talks & AI`):** Hot Magenta (`#ff1a7a`, `#ff2288` rim), Alpine Violet (`#8e44f5`), and Lavender (`#b8bcff`) cascading into Glacier Cyan (`#82dcff`, `#78dcff` bounce) and Ice White (`#f2fbff`) around a reflective Obsidian Caldera Pool (`#121c24`) over a dark alpine bed (`#14101c`) and `2.jpg`.
- **World 04 — Chromatic Echo Matrix (`Maker Lab`):** Electric Cyan scan-line points (`#00e6ff`, `#d8fbff` highlight) and topographic laser ribs (`#00f0ff`) trailed by Fiery Crimson (`#ff0a24`, `#a80016` deep ghost, `#ff182e` rim) echo layers over `9.jpg`.
- **World 05 — Silver-Gelatin Cloud (`Connect`):** Monochrome darkroom chiaroscuro spanning Darkroom Shadow (`#181c1b`), Silver Grain (`#cbd4d0`), and Halide White (`#ffffff`) punctuated by rare (`2.8%`) Bio-Neon Chartreuse (`#aaf714`) spores under soft key (`#f0f4f2`) and mist rim (`#96b8b0`) over `11.jpg`.

### Named Rules
- **The One-Beacon Accent Rule.** Reserve Bio-Neon Chartreuse (`#aaf714`) in UI chrome strictly for the single active navigation pill, primary CTA, active selection label, keyboard focus ring, and flat `8px` brand beacon so UI controls never fight the five chromatic WebGPU worlds behind them. Audit test: on any resting chapter viewport, solid `#aaf714` UI fill covers less than 3% of the screen area.
- **The Chromatic Stage Separation Rule.** Allow each WebGPU world to carry its own full-spectrum HDR shader and lighting palette (amber/cerulean, sapphire/magenta/copper, magenta/glacier + `#121c24` caldera, `#00e6ff`/`#ff0a24` chromatic echo, and monochrome silver-gelatin) while locking every UI chrome surface and typographic token strictly to the neutral obsidian + `#aaf714` + `#d8b56c` palette.

## Typography

**Display & Body Font:** `'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif` — locally bundled via `@fontsource-variable/plus-jakarta-sans` and set at commanding `800` ExtraBold display weights with tight negative tracking, stepping down cleanly across `600` SemiBold interactive tabs and `400`–`500` editorial copy tuned for dark photographic contrast.

**Monospace Font:** `'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace` — locally bundled via `@fontsource-variable/jetbrains-mono` and applied via `.font-mono-nums` (`font-variant-numeric: tabular-nums`) strictly for numeric values, engine/splat telemetry (`webgpu`, `26k 3DGS`), `01 / 05` chapter index, numeric dates/years, inline code (`.splat`), and phone numbers—never for plain prose words (`Active`, `Ongoing`, `Portland`, cities, or world names).

### Hierarchy
- **Display** (`800`, `clamp(3.15rem, 6.5vw, 5.4rem)`, line-height `0.92`, tracking `-0.04em`, `text-wrap: balance`): Hero identity signature (`James Rice`) on Chapter 01 only, lifted over `0.jpg` with `drop-shadow(0 6px 28px rgba(0, 0, 0, 0.65))`.
- **Headline — Connect** (`800`, `clamp(2rem, 4.6vw, 3.9rem)`, line-height `0.98`, tracking `-0.038em`, `text-wrap: balance`): Closing invitation headline on Chapter 05 (`Let’s build something worth remembering.`).
- **Headline** (`800`, `clamp(1.75rem, 4.1vw, 3.35rem)`, line-height `1.03`, tracking `-0.036em`, `text-wrap: balance`): Primary statement headings for Ventures, Talks & AI, and Maker Lab.
- **Title** (`800`, `1.25rem` desktop / `1.125rem` mobile, line-height `1.25`, tracking `-0.02em`): Active Ventures and Maker Lab detail panel `h3` headings.
- **Body — Lead** (`500`, `clamp(1.02rem, 1.35vw, 1.2rem)`, line-height `1.52`, `max-w-[44ch]`): Identity positioning statement at `92%` Pale Stone Ink with `drop-shadow(0 2px 14px rgba(0, 0, 0, 0.75))`.
- **Body — Connect** (`400`, `1.02rem` `>=640px` / `0.96rem` mobile, line-height `1.55`, `max-w-[46ch]`): Chapter 05 closing advisory invitation copy.
- **Body** (`400`, `0.98rem` `>=640px` / `0.92rem–0.94rem` mobile, line-height `1.48–1.52`, `max-w-[50ch]`–`54ch`): Chapter subhead summaries across Ventures, Talks & AI, and Maker Lab (`0.96rem` desktop on Lab).
- **Body — Panel** (`400`, `0.95rem` `>=640px` Ventures / `0.94rem` `>=640px` Lab / `0.9rem` mobile, line-height `1.58`): Narrative summaries inside `.bk-glass-quiet` detail panels at `88%` Pale Stone Ink.
- **List Tab** (`600` resting / `700` active, `0.94rem` `>=768px` / `0.86rem` mobile Ventures; `0.9rem` `>=768px` / `0.84rem` mobile Lab; `1.02rem` `>=640px` / `0.95rem` mobile Talks `700`, tracking `-0.015em`): Interactive selector tabs and talk row titles.
- **Body — Drawer** (`400`, `0.9rem`, line-height `1.62`): Origin Story expanded autobiography inside the scrollable `.bk-glass-quiet` drawer.
- **UI Label** (`700` primary CTAs / `600` links, roles, and secondary buttons, `0.875rem` / `14px`, line-height `1.25`, tracking `-0.01em`): Primary capsule CTAs, secondary buttons, inline links, venture roles, and Connect address/links.
- **Body — Caption** (`400`, `0.85rem`, line-height `1.46`, `max-w-[40ch]`): Talks & AI desktop topic summaries (`hidden` below `640px` to preserve single-screen zero-scroll fit).
- **Body — Footnote** (`400`, `0.84rem`, line-height `1.5`): Origin Story `Cares:` closing line beneath a `1px` top hairline.
- **Brand Wordmark** (`800`, `0.8125rem` / `13px`, uppercase, tracking `0.22em`): Top-left `BACKLANDS` mark; matched in size by desktop horizon dock labels (`13px` `>=640px`, `11px` mobile).
- **UI Micro** (`600`, `0.75rem` / `12px`, line-height `1.33`): Segmented switch buttons, `Load .splat` / `Reset` controls, desktop `Inspect` label, Generative Archive thumbnails/prompts, detail panel non-numeric periods, and transient status toasts.
- **Mono Meta** (`500`–`600`, `0.6875rem` / `11px` for telemetry, tab years, and talk dates; `0.75rem` / `12px` for `01 / 05` index and detail panel numeric dates; `0.875rem` for phone number and `.splat` code; tabular numerals): Technical telemetry and numeric metadata only.

### Named Rules
- **The Zero-Eyebrow Authority Rule.** Never place uppercase micro-kicker or eyebrow labels above `h1` or `h2` chapter headings. Headlines enter directly at `800` ExtraBold weight with immediate semantic clarity; spatial orientation belongs solely to the top-right `01 / 05` index, top-bar telemetry, and bottom horizon dock.
- **The Numeric-Only Monospace Rule.** Restrict `JetBrains Mono Variable` (`.font-mono-nums`) strictly to numeric tokens (`1995`, `2022`, `2023`, `2025`, `2026`, `01 / 05`), engine telemetry (`webgpu`, `26k 3DGS`), inline code (`.splat`), and telephone numbers—rendered via `renderMixedDate()` so prose words (`Announced Feb`, `Launched`, `June`, `PDF Deck`, `Slides`, `Resource Hub`, `Active`, `Ongoing`, `Portland`, locations, and world titles) stay in `Plus Jakarta Sans Variable`.
- **The Unboxed Monograph Rule.** Keep primary headlines, lead copy, and action clusters directly on the atmospheric stage over `.bk-readability-veil` rather than enclosing the primary narrative inside a boxed card.

## Layout

Backlands locks `html, body, #root` to `100% × 100%` with `overflow: hidden` and `overscroll-behavior: none`. Visitors move spatially across five full-viewport spaces (`Identity`, `Ventures`, `Talks & AI`, `Maker Lab`, `Connect`) via mouse wheel/trackpad stepping (`26px` threshold, `520ms` debounce), keyboard (`Arrow` keys, `1–5`, `I` for Inspect Mode, `Esc` to exit), drag-to-orbit on the canvas (`dx * 0.0065`, pitch clamped `±0.68`), click/tap (`<6px` pointer travel triggers a radial `uPulse` wave), URL deep-links (`?space=`, `?chapter=1..5`, `?splat=<url>`), or the centered bottom horizon dock.

- **Spatial Z-Index Stack:**
  - `z-0`: `.bk-photo-stage` — fallback `<img class="bk-photo-slide">` backdrop rendered **only** when `telemetry.backend === 'fallback'` (no WebGPU or WebGL2); on live WebGPU/WebGL2, photography renders inside the 3D scene (`renderOrder = -1000`, `depthZ = 42`) before post-processing.
  - `z-[2]`: Full-viewport WebGPU/WebGL2 `<canvas>` (`cursor-grab active:cursor-grabbing`) containing the camera-locked photographic backdrop + active Living World + unified HDR post-processing pipeline.
  - `z-[3]`: `.bk-readability-veil` — dual-axis directional obsidian gradient (`98deg` left-to-right `0.88 -> 0.72 -> 0.22 -> 0.14` + `180deg` vertical vignette `0.45 -> 0.04 -> 0.06 -> 0.78`; dissolves to `opacity: 0` in Inspect Mode).
  - `z-20`: `<main>` lower-left editorial narrative stage (`items-end`, `max-w-[700px]`, padding `20px` mobile / `44px` `>=640px` / `56px` `>=1024px`, top `64px` mobile / `96px` `>=640px`, bottom `80px` mobile / `112px` `>=640px`).
  - `z-30`: Unboxed `<header>` (`px-6 sm:px-11 pt-6 sm:pt-7`) and centered `<footer>` horizon dock (`bottom-5 sm:bottom-7`).
  - `z-40`: Transient status toast (`top-20`, centered).
  - `z-50`: Full-viewport `.splat` drag-and-drop overlay (`rgba(5, 8, 6, 0.84)` + `blur(12px)`).
- **Zero-Scroll Master-Detail Choreography (Desktop `1440×900` & Mobile `390×844`):**
  - **Ventures (`max-w-[660px]`):** Desktop (`>=768px`) splits `276px 1fr` (`gap-5`) with all 5 ventures simultaneously visible beside a `min-h-[214px]` `.bk-glass-quiet` panel; mobile (`<768px`) wraps all 5 pills cleanly across two visible rows (`flex-wrap`) with zero mid-word clipping above a `min-h-[164px]` panel.
  - **Maker Lab (`max-w-[660px]`):** `Projects & Craft` splits `264px 1fr` on `>=768px` (all 5 artifacts simultaneously visible beside a `min-h-[218px]` panel) and wraps all 5 compact pills into two visible rows on mobile (`flex-wrap`, `min-h-[144px]` panel), with `Load .splat` grouped inline beside the segmented mode toggle. `Generative Archive` splits `210px 1fr` on `>=640px` with a `196px` preview (`145px` mobile).
  - **Internal Scroll Containment:** Only the optional Origin Story drawer (`max-h-[24vh]`) uses `.bk-scroll-pane` (`5px` thin scrollbar, `rgba(241, 245, 240, 0.24)` thumb) so wheel events inside an open drawer scroll prose without stepping chapters.
- **Observed Breakpoints:**
  - `sm` (`640px`): Expands stage padding (`44px` X, `96px` top, `112px` bottom), reveals full dock labels and prev/next chevrons, condenses top-bar buttons from `40px` mobile touch targets to desktop pills (`32px` audio / labeled `Inspect`), reveals Talk topic descriptions and horizontal Talk row layout, switches Generative Archive to `210px 1fr`, and splits Connect footer into 2 columns.
  - `md` (`768px`): Reveals top-bar engine/world telemetry (`WEBGPU · 26K 3DGS · Luminous Nebula Bloom`) and switches Ventures (`276px 1fr`) and Maker Lab (`264px 1fr`) from mobile horizontal strips to vertical master-detail columns.
  - `stage-mobile` (`900px`): Switches `.bk-readability-veil` to a two-band `180deg` obsidian veil (`0.74` top-bar scrim at `0%` → `0.22` window at `13%–24%` → `0.92` at `38%` → `0.98` at `100%`), scales `stageGroup` to `0.56`, shifts the 3D camera to `(0, -2.35, 10.6)` looking at `(0, -2.15, 0)` so the living world floats cleanly in the upper stage band above mobile copy, and reduces GPU element counts for smooth mobile frame pacing (`12k–22k` vs `26k–52k` desktop).
  - `lg` (`1024px`): Expands stage horizontal margin to `56px`.

## Elevation & Depth

Depth emerges from real-time optical depth-of-field bokeh, unified HDR post-processing, camera-locked photographic layering, directional obsidian cinema veils, and frosted glass panels—never from opaque stacked cards or hard offset drop shadows.

**Shadow Vocabulary:**
- **Floating Chrome Elevation** (`0 14px 40px rgba(0, 0, 0, 0.52)` paired with `backdrop-filter: blur(18px)`): Applied to `.bk-glass` for the horizon navigation dock, transient status toast, and `.splat` dropzone modal card.
- **Quiet Panel Elevation** (`0 12px 32px rgba(0, 0, 0, 0.44)` paired with `backdrop-filter: blur(16px)`): Applied to `.bk-glass-quiet` for secondary disclosures (Origin Story drawer, Venture detail panel, Lab detail panel, Generative Archive card).
- **Hero Text Optical Lift** (`drop-shadow(0 6px 28px rgba(0, 0, 0, 0.65))` on Identity `h1`; `drop-shadow(0 2px 14px rgba(0, 0, 0, 0.75))` on Identity lead paragraph): Soft optical separation for unboxed hero copy directly over photography.

**Unified WebGPU HDR Post-Processing & Five Living Worlds (`tslCore.ts`, `BacklandsStage.ts`, `LivingWorlds.ts`):**
- **Single Optical Pipeline (`tslCore.ts`):** `HDR scenePass` → `convertToTexture` → selective `bloom` (`radius: 0.68`, `threshold: 0.78`, per-space strength `0.24–0.42`) → radial optical Chromatic Aberration (`uAberration`: `0.006–0.015`, quadratic `centered * dot(centered, centered)`) → `renderOutput` (`THREE.ACESFilmicToneMapping`, `THREE.SRGBColorSpace`) → soft optical vignette (`uVignette: 0.32`, `smoothstep(0.36, 1.12)`) → shadow-weighted film grain (`uGrain: 0.02–0.034`, attenuated `1.0 -> 0.25` by luminance to eliminate 8-bit dark banding).
- **Procedural TSL Dramatic Gradient Stage (`BacklandsStage.ts`):** Camera-locked `PlaneGeometry(1, 1)` anchored at `z = -42`, `renderOrder = -1000`, `depthTest: false`, `depthWrite: false`, `toneMapped: false`, computing a 4-stop theatrical gallery light well (`uDeep`, `uMid`, `uAura`, `uRim`) with gentle breathing drift, pointer parallax, and smooth per-chapter color interpolation (`1 - exp(-dt * 3.0)`), lifting `uBoost` to `1.24×` in Inspect Mode.
- **Studio PMREM & 4-Light Rig (`BacklandsStage.ts`):** Dark PMREM studio (`#040706` void with `#e6f4ff` overhead `2.4×`, `#ff288a` magenta rim `1.9×`, `#80dcff` glacier side `2.0×`, `environmentIntensity: 0.95`) paired with a `2.8` Directional key, `18` Spot rim, `7.2` Point bounce (all smoothly lerping per space at `1 - exp(-dt * 3.4)`), and `0.95` `#a6c0d0` fill.
- **Five GPU-Simulated Living Worlds (`LivingWorlds.ts`):**
  - `01 Identity` — **Luminous Nebula Bloom** over `0.jpg` (`focusY: 0.35`, `bloom: 0.38`, `aberration: 0.009`, `grain: 0.02`): Incandescent amber core + `36` (`22` mobile) ruffled Fresnel gossamer silk petals + `26,000` (`12,000` mobile) drifting optical spores (`AdditiveBlending`, `curlFlow`, pointer dipole wake).
  - `02 Ventures` — **Stippled Silk-Wave** over `6.jpg` (`focusY: 0.28`, `bloom: 0.36`, `aberration: 0.011`, `grain: 0.022`): `52,000` (`22,000` mobile) razor-fine 3DGS optical bokeh particles (`AdditiveBlending`, `bokehGain: 2.7`, `sharpness: 6.0`) woven into 3 soaring sapphire-magenta-copper ocean ribbons.
  - `03 Talks & AI` — **Fibrous Glacial Ridge** over `2.jpg` (`focusY: 0.22`, `bloom: 0.32`, `aberration: 0.008`, `grain: 0.02`): `36,000` (`16,000` mobile) GPU-instanced combed 3D micro-fiber blades (`MeshStandardNodeMaterial`, `roughness: 0.38`, `metalness: 0.08`) bending away from pointer velocity around a suspended mirror obsidian caldera pool (`#121c24`, `metalness: 0.96`, `roughness: 0.06`, `clearcoat: 1.0`).
  - `04 Maker Lab` — **Chromatic Echo Matrix** over `9.jpg` (`focusY: 0.25`, `bloom: 0.42`, `aberration: 0.015`, `grain: 0.024`): `26 × 72` `#00f0ff` laser-contour wireframe ribs + `34,000` (`16,000` mobile) `#00e6ff` scan-line 3DGS points (`AdditiveBlending`) trailed by 4 receding `#ff0a24` crimson echo ghosts and horizontal laser streaks.
  - `05 Connect` — **Silver-Gelatin Cloud** over `11.jpg` (`focusY: 0.42`, `bloom: 0.24`, `aberration: 0.006`, `grain: 0.034`): `44,000` (`20,000` mobile) monochrome silver-halide grain stipples (`THREE.NormalBlending`) with `2.8%` whispered `#aaf714` bio-neon spores.
  - **Custom `.splat` Override:** Drag-and-drop or file picker parses standard 32-byte 3DGS `.splat` captures up to `48,000` desktop (`20,000` mobile) splats rendered with `THREE.NormalBlending` and analytical CoC bokeh (`bokehGain: 1.4`).

### Named Rules
- **The Unified Optical Lens Rule.** Render chapter photography inside the WebGPU scene before all 3D worlds (`createPhotoBackdrop`, `photoBright <= 0.46` resting) so backdrop and living 3DGS sculpture share identical selective bloom (`threshold: 0.78`), radial chromatic aberration, ACES Filmic tone mapping, vignette, and shadow-weighted grain—reserving the DOM `.bk-photo-stage` strictly for WebGPU/WebGL2 fallback.
- **The Energy-Conserving Optical Bokeh Rule.** Whenever a living world uses `THREE.AdditiveBlending` (Worlds 01, 02, 04), pair restrained per-splat opacity with analytical Circle-of-Confusion energy conservation (`mix(1.0, 0.32, coc)`) so dense bokeh folds stay jewel-saturated without blowing out into white glare; reserve `THREE.NormalBlending` for monochrome silver-gelatin chiaroscuro (World 05) and dropped `.splat` captures.

## Shapes

Form language contrasts crisp `0px` editorial rules (Talks & AI list, Connect divider) against pill-rounded interactive controls (`9999px`), tactile `12px` master-detail selector tabs, and softly rounded `16px` translucent disclosure panels.

- **Full Pill (`9999px`):** Primary CTAs, secondary hairline buttons, horizon navigation dock, dock chapter items, segmented switcher, Inspect/audio toggles, and transient status toasts.
- **Modal Overlay Card (`24px` / `rounded-3xl`):** Full-viewport `.splat` drag-and-drop confirmation surface.
- **Architectural Panel (`16px` / `rounded-2xl`):** `.bk-glass-quiet` disclosure containers (Origin Story drawer, Venture detail panel, Maker Lab detail panel, Generative Archive frame card).
- **Master-Detail & Media Selectors (`12px` / `rounded-xl` and `8px` / `rounded-lg`):** Ventures tabs, Maker Lab artifact tabs, and Generative Archive selector buttons (`12px`) containing `32px × 32px` artwork crops (`8px`).
- **Editorial Rules (`0px`):** Talks & AI rows and Connect footer grid use flush `1px solid var(--hairline)` borders with zero outer card shell.

## Components

### Primary Pill CTA (`button-primary`)
High-clarity capsule CTA carrying the single primary action per chapter (`Explore Story →`, `james@fictiontribe.com`).
- **Shape & Padding:** Full pill (`9999px`), `10px 20px` (`12px 20px` on `>=640px` Connect), `8px–10px` icon gap.
- **Colors & Type:** Bio-Neon Chartreuse fill (`#aaf714`), Obsidian Accent Ink text (`#060b04`), `14px` Bold (`700`), tracking `-0.01em`, zero border.
- **States:** Hover increases brightness (`filter: brightness(1.05)`); active scales down (`transform: scale(0.98)`); focus-visible displays `2px solid #aaf714` outline with `3px` offset.

### Secondary Hairline Button (`button-secondary`)
Whisper-quiet translucent capsule for utility actions (`Copy Email`, `Load .splat`, `Reset`).
- **Shape & Padding:** Full pill (`9999px`), `10px 16px` mobile / `12px 16px` desktop (`6px 12px` compact utility), `1px solid rgba(238, 242, 236, 0.14)` border.
- **Colors & Type:** `rgba(255, 255, 255, 0.06)` fill (`0.08` compact), Pale Stone Ink (`#f1f5f0`), `14px` SemiBold (`600`) standard or `12px` SemiBold compact.
- **States:** Hover lifts fill to `rgba(255, 255, 255, 0.12)` (`0.14` compact); focus-visible shows `2px solid #aaf714` outline with `3px` offset.

### Frosted Glass Horizon Dock (`nav-horizon-dock`) — Signature Component
Floating centered capsule anchoring five-space spatial navigation without clipping on `390×844` mobile or obstructing the 3D stage.
- **Shape & Padding:** Full pill (`9999px`), `.bk-glass` surface (`rgba(8, 12, 10, 0.68)`, `blur(18px)`, `1px solid rgba(170, 247, 20, 0.22)`), `6px` padding desktop (`4px` mobile), `4px` gap desktop (`2px` mobile).
- **Anatomy:** Desktop-only (`>=640px`) `32px × 32px` circular prev/next chevron buttons flanking five chapter pills (`8px 16px` desktop, `8px 10px` mobile; mobile condenses `Talks & AI` to `Talks` and `Maker Lab` to `Lab`).
- **States:** Resting items stay transparent in Weathered Lichen (`#b6c4b8`, `500`); hover shifts to `#f1f5f0` over `rgba(255, 255, 255, 0.06)`; active (`aria-current="page"`) fills with Bio-Neon Chartreuse (`#aaf714`) and `#060b04` Bold (`700`) text.

### Unboxed Top Bar (`top-bar`)
Frameless header pinned to viewport top with zero background strip so photography and the WebGPU canvas reach every edge.
- **Anatomy:** Left button pairs the flat `8px` `#aaf714` beacon dot (scaling to `1.25×` on hover) with `BACKLANDS` (`13px` ExtraBold uppercase, `0.22em` tracking). Right utility group pairs `WEBGPU · 26K 3DGS · {World Name}` telemetry (`>=768px`, monospace on backend + splat count only), the `Inspect` pill toggle (`Eye`/`EyeOff`, `40px` mobile touch target / labeled `6px 10px` desktop pill), a circular audio toggle (`Volume2`/`VolumeX`, `40px` mobile / `32px` desktop), and the `01 / 05` tabular index.
- **States:** Inactive toggles sit transparent with `80%` Pale Stone Ink icons/text hovering to `#f1f5f0`; pressed states (`aria-pressed="true"`) flip to `#aaf714` fill and `#060b04` ink.

### Quiet Glass Disclosure Panel (`glass-panel-quiet`)
Dense translucent frosted enclosure used for active master-detail panels (Ventures, Maker Lab), Origin Story drawer, and Generative Archive preview cards.
- **Shape & Padding:** Soft architectural rectangle (`16px` radius), `16px` mobile / `20px` desktop padding, `1px solid rgba(238, 242, 236, 0.14)` border.
- **Surface:** `rgba(8, 12, 10, 0.72)` with `backdrop-filter: blur(16px)` and ambient shadow `0 12px 32px rgba(0, 0, 0, 0.44)`.

### Master-Detail Selector Tab (`master-detail-tab`)
Responsive selector control shared by Ventures (`5` items) and Maker Lab Projects & Craft (`5` items) so all entries stay simultaneously visible without scroll clipping.
- **Shape & Padding:** Rounded `12px` (`rounded-xl`), `8px 14px` mobile / `10px 14px` desktop, displaying the entry title (`0.86rem`/`0.94rem` Ventures; `0.84rem`/`0.9rem` Lab) and desktop-only right-aligned period/year (`11px`, `#9bb0a0`).
- **States:** Resting mobile pills use `rgba(255, 255, 255, 0.03)` with `rgba(255, 255, 255, 0.06)` border (transparent on desktop); hover applies `rgba(255, 255, 255, 0.05)` and `#f1f5f0` text; selected (`aria-selected="true"`) illuminates in Bio-Neon Wash (`rgba(170, 247, 20, 0.16)`), `1px solid rgba(170, 247, 20, 0.22)` border, and `#aaf714` Bold title.

### Segmented Pill Switch (`segmented-switch`)
Two-option mode toggle inside Maker Lab (`Projects & Craft` vs `Generative Archive`).
- **Shape & Padding:** Outer pill track (`9999px`) with `4px` padding, `rgba(255, 255, 255, 0.05)` fill, `1px solid rgba(238, 242, 236, 0.14)` border; inner buttons `6px 12px` mobile / `6px 14px` desktop, `12px` SemiBold (`600`).
- **States:** Active option (`aria-pressed="true"`) fills with `#aaf714` and `#060b04` ink; inactive stays transparent `#b6c4b8` hovering to `#f1f5f0`.

### Hairline Editorial Row (`editorial-row`)
Flush `0px`-radius ruled link pattern used for Talks & AI decks and field resources.
- **Shape & Padding:** `0px` radius, flush bottom border (`1px solid rgba(238, 242, 236, 0.14)`), `10px 6px` mobile / `14px 6px` desktop, stacking vertically on mobile and aligning horizontally with right-aligned location (`#d8b56c`) and tabular date/format (`#9bb0a0`) on `>=640px`.
- **States:** Hover applies `rgba(255, 255, 255, 0.04)` wash, shifts title and arrow to `#aaf714`, and nudges the `ArrowUpRight` icon `2px` diagonally (`translate(2px, -2px)`).

### Transient Status Toast (`status-toast`)
Minimal centered pill notification (`top: 80px`) confirming ambient sound toggles, `.splat` binary loads, or procedural resets for `3.2s`.
- **Shape & Padding:** Full pill (`9999px`), `.bk-glass` surface, `8px 16px` padding, `12px` Medium `#f1f5f0`, `pointer-events: none`, `role="status"`.

## Do's and Don'ts

### Do:
- **Do** keep the root document locked to `100vw × 100vh` (`overflow: hidden`) and confine any internal overflow strictly to `.bk-scroll-pane` (`max-h-[24vh]` Origin Story drawer) with thin `5px` scrollbars.
- **Do** set primary chapter headings directly in `Plus Jakarta Sans Variable` `800` ExtraBold (`-0.036em` to `-0.04em` tracking) over `.bk-readability-veil` with zero box container around the headline.
- **Do** restrict `JetBrains Mono Variable` (`.font-mono-nums`) strictly to numeric values, engine telemetry (`webgpu`, `26k 3DGS`), `01 / 05` chapter counters, dates, inline code (`.splat`), and phone numbers—keeping non-numeric words (`Active`, `Ongoing`, `Portland`, locations, world names) in `Plus Jakarta Sans Variable`.
- **Do** pair Bio-Neon Chartreuse (`#aaf714`) UI fills exclusively with Obsidian Accent Ink (`#060b04`), keeping focus rings at `2px solid #aaf714` with `3px` offset.
- **Do** render chapter photography (`0.jpg`, `6.jpg`, `2.jpg`, `9.jpg`, `11.jpg`) through `createPhotoBackdrop` inside the unified `tslCore.ts` HDR post-processing pipeline (`photoBright` `0.42–0.46` resting / `0.76` Inspect), reserving `.bk-photo-stage` strictly for WebGPU/WebGL2 fallback.
- **Do** respect `@media (prefers-reduced-motion: reduce)` by disabling `.bk-chapter-enter` keyframes, collapsing CSS transitions to `0.01ms`, and damping 3D stage time to `0.15×`.

### Don't:
- **Don't** add uppercase micro-eyebrow or kicker labels above `h1`/`h2` chapter headlines.
- **Don't** introduce vertical page scrolling, parallax scroll sections, or multi-column boxed dashboard card grids.
- **Don't** style plain prose labels, city names, or world titles in `JetBrains Mono Variable`.
- **Don't** collapse the five distinct WebGPU living worlds or photographic backdrops into a single uniform palette or let additive bokeh particles blow out without analytical CoC energy attenuation (`0.32`).
- **Don't** wrap the top navigation bar in an opaque header strip, add hard offset shadows, or use raw glyph icons outside `lucide-react` stroke vectors.
