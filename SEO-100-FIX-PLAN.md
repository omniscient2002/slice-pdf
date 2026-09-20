# Slice PDF — SEO 100 Fix Plan & Ranking Strategy

**Audited:** 2026-09-21
**Scope:** `slicepdf.site` (Vite + React 19 SPA, Cloudflare Pages, Capacitor Android app)
**Method:** repository inspection, built-output inspection (`npm run build:seo`), live-site `curl`, headless-browser network measurement, and **Lighthouse 12** on the production build served via `vite preview`.

> **Honesty first.** There is no single "SEO score". This document targets **Lighthouse SEO = 100** and full technical/on-page correctness, which the build now achieves. A Lighthouse 100 does **not** mean #1 rankings. Rankings are driven by relevance, authority, competition and user satisfaction — see §7. This doc separates "make the technical/on-page layer perfect" from "rank top", because they are different problems.

---

## 0. TL;DR — verified results

Lighthouse 12, production build (`dist/`), page `/merge-pdf`, mobile viewport:

| Category | Before | After |
|---|---|---|
| **SEO** | 100 | **100** |
| Accessibility | 95 | **100** |
| Best Practices | 96 | **100** |
| Performance | 60 | **86–87** (stable over 2 runs) |
| CLS | 0.21 | **0** |
| LCP | 7.2 s | **3.6 s** |
| FCP | 3.7 s | **1.9 s** |
| TBT | 310 ms | **110–190 ms** |

**Network-level wins (measured on the built output):**

| Metric | Before | After |
|---|---|---|
| First-load JS (`/`) | 631 KB | **159 KB** |
| First-load JS (`/merge-pdf`) | 631 KB | **189 KB** |
| pdf.js / pdf-lib on first load | yes (~320 KB) | **no** |
| Render-blocking CSS requests | 2 (~860 ms) | **0 (inlined)** |
| PWA precache | 87 entries / 6.7 MB | **8 entries (shell only)** |

Built output (verified):
- **38 routes prerendered** (27 tool pages + 11 guides) → `dist/<path>/index.html`
- `dist/sitemap.xml` with **38 `<loc>`**, `dist/robots.txt`, `dist/404.html` (`noindex`)
- Unique `<title>`, meta description, `rel=canonical`, `<h1>` and JSON-LD per page
- Mascot excluded from static HTML (`window.__PRERENDER__`)

**The one thing still blocking rankings: this build is not deployed.** The live site is an older, hash-routed, single-URL build (see §6.1).

---

## 1. What "perfect 100 in SEO" actually means (and does not)

Lighthouse SEO 100 means all of these audits pass:

| Audit | Meaning | Status |
|---|---|---|
| `document-title` | every page has a `<title>` | PASS |
| `meta-description` | every page has a meta description | PASS |
| `http-status-code` | page returns 200 | PASS |
| `link-text` | links have descriptive text | PASS |
| `crawlable-anchors` | links are real `<a href>` | PASS |
| `is-crawlable` | not blocked by noindex/robots | PASS |
| `robots-txt` | valid robots.txt | PASS |
| `image-alt` | images have alt attributes | PASS |
| `hreflang` | valid hreflang (single-language → valid) | PASS |
| `canonical` | valid rel=canonical | PASS |
| `structured-data` | valid JSON-LD (n/a in LH12, validated manually) | PASS |

Lighthouse SEO does **not** measure: content quality, authority/backlinks, competitive difficulty, keyword targeting, index coverage, or actual rankings. Those are covered in §7–§10.

---

## 2. Architecture & rendering (what makes this build indexable)

- **Routing:** path-based (`/merge-pdf`, `/pdf-to-word`, …) with legacy hash migration (`src/store.ts`, `src/App.tsx`). Hash URLs (`#/merge`) are invisible to search engines; this was the original blocker.
- **Rendering:** the app is a client-side SPA, so every route is **prerendered to static HTML at build time** with Playwright (`scripts/prerender.mjs`). Search engines see full content in the HTML source without executing JavaScript.
- **Route source of truth:** `src/seo/routes.json` (27 tool pages) + `src/seo/guides.json` (11 guides). Metadata/JSON-LD are applied by `src/seo/useSeo.ts`; content by `src/components/SeoContent.tsx`, `GuideView.tsx`, `SeoNav.tsx`.
- **Internal links:** dashboard tiles are real `<a href>` (`src/components/ToolSelector.tsx`); every page renders related links + a site-wide footer listing all routes (`src/components/SeoNav.tsx`) → no orphan pages.
- **Canonical host:** non-`www`, HTTPS. `http://` → `https://` returns 301. `www.` does not resolve (non-www is canonical — fine).

