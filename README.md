# Slice PDF

A privacy-first PDF toolkit. Every file is processed in the browser — nothing is
uploaded to a server. Ships as a PWA and as a Capacitor Android app from the
same codebase.

## Getting started

```bash
npm install
npm run dev          # http://localhost:5173
```

Node 20 (see `.node-version`).

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | Typecheck, then build to `dist/` |
| `npm run build:seo` | Build, then prerender every route (see below) |
| `npm run preview` | Serve the production build locally |
| `npm test` | Unit tests (Vitest, watch) |
| `npx vitest run` | Unit tests, once |
| `npm run test:e2e` | End-to-end tests (Playwright) |
| `npm run check` | Typecheck + build |

### Tests

```bash
npx vitest run              # unit
npx playwright test         # e2e, starts its own dev server
```

The e2e suite generates its own fixtures (`e2e/fixtures.mjs`, run via
`globalSetup`) rather than committing binaries, so a clean checkout can run it.
`e2e/sample.pdf` and the `e2e/page-*.png` inputs are build products — do not
commit them.

Both suites run in CI. The e2e run is the slow one (several minutes) and the
Playwright config sizes its workers below the core count on purpose: this suite
is CPU-heavy enough that over-subscribing turns timeouts into failures that
pass when re-run alone.

## How it is put together

```
src/
  components/tools/    one view per tool, each owning its settings and results
  components/flows/    the multi-step flow builder
  services/            all PDF work: rendering, editing, converting, OCR
  seo/                routes, per-page copy, legal pages
  store.ts            the shared workspace (files, results, per-file settings)
  router.ts           navigation helpers for code that cannot use hooks
```

A few decisions worth knowing before changing things:

**Routing derives from the URL.** `useLocation()` is the source of truth; the
store holds no route. `src/router.ts` bridges the two for the handful of store
actions that have to navigate and cannot call hooks.

**The store is the workspace, not the router.** Files and results live there
because they persist as you move between tools — that is what makes "carry this
result into Compress" work. Per-file scratch state lives there too, keyed by
file id. `src/store.test.ts` covers it.

**Engines are loaded lazily, per route.** pdf.js, docx, xlsx, pptxgenjs and
tesseract are all dynamically imported. A registry that referenced them
statically would put ~1.5 MB in the first load and undo the LCP work; there is
a guard note in `ROADMAP.md` §12.

**Tests use real PDFs.** There is no `vi.mock` anywhere in the suite. Fixtures
are generated with pdf-lib and assertions are made against real output bytes.
This costs some speed and is worth it: most of the bugs this codebase has had
were in the PDF layer, and mocking the PDF layer is exactly how they stay hidden.

**Batch work spills.** Long operations write results out and release the input
bytes rather than holding every file in memory. `services/pageImages.ts` does the
same for scanned images, which are object URLs rather than base64 for the same
reason.

## Deployment

```bash
npm run build:seo      # requires: npx playwright install chromium
npx wrangler deploy
```

`build:seo` prerenders all 50 routes to real HTML and writes `robots.txt`,
`sitemap.xml`, `404.html` and per-route OG images, so search engines get
content without running JavaScript.

**Keep SPA fallback disabled.** `wrangler.toml` sets `not_found_handling =
"404-page"` and `html_handling = "drop-trailing-slash"` on purpose: every real
route is prerendered, so an unknown path should return the real 404 rather than
a `200` copy of the home page. Turn on a catch-all rewrite and you undo that.

### Release checklist

- [ ] `npm run build:seo` succeeds and prerenders every route
- [ ] Unknown paths return 404, not the home page
- [ ] `/robots.txt` is `text/plain`, `/sitemap.xml` is XML
- [ ] Privacy page reflects what is actually stored (it must if the Vault changed)
- [ ] Playwright suite green locally, not just in CI

## Android

`android/` is a real Capacitor 8 app with the web bundle embedded locally.

```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleRelease
```

A release keystore must be configured first — see `playstore/README.md`. Keep
keystore passwords out of the repository.

## Policies

Terms, privacy, refunds, cancellation and support are public pages, required for
payment-provider and Play Console review:

- https://slicepdf.site/terms
- https://slicepdf.site/privacy
- https://slicepdf.site/refund
- https://slicepdf.site/cancellation
- https://slicepdf.site/support

The copy lives in `src/seo/legal.json` and is prerendered like every other
route.

## Roadmap

`ROADMAP.md` is the single source of truth for planned work, including the
remaining first-load weight and the manual device-matrix sign-off.