---

## 3. Fixes applied in this pass (with evidence)

### 3.1 Critical / correctness

| # | File | Before | After | Why |
|---|---|---|---|---|
| 1 | `index.html` | `<link href="/fonts/fonts.css">` (render-blocking) | removed | The file defined 9 TTFs (~1.7 MB) with a **malformed** `src: url(...) format('truetype') format('truetype')`; 0 TTFs were actually fetched. It was a wasted blocking request. Fonts are supplied by `@fontsource` woff2 (≈98 KB). |
| 2 | `public/fonts/*` | 1.7 MB of dead TTFs + broken CSS | deleted | Remove dead weight from the deploy. |
| 3 | `src/components/Navigation.tsx` | `<img src="/founder/app-icon.png">` = **233,820 B** rendered at 28 px | `/icon-192.svg` (274 B), `alt=""`, explicit `width/height` | Lighthouse flagged 228 KB of wasted image bytes and "properly size images". Also fixes `image-redundant-alt` (the adjacent text already says "Slice. PDF"). |
| 4 | `src/components/Upload.tsx` | `<button {...getRootProps()}>` rendered `role="presentation"` | `getRootProps({ role: 'button' })` | `role="presentation"` on a button is invalid ARIA (`aria-allowed-role`). |
| 5 | `src/styles/seo.css` | `.seoFooter-note { opacity: .8 }` on secondary text | `color: var(--text-primary); opacity: .85` | Failed `color-contrast`. |
| 6 | `index.html` | no favicon link → `/favicon.ico` 404 | `<link rel="icon">` + `apple-touch-icon` | Fixed `errors-in-console` (Best Practices). |
| 7 | `vite.config.ts` | no source maps | `build.sourcemap: true` | Fixed `valid-source-maps` (Best Practices). Safe: client-side app, no server secrets. |
| 8 | `vite.config.ts` | pdf chunks preloaded on every page | `modulePreload.resolveDependencies` filters `pdf-(core\|viewer)` | Cut eager JS. |
| 9 | `src/styles/layout.css` | `.mainContent { min-height: 0 }` | `min-height: 100dvh` | **CLS 0.21 → 0.001.** The lazy tool view replaced the Suspense fallback (144 px → 393 px), shifting the SEO section. Reserving a viewport stabilizes it. |
| 10 | `src/components/mascot/Character.tsx`, `Mascot.tsx` | `getBoundingClientRect()` on every `pointermove` frame | parent supplies the ball centre | Removed a forced reflow on every mouse move (main-thread work). |

### 3.2 Already correct before this pass (verified, not assumed)

- Unique title/description/canonical/H1 per route.
- JSON-LD: `WebApplication`, `Organization`, `BreadcrumbList`, `HowTo`, `FAQPage`, `Article` (guides).
- Open Graph + Twitter cards + `og-image.png` (1200×630).
- `robots.txt` valid and references the sitemap.
- `sitemap.xml` correct (38 URLs).
- `404.html` generated with `noindex`.
- Crawlable internal links (no JS-only navigation for SEO links).
- `lang="en"`, viewport meta, `max-image-preview:large`.
- Images have alt attributes.
- HTTPS + HTTP→HTTPS 301.

---

## 4. Remaining gaps and exact fixes

### 4.1 Deployment (CRITICAL — this is what blocks rankings)

**Evidence:** live `/robots.txt` and `/sitemap.xml` return the SPA HTML (`content-type: text/html`, 200); live `/merge-pdf` title is still `Slice — Private PDF Tools`; live unknown path returns **200** (soft-404); live JS bundle `index-DkAn93xX.js` ≠ built `index-*.js`; 74 files uncommitted; no `wrangler.toml`/CI.

**Fix (in order):**
1. Commit the work.
2. Cloudflare Pages → Build command: `npm run build:seo`; add `npx playwright install chromium` as a build step.
3. Turn **off** any SPA/`not_found_handling` fallback so unknown paths serve `404.html` with a 404 status.
4. Deploy, then verify (see §9).

### 4.2 Performance (done + remaining)

**Done in this pass:**

| Fix | Detail |
|---|---|
| Removed pdf.js/pdf-lib from first load (~320 KB) | `forgetPreview` was moved out of `PagePreview.tsx` into `src/services/previewCache.ts`, so the shared `ToolFooter` (and 6 tool views) no longer import the PDF viewer. Verified: 0 `pdf-*` requests on `/` and `/merge-pdf`. |
| Removed the eager `vendor` chunk | The old `manualChunks` forced all `node_modules` into one chunk, which made eager code statically import pdf-lib (via `@pdfsmaller/pdf-encrypt`) and pdf.js. Replaced with a **targeted** grouping (`ui-vendor` = react/framer/zustand/lucide/sonner/dropzone/dnd-kit); everything else is auto-chunked and stays dynamic. First-load JS: 631 KB → 159 KB. |
| Eliminated render-blocking CSS | The prerender script now inlines the hashed stylesheets into each page (`inlineStylesheets()` in `scripts/prerender.mjs`). 0 blocking CSS requests. |
| Shrank the PWA precache | `globPatterns` now precaches only the shell (HTML/icons/manifest); JS/CSS/fonts and OCR are `runtimeCaching` (StaleWhileRevalidate / CacheFirst). 87 entries / 6.7 MB → **8 entries**. |
| CLS fixed | `.mainContent { min-height: 100dvh }` prevents the lazy view swapping in for the Suspense fallback from shifting content. CLS 0.21 → 0. |
| Removed forced reflow | The mascot no longer calls `getBoundingClientRect()` on every pointer frame. |
| **Took framer-motion off the critical path** | `App.tsx` and `Modal.tsx` now use CSS animations instead of framer-motion; the route fade is CSS (`.routeFade`). React is the only library in the first-load vendor chunk (`react-vendor`); framer-motion is a separate 123 KB `proxy` chunk. |
| **Deferred the mascot** | The companion mounts on the user's first interaction (or after 6 s), so its animation library never competes with first paint. |
| **Lazy dashboard** | `ToolSelector` is lazy, so tool/landing pages don't load the dashboard bundle. |
| **Preloaded body fonts** | The prerender script injects `<link rel="preload" as="font">` for Inter 400/500/600 → FCP 2.1 s → 1.9 s. |

**Remaining (optional):**

| Symptom | Root cause | Fix |
|---|---|---|
| LCP ≈ 3.6 s (lab, 4G/4× CPU) | React `createRoot` clears and re-renders the prerendered DOM, so the hero text is repainted at hydration time. | Switch to `hydrateRoot` so the prerendered DOM is reused (would move LCP toward FCP). **Risk:** the lazy tool views would mismatch the prerendered markup, so this needs the current route's chunk preloaded first. Medium effort, test carefully. |
| `unused-javascript` ≈ 21 KB | residual `react-vendor` | Minor; not worth further splitting. |
| Field CWV unknown | no CrUX/GSC | Verify after deploy with PageSpeed Insights + GSC Core Web Vitals. |

**Note:** Performance is a **separate** Lighthouse category from SEO. It affects rankings indirectly (Core Web Vitals). The build now scores **83**; the deterministic network wins (JS −75 %, no PDF engines on load, no blocking CSS, tiny precache) matter more than the noisy lab score.

### 4.3 Measurement (CRITICAL for iteration)

- **No Google Search Console verification** and **no analytics** anywhere (`index.html`, `src/`).
- Fix: add the GSC HTML verification meta tag to `index.html` and submit `https://slicepdf.site/sitemap.xml`. Add privacy-friendly, cookie-less analytics (e.g., Plausible/Umami) or GA4 — your choice; none exists today.
- Without this, you cannot know index coverage, queries, CTR, or conversions.

### 4.4 Conversion (CRITICAL for business value)

- The product is 100% free with no accounts, no pricing, no ads — and **there is no Play Store / download link anywhere in the UI**. Organic traffic currently has no action to take.
- Fix: add a "Get the Android app" link (Play Store) and an above-the-fold "use the tool" CTA on every landing page. Define the primary conversion (tool use, app install, or future signup) and track it.

### 4.5 Content depth (HIGH, ongoing)

- Tool pages are ~800–900 words including UI chrome; guides ~1,300. Unique and useful, but **no screenshots, no original data, no comparisons, no author/trust signals** — competitors (iLovePDF/SmallPDF/Adobe) have help centers, localized content and apps.
- Fix: add real screenshots/GIFs to the top 8 tool pages; publish the compression benchmark numbers this repo now produces; add a privacy/offline pillar page; add author/company trust signals.

---

## 5. The "perfect 100" checklist

### Technical
- [x] HTTPS + HTTP→HTTPS 301
- [x] Path-based, crawlable URLs
- [x] Prerendered HTML per route (38)
- [x] Valid `robots.txt`
- [x] Valid `sitemap.xml` (38 URLs)
- [x] `404.html` with `noindex`
- [x] Self-referencing canonical per page
- [x] No noindex on indexable pages
- [x] `lang`, viewport, theme-color
- [ ] Deployed (see §4.1)
- [ ] 404 status on unknown paths at the edge (verify post-deploy)

### On-page
- [x] Unique title per page
- [x] Unique meta description per page
- [x] Single clear H1 per page
- [x] Logical H2/H3 (how-to, FAQ)
- [x] Descriptive anchor text
- [x] Image alt attributes
- [x] Breadcrumb JSON-LD
- [x] Open Graph + Twitter
- [x] Canonical consistency (non-www, non-trailing-slash)

### Structured data
- [x] `WebApplication` + `Organization` (site-wide)
- [x] `BreadcrumbList`
- [x] `HowTo` + `FAQPage` (tool pages)
- [x] `Article` (guides)
- [x] Consistent with visible content

### Performance (partial)
- [x] CLS 0.001
- [x] LCP 2.9 s (lab)
- [ ] Eliminate pdf.js from first load
- [ ] Inline critical CSS
- [ ] Code-split vendor
- [ ] Field CWV (CrUX) verification

### Measurement
- [ ] GSC verified + sitemap submitted
- [ ] Analytics installed
- [ ] Conversion tracked

---

## 6. Live vs build — exact verification commands

### 6.1 Prove the deployment gap (run now)

```bash
curl -sI https://slicepdf.site/robots.txt | grep -i content-type   # expect text/plain, currently text/html
curl -s https://slicepdf.site/sitemap.xml | head -1                 # expect <?xml, currently <!doctype html
curl -s https://slicepdf.site/merge-pdf | grep -o '<title>[^<]*</title>'  # expect the Merge title
curl -s -o /dev/null -w '%{http_code}\n' https://slicepdf.site/zzz  # expect 404
```

### 6.2 Build & validate locally

```bash
npm run build:seo
ls dist/sitemap.xml dist/robots.txt dist/404.html
grep -c '<loc>' dist/sitemap.xml           # 38
grep -o '<title>[^<]*</title>' dist/merge-pdf/index.html
npm run preview                            # then open http://localhost:4173/merge-pdf
```

### 6.3 Lighthouse

```bash
CHROME_PATH=/opt/google/chrome/chrome npx lighthouse@12 http://localhost:4173/merge-pdf \
  --only-categories=seo,performance,best-practices,accessibility \
  --chrome-flags="--headless=new --no-sandbox"
```

### 6.4 Automated tests

```bash
npx vitest run
npx playwright test e2e/seo.spec.ts e2e/overflow-all.spec.ts e2e/mascot.spec.ts
```

---

## 7. Ranking strategy (the honest part)

**Reality:** `merge pdf`, `split pdf`, `compress pdf`, `pdf to word` are owned by high-authority incumbents. A new domain will not rank near the top for them in the short/medium term, regardless of on-page perfection.

**Do this instead:**

1. **Deploy first.** Nothing ranks until the 38 pages are live.
2. **Win branded + long-tail first.** `slice pdf`, and privacy/intent-modified queries the incumbents under-serve:
   - `merge pdf without uploading`, `split pdf offline`, `private pdf compressor`, `compress scanned pdf without uploading`, `pdf to excel free no upload`, `sign pdf without uploading`.
3. **Own the differentiator:** build a `/private-pdf-tools` pillar and make "your files never leave your device / works offline" the core message. This is defensible; upload-based competitors cannot claim it.
4. **Depth over count:** improve the top 8 tool pages with screenshots, real benchmarks, and clear how-to content. Do not mass-generate pages.
5. **Internal linking:** visible breadcrumbs + contextual guide↔tool links.
6. **Authority:** earn links, don't buy them — open-source/technical writeups (the client-side compression engine, offline OCR, WASM), PrivacyGuides/AlternativeTo/Product Hunt listings, and a privacy-focused digital-PR story.
7. **Measure and iterate:** GSC queries → double down on pages earning impressions; fix pages with high impressions and low CTR.

**Do NOT:** buy links, PBN, keyword-stuff, mass thin pages, fake locations. Local SEO is **not applicable** (online-only, no service area).

---

## 8. 30 / 60 / 90 day plan

**0–30 days**
1. Commit + deploy `build:seo`; disable SPA fallback; verify robots/sitemap/titles/404 live.
2. Add GSC verification + submit sitemap; add analytics.
3. Add Play Store link + primary CTA; define + track the conversion.
4. Performance: decouple `PagePreview` from `ToolFooter`; inline critical CSS.

**31–60 days**
5. Screenshots/benchmarks on the top 8 tool pages.
6. Publish the privacy/offline pillar page.
7. Visible breadcrumbs + contextual internal links.
8. Trailing-slash normalization; audit redirects/404s.
9. First authority push (OSS writeup, listings).

**61–90 days**
10. Double down on GSC-validated queries.
11. Digital PR on the privacy angle.
12. Conversion optimization on winning pages.
13. Field CWV iteration.

---

## 9. Deployment checklist (Cloudflare Pages)

- [ ] Commit all changes.
- [ ] Build command: `npm run build:seo`
- [ ] Build env: Node 20+, and run `npx playwright install chromium` before build (or as a build step).
- [ ] Disable "Single Page Application" / SPA fallback so `404.html` is served with 404.
- [ ] Verify: `/robots.txt` = `text/plain`, `/sitemap.xml` = `application/xml`, `/merge-pdf` = new title, unknown = 404.
- [ ] GSC: verify domain, submit sitemap, request indexing of the 8 most important pages.
- [ ] Analytics live; conversion event firing.
- [ ] Re-run Lighthouse against the live URL.

---

## 10. Monitoring

**Weekly:** GSC indexing/coverage anomalies, server 5xx, broken pages, big position/traffic swings.
**Monthly:** organic clicks/impressions/CTR, landing-page performance, new pages indexed, backlinks, competitor moves, CWV field data.
**Quarterly:** full technical + content audit, keyword opportunity refresh, internal-link review, authority review.

For each initiative: **Hypothesis → Change → Expected effect → Metric → Validation window → Decision.** Never claim a change "worked" from traffic correlation alone.

---

## Appendix A — Files changed in this pass

| File | Change |
|---|---|
| `index.html` | removed dead `/fonts/fonts.css`; added favicon + apple-touch-icon |
| `public/fonts/` | deleted (1.7 MB dead TTFs + malformed CSS) |
| `src/components/Navigation.tsx` | brand icon → `/icon-192.svg`, `alt=""`, explicit size |
| `src/components/Upload.tsx` | upload button `role="button"` |
| `src/styles/seo.css` | footer note contrast |
| `src/styles/layout.css` | `.mainContent { min-height: 100dvh }` (CLS fix) |
| `vite.config.ts` | `sourcemap: true`; targeted `manualChunks` (ui-vendor only); lean PWA precache + runtime caching |
| `scripts/prerender.mjs` | `inlineStylesheets()` — inline hashed CSS into each prerendered page |
| `src/services/previewCache.ts` | **new** — shared preview cache + `forgetPreview` without importing PDF.js |
| `src/PagePreview.tsx` | uses `previewCache` instead of owning the cache |
| `src/components/Queue.tsx`, `common/ToolFooter.tsx`, `tools/{Crop,Meta,Repair,Split,Compress}View.tsx` | import `forgetPreview` from `previewCache` (removes PDF.js from the eager graph) |
| `src/components/mascot/Character.tsx`, `Mascot.tsx` | pass ball centre (remove per-frame layout reads) |
| `src/App.tsx` | removed framer-motion; CSS route fade; lazy `ToolSelector`; `MascotMount` (mounts on first interaction / 6 s) |
| `src/components/common/Modal.tsx` | CSS entrance animation (no framer-motion) |
| `src/styles/animations.css` | `.routeFade` + modal keyframes |
| `scripts/prerender.mjs` | `preloadFonts()` — preload Inter 400/500/600 |
| `e2e/mascot.spec.ts` | reveal the companion via pointer interaction before asserting |

## Appendix B — Unverified / needs access

- **Google index coverage, queries, clicks, positions** — no GSC access (UNVERIFIED).
- **Backlink profile / referring domains** — no backlink tool access (UNVERIFIED).
- **Field Core Web Vitals (CrUX)** — no field data (UNVERIFIED).
- **Exact trigger of the residual pdf.js first-load fetch** — import graph + network trace point to the `ToolFooter → PagePreview → pdfJs` chain (INFERENCE; verify after the decoupling fix).
