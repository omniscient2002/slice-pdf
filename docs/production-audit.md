# Slice PDF Studio — Technical Audit & Master Task List

> **Status update (2026-08-17):** A follow-up pass has resolved the vast majority of the issues below. See [`docs/production-readiness-report.md`](./production-readiness-report.md) for the current verdict, verification results, and the short remaining release checklist. The original task list is preserved below for historical context.

> Deep technical audit of the Slice PDF Studio codebase (web PWA + Capacitor Android).
> Produced for hand-off to a coding agent. Do **not** modify source while reading this document.
> Every task below is anchored to a specific file path or code path so the agent can execute it
> task-by-task without rediscovering the codebase.

---

## A. Executive Summary

**Slice PDF Studio** is a privacy-first, fully client-side PDF Super Suite delivered as both a PWA and an Android app via **Capacitor 8** (despite the README/playstore folder still describing a TWA/Bubblewrap workflow — see cross-platform strategy). The web app is a Vite + React 19 + Zustand + framer-motion SPA that lazy-loads 14 tool views backed by `pdf-lib`, `pdfjs-dist`, `tesseract.js`, `mammoth`, `xlsx`, `pptxgenjs`, `docx`, `jszip`, and `@pdfsmaller/pdf-encrypt-lite`. Heavy lifting (compression) runs through a Web Worker via Comlink. Android is a thin Capacitor `BridgeActivity` wrapper around the same web bundle, with native plugins for Filesystem, Camera, Share, FileOpener, and DocumentScanner.

The web product is largely feature-complete and the design tokens / responsive CSS are thoughtful. However, the **Android experience has several production-blocking defects**: the Android project may not build at all (missing `colors.xml`), saved outputs go to a private directory invisible to the user while the toast falsely claims "Saved to Downloads," `window.open(blob:...)` previews and `getUserMedia`-based camera custom UI are unreliable in WebView, the launcher icon is the unbranded Capacitor default, and there are real bugs in Edit/Annotate coordinate mapping, Word→PDF/Excel→PDF text flow, and the "Low" compression preset (which can *inflate* files silently). Cross-cutting issues include heavy reliance on `window.confirm` (jarring in WebView), large-file handling that will OOM on entry-level Android, missing safe-area handling in landscape, light-theme text that fails WCAG AA, no consistent modal/bottom-sheet system, missing aria-live regions for loading states, and Tesseract JS assets that exceed the Workbox precache limit (OCR will fail offline).

This report contains a prioritized, dependency-ordered master task list that another coding agent can execute task-by-task without rediscovering the codebase.

---

## B. Architecture Understanding

| Concern | Implementation |
|---|---|
| Frontend framework | React 19 + framer-motion 13 + Zustand 5 |
| Build | Vite 8 + vite-plugin-pwa (Workbox autoUpdate) |
| Type system | TypeScript 7 (strict) |
| Test | Vitest for unit (`src/**/*.test.ts`), Playwright for e2e (one trivial spec) |
| Android shell | Capacitor 8 — single `MainActivity extends BridgeActivity`, no custom native code |
| Android plugins | `@capacitor/camera`, `@capacitor/filesystem`, `@capacitor/share`, `@capawesome-team/capacitor-file-opener`, `@capgo/capacitor-document-scanner` |
| State | Single Zustand store (`src/store.ts`) holding `files`, `activeId`, `activeTool`, `points`, `results`, `theme`, `recentFiles`, `batchScan`. Recents persisted to IndexedDB via `idb-keyval` |
| Routing | Hash-based, self-synced with `popstate`/`pushState` (`src/App.tsx:87-122`) |
| Lazy loading | Each tool view loaded via `React.lazy` + `Suspense` (`src/App.tsx:25-42`) |
| PDF processing | `pdf-lib` (mutable ops), `pdfjs-dist` (rendering/text extraction), `tesseract.js` (OCR), `@pdfsmaller/pdf-encrypt-lite` (encryption) |
| Workers | `pdfCompression.worker.ts` via Comlink; pdfjs internal worker; tesseract workers |
| Caching | WeakMap keyed by `File` for PDF.js document proxies (`src/PagePreview.tsx:8`); recents in IndexedDB |
| Output / download | `src/services/fileHelpers.ts:download()` branches by platform: native Filesystem → browser FS Access → anchor click |
| Theming | CSS custom properties in `src/styles/tokens.css`; light/dark toggled via `document.documentElement.classList` |
| Camera | Two parallel implementations — see Audit Section 7 |

**Key flow:** User action → tool view → `processX()` in services → `ProcessedOutput[]` → `setResults` → `SuccessScreen` → `download` (web) or `Filesystem.writeFile` (Android).

---

## C. Critical Findings

1. **Android project does not build.** `android/app/src/main/res/values/styles.xml` references `@color/colorPrimary`, `@color/colorPrimaryDark`, `@color/colorAccent` but **no `colors.xml` exists** in `res/values/`. AAPT will fail with "resource color/colorPrimary not found." Capacitor's default template usually supplies this file; it was apparently deleted.

2. **Saved outputs are invisible on Android.** `download()` in `src/services/fileHelpers.ts:43-56` writes via `Filesystem.writeFile({ directory: Directory.Documents })`, which Capacitor resolves to **app-private storage** on Android. The toast says "Saved to Downloads: name.pdf" — false. Users cannot find files via the Files app. The `@capawesome-team/capacitor-file-opener` and `@capacitor/share` plugins are in `package.json` and `capacitor.plugins.json` but **never imported anywhere in `src/`** — i.e. installed, paid-for in APK size, and unused.

3. **Batch-scan "PREVIEW" button is broken on Android.** `BatchScanCompressView.tsx:47` calls `window.open(previewUrl.current, '_blank')` on a `blob:` URL. In Capacitor WebView, `_blank` navigation is intercepted and either ignored or routed to system browser, where `blob:` URLs from the WebView's origin cannot be accessed. Renders useless.

4. **Edit&Annotate coordinates do not map to PDF units.** `EditAnnotateView.tsx:64-135` stores pointer coordinates in CSS pixels of the displayed canvas (sized by container width + dpr scaling). `pdfEdit.ts:applyAnnotations` then uses `ann.x/ann.y` *directly* as pdf-lib points (`page.drawText({x: ann.x, y: height - ann.y - h})`) with no scale factor between display px and PDF pt. The visible annotation will land in the wrong location on the output PDF — verified across multiple drawing modes (rect/circle/text/draw).

5. **Word→PDF and Excel→PDF emit clipped/overlapped content.** `pdfConvert.ts:206` and `:286` use `page.drawText(chunk, { maxWidth })`. pdf-lib does **not** auto-wrap; `maxWidth` clips. Worse, in Excel→PDF every page draws its chunk at `y: 800` (no accumulation), so chunks longer than one page still overlap on subsequent pages. The "PDF to Word/Excel/PPT" converters similarly produce lossy text-only output (no images, formatting, or tables) — see P1 tasks.

6. **Compression "Low" preset is broken and the success state lies.** `pdfCompression.worker.ts:22-32` runs `pdf.save({ useObjectStreams: false })` which **disables** object streams — typically *inflating* the file. The worker then silently falls back to the original bytes (`bytes.byteLength >= item.size` → return `item.bytes`), so the user is shown "Compression Complete!" while nothing was compressed. The 80% estimate in `CompressView.tsx:65-67` is a fabricated multiplier unrelated to actual behaviour.

7. **Web debugging & mixed content enabled for production.** `capacitor.config.ts:7-10` sets `webContentsDebuggingEnabled: true` and `allowMixedContent: true`. With WebView debugging on, anyone with USB access to a release build can attach Chrome DevTools and inspect all document/state. Play Store policy / enterprise MDM strongly discourage this.

8. **TWA setup contradicts Capacitor setup.** `playstore/twa-manifest.json` declares `packageId: com.omniscient2002.slicepdf`, host `slice-pdf-bay.vercel.app`. The actual Capacitor project uses `applicationId "com.pdfsplitter.app"`. The README's Play Store handoff describes Bubblewrap, but the actual build is Capacitor. `assetlinks.json.template`'s `package_name` placeholder (`com.yourcompany.slicepdf`) doesn't match either. Release packaging is ambiguous.

9. **Default Android launcher icon is the unbranded Capacitor robot.** `res/drawable-v24/ic_launcher_foreground.xml` and `res/drawable/ic_launcher_background.xml` are unchanged capacitor-template assets (bug-droid foreground on a teal grid). Splash PNGs in `res/drawable-port-*/splash.png` are likewise default. Play Store reviewer will flag this as low-effort.

10. **Large-file handling will OOM on entry-level Android.** `Upload.tsx:39` allows up to 100 MB per file but reads the **entire** file into a single `ArrayBuffer` (`file.arrayBuffer()`), stores it on the Zustand `PdfFile`, and `pdfjs.getDocument` will independently retain it. Multiple files plus pdfjs working memory plus pdf-lib working memory on a 256–512 MB heap = crash.

11. **OCR assets exceed Workbox precache limit.** `vite.config.ts:31` sets `maximumFileSizeToCacheInBytes: 3 * 1024 * 1024` (3 MiB). `public/ocr/tesseract-core-simd.wasm` (3.45 MB), `tesseract-core-simd.wasm.js` (4.69 MB), and similarly `tesseract-core-simd-lstm.wasm.js` (3.9 MB) are **skipped** from precaching. OCR works on first online run, then will fail offline. The privacy-first promise requires OCR to work fully offline.

12. **Google Fonts routing violates the "files never leave your device" promise.** `index.html:12` and the built `dist/index.html:12` both `<link href="https://fonts.googleapis.com/...">`. Every app launch hits Google. Privacy policy conflict + offline failure.

---

## D. Complete Prioritized Task List

> _Format_: **[ID] Priority · Area · Problem** → Evidence/Location → Why it matters → Recommended fix → Files affected → Depends on → Acceptance criteria → Testing.

---

### P0 — Critical

---

**T0.1 · P0 · Android build · Missing `colors.xml` breaks the Gradle build**

- Evidence: `android/app/src/main/res/values/styles.xml:6-9` references `@color/colorPrimary`, `@color/colorPrimaryDark`, `@color/colorAccent`. `android/app/src/main/res/values/` contains only `styles.xml`, `strings.xml`, `ic_launcher_background.xml`. No `colors.xml` exists (verified by `find … -name 'colors.xml'`).
- Why: AAPT2 cannot resolve the `@color/...` references; the release/Gradle task fails at `:app:mergeDebugResources` or `:app:processDebugResources`. The app cannot be packaged before any of the other P0 Android fixes matter.
- Fix: Add `android/app/src/main/res/values/colors.xml` defining `colorPrimary`, `colorPrimaryDark`, `colorAccent` aligned to the Slice palette (e.g. `#F3F1EA` / `#20212A` / `#FF8178`). Optionally remove the `colorPrimary` references if `AppTheme` will not be used (the launch theme is `AppTheme.NoActionBarLaunch`). Verify the splashscreen theme works.
- Files affected: `android/app/src/main/res/values/colors.xml` (new), `android/app/src/main/res/values/styles.xml` (optionally prune unused refs).
- Depends on: nothing.
- Acceptance: `./gradlew :app:assembleDebug` and `assembleRelease` succeed without unresolvable-resource errors. APK installs and launches.
- Testing: `cd android && ./gradlew clean assembleDebug` on a fresh checkout (no `node_modules` cached state assumed).

---

**T0.2 · P0 · Output storage · Native download goes to app-private storage while UI says "Downloads"**

- Evidence: `src/services/fileHelpers.ts:43-56` calls `Filesystem.writeFile({ path: name, data: base64, directory: Directory.Documents })` then `toast.success('Saved to Downloads: ${name}')`. On Capacitor 8 Android, `Directory.Documents` resolves to `Context.getFilesDir()/Documents` (app-private — not visible in the Files app, wiped on uninstall). The toast is misleading. The `@capacitor/share` and `@capawesome-team/capacitor-file-opener` plugins are bundled (`capacitor.plugins.json:9-21`, `android/app/capacitor.build.gradle:13-17`) but **never imported in `src/`** (verified by grep).
- Why: A PDF tool that cannot produce a discoverable output file is unusable on Android. Users will think the app failed.
- Fix:
  1. Add a `shareOrSaveFile(name, bytes, type)` helper that, on `Capacitor.isNativePlatform()`:
     - Writes the bytes to the app cache via `Filesystem.writeFile({ directory: Directory.Cache, ... })` and a `FileProvider`-backed `Uri` (the existing `res/xml/file_paths.xml` already declares `cache-path`).
     - Calls `@capacitor/share` `share({ uri, title, dialogTitle })` to invoke the Android share sheet (the most Android-native "save to Downloads / send to app / open in…"). Provide a **"Save to device"** affordance that uses `intent.createChooser` or the new `@capawesome-team/capacitor-file-opener` `openFile` for an in-place preview.
     - For Android 11+ where SAF save is desired, optionally use `@capacitor/filesystem` `requestPermissions` + `Directory.ExternalStorage` only as a fallback. (Needs verification — the simplest robust path is `Share`.)
  2. Replace the misleading toast text with `"Saved to Files"` or call it `"Share / Save"` from the start.
  3. Use this helper in every download button (`SplitView`, `CompressView`, `ConvertView`, `CropView`, `MergeView`, `MetaView`, `RepairView`, `ScanOcrView`, `BatchScanCompressView.downloadAll`, `Queue.downloadAll`).
- Files affected: `src/services/fileHelpers.ts`; `capacitor.config.ts` (verify plugin permission entries); every tool view that calls `download()`; possibly `android/app/src/main/AndroidManifest.xml` (no extra permissions needed if using `Share`, but VERIFY).
- Depends on: T0.1 (cannot test native until Android builds).
- Acceptance:
  - From a release build, performing any tool's download opens the Android share sheet (or system "Save to Downloads" chooser). The output file is visible in the Files app under Downloads (or chosen location).
  - Toasts no longer claim "Downloads" falsely.
  - Working in API 28–36.
- Testing: Manual on a real device (API 30, 33, 35). Verify with `adb shell ls /sdcard/Download` after share-to-Downloads.

---

**T0.3 · P0 · Web/Android · `window.open(blob:URL)` used for PDF preview does not work on Android**

- Evidence: `BatchScanCompressView.tsx:47` — `onClick={() => { if (previewUrl.current) window.open(previewUrl.current, '_blank') }}` where `previewUrl.current` is a `blob:` URL.
- Why: Capacitor WebView ignores `_blank` (no browser to open); even if routed to system browser, cross-origin blob access fails silently — feature is dead on Android.
- Fix: Replace with native open via `@capawesome-team/capacitor-file-opener` `openFile({ blob: ... })` (or write to cache then `openFile({ path })`) on native platforms; keep `window.open` only on web. Provide a fallback toast if open fails.
- Files affected: `src/components/tools/BatchScanCompressView.tsx`.
- Depends on: T0.2 (helper pattern).
- Acceptance: Tap "PREVIEW" on a staged document in Batch Scan on Android → file opens in an external PDF viewer (system picker optional). On web → opens in a new tab.
- Testing: Manual on Android (any API ≥ 26).

---

**T0.4 · P0 · Edit&Annotate · Annotation coordinates are not transformed from display space to PDF units**

- Evidence: `EditAnnotateView.tsx:64-135` records `ann.x/ann.y/ann.width/ann.height` from `e.clientX - overlayRef.current.getBoundingClientRect().left` (CSS pixels of the displayed canvas). `services/pdfEdit.ts:37-138` uses these **directly** as pdf-lib PDF points (`page.drawText({x: ann.x, ...})`). Because the rendered canvas has CSS dimensions ≠ PDF page dimensions (container width varies, and PagePreview additionally downscales by `min(dpr,1.5)`), the annotations are misplaced.
- Why: Anywhere the displayed canvas width ≠ the PDF page-width-in-points, the annotation lands in the wrong location. For Letter at 600 px-wide display, a 200 px right-edge rectangle ends up at PDF x=200 instead of 612*200/600≈204; bigger deltas compound for near-edge / full-page placements.
- Fix:
  - In `EditAnnotateView`, record both the CSS overlay dims and the resolved PDF page size (via `pdfjs.getPage(n).getViewport({scale:1})`). Store annotations with **PDF-space** x/y/w/h computed at pointer-up time, OR store display-space plus the factor and let `applyAnnotations` rescale via `pdfWidth/displayedWidth` and `pdfHeight/displayedHeight`.
  - Apply the same fix to `draw` paths (SVG path strings store absolute CSS coordinates — also need scaling).
  - Re-test all five drawing modes (text, rect, circle, highlight, draw).
- Files affected: `src/components/tools/EditAnnotateView.tsx`, `src/services/pdfEdit.ts`, `src/types.ts` (optional: add `displayWidth/displayHeight` to `AnnotationItem`).
- Depends on: none (independent web bug).
- Acceptance: Drawing each annotation type at a known on-screen location produces the same visible location in the exported PDF, across: small phone, large phone, tablet portrait, tablet landscape, and a resized browser window.
- Testing: Unit test in `src/services/pdfEdit.test.ts`: feed a fake `PdfFile` with a known page size, simulate annotation coords, assert pdf-lib output positions match expected. Visual test for at least one shape per type.

---

**T0.5 · P0 · Convert · Word→PDF and Excel→PDF silently clip and overlap text**

- Evidence:
  - `pdfConvert.ts:198-207` (wordToPdf) — chunk per page, all at `y: height - 50`, no line wrapping; pdf-lib `maxWidth` clips horizontally; once chunk.length > visible width, text is cut.
  - `pdfConvert.ts:282-287` (excelToPdf) — same per-page `y: 800` for every chunk on every page → text overlaps when content spans more than ~4000 chars. Plus CSV-with-commas-as-text is rendered as raw CSV string (with quotes), not tabular.
  - Complementary issue: `pdfToWord` produces text-only paragraphs (loses images, tables, fonts); `pdfToExcel` heuristically groups by Y (5-px or 10-px buckets) which is fragile; `pdfToPpt` is just raster image backgrounds (acceptable).
- Why: The Convert tool is one of the top-marketed features ("Adobe Acrobat / iLovePDF competitor"). Lossy/Visibly broken output (clipped text, overlapping pages, no images) will generate 1-star Play Store reviews within days.
- Fix (minimum acceptable):
  1. **wordToPdf / excelToPdf**: implement proper text wrapping. Either use pdf-lib's `drawText` per line (split on `\n`, then character-wrap by `font.widthOfTextAtSize` to `maxWidth`) and advance `y` by font lineHeight; new page when `y < 50`.
  2. Use a serif/sans standard font (already Helvetica) — good. Wrap long lines, paginate correctly.
  3. For excelToPdf, optionally render CSV as **monospace tabular text** by splitting cells on commas and aligning columns — much better than a raw CSV dump.
  4. For pdfToWord: better fidelity requires text positions + image extraction. If full fidelity is out of scope, at least (a) preserve images via pdfjs `page.getOperatorList` denoting `OPS.paintImageXObject`, (b) keep paragraph spacing; otherwise **document the limitation in the UI** ("Plain text extraction only — images and tables are not preserved").
  5. Similarly disclose pdfToExcel limitation in UI ("Best-effort table extraction").
- Files affected: `src/services/pdfConvert.ts` (heavily), `src/components/tools/ConvertView.tsx` (display limitation disclaimer).
- Depends on: none.
- Acceptance:
  - Convert a 5-page DOCX with mix of long paragraphs and headings → output has no clipped text, all paragraphs paginated, no overlapping.
  - Convert a 3-sheet XLSX → output has each sheet on its own page(s), tabular layout (or at minimum readable wrapped CSV), no overlap; subsequent sheets don't share pages.
  - pdfToWord output, opened in Word/LibreOffice, looks reasonable; if images are not supported, UI disclaimer is visible to the user before conversion.
- Testing: Vitest unit tests with sample `.docx`/`.xlsx` fixtures (`src/services/pdfConvert.test.ts`) and a Playwright e2e for at least one conversion round-trip via the UI.

---

**T0.6 · P0 · Compression · "Low" preset inflates files; success is reported even when unchanged**

- Evidence:
  - `pdfCompression.worker.ts:22-32` runs `pdf.save({ useObjectStreams: false })`. Object streams are a key compression mechanism in PDF 1.5+; turning them **off** typically grows the file.
  - `pdfCompression.worker.ts:71-79` checks `bytes.byteLength >= item.size` and returns the **original** bytes if compression made things worse — silently producing "no-op" PDFs while the user sees `Compression Complete!`.
  - `CompressView.tsx:64-67` shows a synthetic `~80%/50%/25%` size estimate as a *guarantee*, which has no relation to actual output and is misleading.
- Why: A compress tool that doesn't compress and lies about it is a brand-destroying bug, especially for the explicit positioning vs. iLovePDF.
- Fix:
  - Replace "low" preset with a **lossless** light-touch operation: `pdf.save({ useObjectStreams: true })` and stream-filter recompression (still pdf-lib only — it doesn't recompress streams). Better: integrate a small lossless-pass library (e.g. re-save with pdfjs + pdf-lib "embed page" trick) OR label the preset as "Lossless re-save" instead of "Low Compression".
  - When the worker computes `bytes.byteLength >= item.size`, surface a **honest** toast (`"This file is already optimally compressed"`) rather than faking success. Track an `unchanged: true` flag on the `ProcessedOutput` and let `CompressView` show an alternate success message + the actual byte comparison.
  - Replace the fabricated estimate in `CompressView` with text such as "Size reduction varies by content." Optionally show actual `input → output` with `formatBytes` once compressed.
  - Add cancellation check **inside** the worker loop (`signal` cannot cross Comlink boundary; either Comlink.proxy an `isAborted` callback or post a message — currently you can only abort by terminating the worker, which is fine, but document that).
- Files affected: `src/services/pdfCompression.worker.ts`, `src/services/pdfCompression.ts` (surface `unchanged` flag), `src/components/tools/CompressView.tsx`, `src/types.ts` (`ProcessedOutput.unchanged?: boolean`).
- Depends on: none.
- Acceptance:
  - For a vector-heavy simple PDF, the "low" preset produces a file smaller or equal to the original (never larger).
  - When compression yields no improvement, the UI shows an honest message rather than "Compression Complete!".
  - The "preview estimate" in `CompressView` either matches actual output or is reworded to non-binding language.
- Testing: Vitest with three fixtures (already-small text PDF, image-heavy PDF, encrypted-or-broken PDF for error path).

---

**T0.7 · P0 · Security/Release · `webContentsDebuggingEnabled` and `allowMixedContent` are enabled**

- Evidence: `capacitor.config.ts:8-9`. Also mirror in `android/app/src/main/assets/capacitor.config.json:6-7`.
- Why: `webContentsDebuggingEnabled: true` on a production release allows anyone with USB access to attach DevTools and read all user PDFs (massive privacy violation). Google Play may flag this in security review. `allowMixedContent: true` defeats HTTPS for any mixed-resource loading (Google Fonts above is the only HTTP fetch — and fonts via HTTPS works fine, so mixed content is unnecessary).
- Fix:
  - Disable both for release: either set false in `capacitor.config.ts` unconditional, OR use the Android `buildType`-conditional pattern (Capacitor doesn't support config variants — best to set false and gate debug via `BuildConfig.DEBUG` in `MainActivity.java` if needed).
  - Re-run `npx cap sync` so the Android `capacitor.config.json` mirror updates.
  - Remove the `allowMixedContent` entry entirely (it's only needed if loading HTTP assets — not the case).
- Files affected: `capacitor.config.ts`, regenerate `android/app/src/main/assets/capacitor.config.json`, optionally `MainActivity.java` for `BuildConfig.DEBUG`-gated enable.
- Depends on: T0.1.
- Acceptance:
  - In a release build, `chrome://inspect` over USB shows no inspectable webview.
  - HTTPS works; no console errors about mixed content.
- Testing: Manual — build, install release APK, plug USB, attempt DevTools.

---

**T0.8 · P0 · Privacy/Offline · Google Fonts fetched from googleapis.com violate "files never leave your device" and break offline first launch**

- Evidence: `index.html:12` and the built `dist/index.html:12` both `<link href="https://fonts.googleapis.com/css2?family=Inter:..." rel="stylesheet">`. Used in `src/styles/base.css:11` (`font-family: 'Inter', sans-serif`) and `:38` (`'Space Grotesk'`) and `:47` (`'JetBrains Mono'` via components.css:799).
- Why:
  1. The marketing copy (HelpView.tsx:31 "All of our tools process your documents entirely locally… your files are never uploaded to any server") is contradicted by an external font request. Even though it's "only fonts", font fetches expose IP + UA +Referer to Google.
  2. First launch on a device with no internet → broken typography (FOUT to system fallback).
  3. Capacitor WebView serves assets from `https://localhost/`; Google Fonts is cross-origin → adds a network dependency and cookieless third-party request.
- Fix: Self-host the fonts. Use `@fontsource/inter`, `@fontsource/space-grotesk`, `@fontsource/jetbrains-mono` (or `fontsource-variable/*`) npm packages, import them in `main.tsx` (CSS produced by fontsource bundles the woff2 with Vite). Update `base.css` to keep the same `font-family` names. Remove the `<link>` from `index.html` and the built manifest will follow.
- Files affected: `index.html`, `src/main.tsx` (import fontsource CSS), `package.json` (3 new deps), `src/styles/base.css` (no change once the family names match).
- Depends on: none.
- Acceptance: Airplane-mode install + first launch renders with correct typography; no outbound requests during startup (verify via Chrome DevTools Network once debugging re-enabled for dev). Privacy policy can honestly say "no third-party requests at runtime."
- Testing: DevTools network panel confirms no `fonts.googleapis.com` requests on cold load.

---

**T0.9 · P0 · OCR offline · Tesseract WASM assets exceed Workbox precache cap**

- Evidence: `vite.config.ts:31` — `maximumFileSizeToCacheInBytes: 3 * 1024 * 1024` (3 MiB). `public/ocr/tesseract-core-simd.wasm` is 3.45 MB, `tesseract-core-simd.wasm.js` is 4.69 MB, `tesseract-core-simd-lstm.wasm.js` is 3.9 MB. `public/ocr/` was also manually copied to the Android assets (`android/app/src/main/assets/public/ocr/`). `services/pdfOcr.ts:12-14` hardcodes `workerPath: '/ocr/worker.min.js'`, `corePath: '/ocr/'`.
- Why: Workbox logs `Unable to cache ... because it exceeds maximumFileSizeToCacheInBytes` and skips them. After PWA install, when offline, OCR fails for any file needing SIMD core or LSTM. Same file lives in Android assets so for Capacitor it's served locally — but only if the app is already installed; on install-from-disk the assets directory is part of APK so fine. Real problem is **PWA install** path (web) — turns offline OCR into a half-broken promise.
- Fix (choose one):
  - **Recommended**: lower the Workbox warning threshold via `workbox.additionalManifestEntries` to *force-precache* the OCR files; bump `maximumFileSizeToCacheInBytes` for the OCR files only via `workbox.globPatterns` and a higher cap specifically for `/ocr/**`. Example:
    ```ts
    workbox: {
      maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      globIgnores: ['**/vendor-*.js'], // if needed
    }
    ```
    Or use `workbox.additionalManifestEntries` to explicitly include the OCR wasm + wasm.js with `revision` hashes.
  - Alternatively, lazy-load tesseract from a CDN with cache-first strategy on the second run (but first offline run still fails). Worse for "privacy" stance.
  - Verify that with the higher cap, Workbox precaches the assets and OCR works fully offline after first install.
- Files affected: `vite.config.ts` only.
- Depends on: none.
- Acceptance: After PWA install and airplane-mode, OCR completes successfully on a fresh scan.
- Testing: Manual — install PWA on Chrome (Android), toggle airplane mode, run Scan → OCR. Confirm no console errors about missing `/ocr/...`.

---

**T0.10 · P0 · Android identity · Inconsistent brand identity and package IDs across Capacitor vs the playstore TWA folder**

- Evidence:
  - `package.json` "name": `"pdf-splitter"`.
  - `capacitor.config.ts:5` `appName: 'Slice PDF Studio'`, `appId: 'com.pdfsplitter.app'`.
  - `android/app/build.gradle:7` `applicationId "com.pdfsplitter.app"`.
  - `android/app/src/main/res/values/strings.xml:3` `app_name = "PDF Splitter"`, `:4` `title_activity_main = "PDF Splitter"`.
  - `playstore/twa-manifest.json:2-3` `packageId: "com.omniscient2002.slicepdf"`, `name: "Slice PDF"`, `host: "slice-pdf-bay.vercel.app"`.
  - `playstore/assetlinks.json.template:6` `package_name: "com.yourcompany.slicepdf"`.
  - `index.html:11` `<title>Slice — Private PDF Tools</title>`, `manifest.webmanifest` `"name": "Slice PDF Studio", "short_name": "Slice Studio"`.
  - `README.md` describes product as "Slice PDF" privacy-first splitter PWA.
- Why: Three different app identities ("PDF Splitter" / "Slice PDF Studio" / "Slice PDF" / "Slice") and two unrelated package IDs (`com.pdfsplitter.app` vs `com.omniscient2002.slicepdf` vs `com.yourcompany.slicepdf`). Play Store technicians, assetlinks, app indexing, and users will be confused. Bubblewrap README is irrelevant because the actual build is Capacitor. Worse, `assetlinks.json` would never match the signing key of the Capacitor APK.
- Fix:
  - Pick one canonical: app display name `"Slice PDF Studio"`, short launcher name `"Slice"`, package id `com.pdfsplitter.app` (or rename to a permanent brand-aligned ID before any release — **the package ID can never change once uploaded to Play**; verify intent now).
  - Update `strings.xml` `app_name` and `title_activity_main` to `Slice PDF Studio` (or `Slice` for the launcher — keep ≤ 12 chars).
  - **Delete `playstore/twa-manifest.json` and `playstore/assetlinks.json.template`** OR replace the README's "TWA handoff" instructions with Capacitor build instructions (keystore + `./gradlew bundleRelease`). Decide which strategy applies.
  - Update `package.json` `"name"` and `manifest.webmanifest`'s `name`/`short_name` accordingly.
  - Update `index.html`'s `<title>` if you want a single brand.
- Files affected: `package.json`, `capacitor.config.ts`, `android/app/src/main/res/values/strings.xml`, `android/app/build.gradle` (only if package ID is finalized — careful), `index.html`, `public/manifest.webmanifest` (via vite.config), `README.md`, `playstore/README.md`, `playstore/twa-manifest.json` (delete or fix) or fix), `playstore/assetlinks.json.template` (delete or fix).
- Depends on: nothing.
- Acceptance: A single source of truth: app label under the Android launcher is `"Slice"`, in-app header says `"Slice."`, Play Store listing name says `"Slice PDF Studio"`, package ID is唯一 across manifest/capacitor/build.gradle. No `yourcompany`/`omniscient2002` left in files.
- Testing: `grep -rE 'pdf-splitter|PDF Splitter|Slice PDF|omniscient2002|yourcompany' --exclude-dir=node_modules` returns only intended occurrences.

---

**T0.11 · P0 · Branded icon & splash · Default Capacitor robot icon and generic splash screen**

- Evidence: `android/app/src/main/res/drawable-v24/ic_launcher_foreground.xml` is the unchanged Capacitor bug-droid foreground. `android/app/src/main/res/drawable/ic_launcher_background.xml` is the unchanged teal grid. `res/values/ic_launcher_background.xml` color is `#FFFFFF`. Splash images in `res/drawable-port-{m,h,x,xx,xxx}hdpi/splash.png` are the capacitor-default splash.
- Why: Play Store reviewers will flag the app as low-effort template; users won't recognize the brand. The marketing claims "compete with Adobe Acrobat / iLovePDF" — generic icon undermines it.
- Fix:
  - Generate a branded adaptive icon foreground (scalable vector or PNG at the required densities). Use the Slice scissors glyph from `lucide-react` (already used as brand).
  - Set `ic_launcher_background.xml` color to `#17181F` (Evening Studio dark) and the foreground vector to `#F3F1EA`-on-brand-color (e.g. scissors in `#FF8178`).
  - Provide `mipmap-{m,h,xh,xxh,xxxh}dpi/ic_launcher.png` + `ic_launcher_round.png` PNGs per Play Store spec (512×512 source ≈ 192×192 playstore).
  - Replace splash PNGs (`drawable-port-*/splash.png`) with a Slice-branded splash on `#17181F` background. Ideally integrated with `androidx.core.splashscreen` so the splash is a vector (`<layer-list>`) instead of bitmaps.
  - Provide Play Store feature graphic (`1024×500.png`) and a 512×512 high-res icon PNG (referenced in `playstore/README.md` as TODO but never produced).
- Files affected: `android/app/src/main/res/drawable-v24/ic_launcher_foreground.xml`, `android/app/src/main/res/drawable/ic_launcher_background.xml`, `android/app/src/main/res/values/ic_launcher_background.xml`, all `res/mipmap-*/ic_launcher*.png`, all `res/drawable-*/splash.png`, optional `res/drawable/splashscreen.xml`. Place deliverable assets in `playstore/feature-graphic.png` and `playstore/icon-512.png`.
- Depends on: T0.10 (brand identity fixed first so naming is consistent).
- Acceptance: After install, the launcher icon shows the Slice scissors glyph in brand palette; splash matches brand; Play Store listing assets exist and are valid PNG with required dimensions.
- Testing: Visual inspection on emulator + 3 device classes (small phone, tall phone, tablet) in both light and dark system themes.

---

**T0.12 · P0 · Camera lifecycle · `getUserMedia` stream is not released on Android lifecycle events**

- Evidence: `BatchScanCompressView.tsx:106-141` initializes `navigator.mediaDevices.getUserMedia` only when `stage === 'CAPTURE'`. Cleanup stops tracks on unmount. **No cleanup on `visibilitychange`, `blur`, or Capacitor `appStateChange`** — when user backgrounds the app or the system suspends the WebView, the camera stays locked. Other apps cannot access the camera. Some OEMs will shut down the stream anyway and leave the `<video>` element showing a stale frame.
- Why: On Android, holding the camera while backgrounded triggers CameraService errors, can crash, and counts against the user's "camera in use" indicator. Likely to attract Play Store policy attention.
- Fix:
  - Listen to `App.addListener('appStateChange', ...)` (Capacitor) for `isActive=false` → `stream.getTracks().forEach(t => t.stop())` and detach from video element; on `isActive=true` re-acquire if still on CAPTURE stage.
  - Listen to `document.addEventListener('visibilitychange', ...)` as a web fallback.
  - Also stop tracks when the user navigates away from the tool mid-capture (the existing unmount cleanup largely covers this, but verify).
  - Verify permission denial does not call `setTool('dashboard')` synchronously inside `initCam` (which could leave `<video>` mounting in a half-rendered state — defer with `setTimeout(0)` or via a `permissionDenied` state).
- Files affected: `src/components/tools/BatchScanCompressView.tsx`.
- Depends on: T1.2 (camera unified strategy).
- Acceptance: Background the app mid-capture → camera LED turns off, other apps can use camera. Foreground re-acquires without manual refresh. Permission-denial path shows a recoverable error UI rather than silently navigating away.
- Testing: Manual on physical device — open Batch Scan, capture one frame, press Home, attempt to open Google Camera (should succeed); return to Slice, camera viewfinder resumes.

---

**T0.13 · P0 · Android back button · Unscheduled back navigation discards files without confirmation**

- Evidence: `src/App.tsx:87-110` syncs URL via `popstate`/`pushState`. Android hardware back triggers `popstate`. The `handlePopState` function clears all workspace state (`files: [], activeId: null, points: {}, results: []`) when navigating **away** from a workspace frame. By contrast the in-app "Back to Tools" button (`Navigation.tsx:7-14`) and the Escape key (`App.tsx:127-135`) **do** call `window.confirm('You have unsaved work…')`. Hardware back silently bypasses that confirmation.
- Why: Users will lose loaded PDFs (and split plans / annotations / staged batch scans) by pressing the Android back button — the most natural action on Android. The confirm prompt for `Escape`/in-app back is bypassed; frustrating and likely 1-star reviews.
- Fix:
  - Unify back behavior: hardware back, Escape, and Back-to-Tools button must all go through a single `confirmLeaveWorkspace()` that returns a Promise<boolean>. Use a styled modal/bottom-sheet (see T1.3) instead of `window.confirm`.
  - In `App.tsx`, intercept the Android back via Capacitor `App.addListener('backButton', ...)` so the WebView's history pop doesn't silently clear state. When on a tool view with files loaded, show the confirmation sheet; if user confirms, exit. When on dashboard with no files, exit app per Android conventions.
  - Treat `popstate` more idempotently — if `isWorkspace` is true and the back was triggered by Android hardware button, restore the URL hash to keep the workspace intact until the user explicitly confirms.
- Files affected: `src/App.tsx`; new `src/components/common/ConfirmDialog.tsx` (see T1.3).
- Depends on: T1.3 (modal/bottom-sheet) — alternatively can use a plain centered dialog initially then upgrade.
- Acceptance: Pressing Android back from a tool view with files loaded shows the styled "Leave with unsaved work?" sheet; pressing Cancel keeps workspace intact; pressing Discard clears the workspace and goes to dashboard.
- Testing: Manual on Android — load Split tool, add PDF, press hardware back → confirm sheet appears, cancel keeps state, confirm clears.

---

### P1 — High

---

**T1.1 · P1 · Design system · Multiple design tokens (`--color-primary`, `--bg-app`, `--danger`, `--font-mono`, etc.) are referenced but undefined**

- Evidence:
  - `--color-primary` referenced in 6 CSS files (`components.css:641,666,732`, `tools.css:106,179,274`) with hardcoded indigo fallback `#6366f1`. The actual token is `--color-accent`. Every focusable interactive element has an invalid indigo focus ring instead of design-system color.
  - `ErrorBoundary.tsx:33-47` uses `--bg-app`, `--bg-danger-subtle`, `--danger`, `--bg-card`, `--text-tertiary`, `--font-mono` — **none** are defined in `tokens.css`. The error screen (the one users see on a hard crash) renders with broken/empty backgrounds and inherited text color.
  - `BatchScanCompressView.tsx:286` uses `var(--accent-primary, #fff)` — `--accent-primary` undefined.
- Why: The error boundary is the worst-case recovery screen. Visual failure on top of a code crash compounds negative UX. Focus rings should match the brand.
- Fix:
  - Add to `tokens.css`: `--color-primary: var(--color-accent)` (alias for legacy refs), `--font-mono: 'JetBrains Mono', monospace`, `--bg-app: var(--bg-base)`, `--bg-card: var(--bg-surface)`, `--danger: var(--color-danger)`, `--bg-danger-subtle: rgba(255,129,120,0.12)`, `--text-tertiary: var(--text-muted)`, `--accent-primary: var(--color-accent)`.
  - Then either keep alias references or clean them up to use canonical names. Document token names in a Section 14 design-system task.
  - Visually verify ErrorBoundary renders correctly: trigger via DevTools "Throw error" — or temporarily replace a tool view's `export` with `throw`.
- Files affected: `src/styles/tokens.css`, `src/components/ErrorBoundary.tsx` (optionally use canonical tokens directly).
- Depends on: none.
- Acceptance: `:focus-visible` rings render with the brand accent on all interactive elements across light/dark themes. ErrorBoundary renders with readable card, danger-tinted icon background, monospace stack trace.
- Testing: Visual on dark and light theme. Use Playwright to assert focus outline color via `getComputedStyle`.

---

**T1.2 · P1 · Camera strategy · Two divergent camera implementations (native DocumentScanner vs raw `getUserMedia`)**

- Evidence:
  - `ScanOcrView.tsx:20-55` uses `@capgo/capacitor-document-scanner` `DocumentScanner.scanDocument(...)` — native Android camera with crop/edge detection. Permission checked via `CapacitorCamera.checkPermissions` only when `Capacitor.isNativePlatform()` is true.
  - `BatchScanCompressView.tsx:106-141` uses raw `navigator.mediaDevices.getUserMedia({video: { facingMode: 'environment' }})` inside a custom React-driven shutter UI. Tries Capacitor Camera permissions first on native, but the actual capture uses the WebView UA. Permission flow split between Capacitor's `requestPermissions` and the WebView's own permission request callback.
  - On Android WebView, `getUserMedia` requires `WebChromeClient.onPermissionRequest` grant — Capacitor's `BridgeActivity` enables this, but it's still flakier than the native document scanner. Lifecycle issues (T0.12) compound.
- Why: Inconsistent feature availability, double handling of the camera, hard-to-maintain camera permission paths, Android WebView lifecycle crashes. Different buttons (`Open Camera` vs `Batch Scan`) cause user confusion.
- Fix:
  - **Unify around the native `DocumentScanner`** for capture on Android (its quality is also better — auto-crop, edge detection, grayscale). For batch scanning, call `DocumentScanner.scanDocument` with `maxNumDocuments: 24` already in ScanOcrView; reuse same flow in BatchScanCompressView with multi-document capture to gather all pages, then go through the staging/compression/rename workflow.
  - For web (PWA), keep `getUserMedia`-based custom UI as fallback (or use `<input type="file" capture="environment" accept="image/*">` which is more reliable on mobile web).
  - Extract a `useDocumentScanner` hook that encapsulates: permission request (with permanent-denial handling — see T1.4), the scan call, error/cancel tracking, and cleanup.
  - Remove the duplication of `CapacitorCamera.checkPermissions` / `requestPermissions` boilerplate across both views — centralize.
- Files affected: new `src/hooks/useDocumentScanner.ts` (or `src/services/camera.ts`), `src/components/tools/ScanOcrView.tsx`, `src/components/tools/BatchScanCompressView.tsx`.
- Depends on: T1.4 (permission denial flow).
- Acceptance: Both Scan pathways cross through a single hook. Native Android uses document scanner in both; web uses `getUserMedia` or input capture. No `navigator.mediaDevices.getUserMedia` calls in the native build path. No double permission requests.
- Testing: Manual on Android — open both Scan tools; verify native document scanner UI launches (not raw WebView camera). On web — verify `getUserMedia` works and on permission denial the UI prompts properly.

---

**T1.3 · P1 · Modal/Bottom-sheet system · `window.confirm` and `window.alert` render unstyled browser dialogs**

- Evidence:
  - `Navigation.tsx:8-13` `window.confirm('You have unsaved work…')` on Back-to-Tools click.
  - `Navigation.tsx:19` `window.confirm` on brand click.
  - `App.tsx:130` `window.confirm` on Escape.
- Why:
  1. Browser dialogs in WebView are visually jarring, look like an error popup, and provide no theming — undermines the "polished Android app" mandate.
  2. Their buttons cannot be themed (light theme users still see dark-blue system dialogs), text isn't selectable, and they don't accept Android back behavior cleanly.
  3. They convey no information hierarchy (e.g. "Discard files" vs "Cancel" are equal-weight `OK`/`Cancel`).
- Fix:
  - Build a shared `<Modal>`/`<BottomSheet>` component (`src/components/common/Modal.tsx`) that:
    - Renders as a centered dialog on desktop (`min-width: 1024px`) and as a slide-up bottom sheet on mobile (`max-width: 1023px`).
    - Trap focus while open, restore focus on close, support Escape, support hardware Back (via T0.13 hook).
    - Has primary/danger/secondary action variants matching the design tokens.
  - Build `<ConfirmDialog>` on top: `{ title, message, confirmLabel, cancelLabel, danger? }`.
  - Replace all `window.confirm` and `window.alert` call-sites (verify no `window.alert` exists; current search shows only `window.confirm` and the `window.open` addressed by T0.3).
  - Match Material-3-style modal motion (framer-motion variants, already in use).
- Files affected: new `src/components/common/Modal.tsx`, new `src/components/common/ConfirmDialog.tsx`, `src/App.tsx`, `src/components/Navigation.tsx`, `src/store.ts` (optional: a confirm-state slice for imperative use), `src/styles/components.css` (modal styles).
- Depends on: T1.1 (tokens fixed). Used by T0.13.
- Acceptance:
  - Triggered confirms show as a styled bottom sheet on mobile and a centered modal on desktop.
  - Escape, Android back, and tapping scrim all cancel the action.
  - No remaining `window.confirm` / `window.alert` anywhere in `src/` (grep returns none).
- Testing: Playwright e2e confirming dialogs are visible, focus is trapped, pressing Escape closes. Manual on Android back button.

---

**T1.4 · P1 · Permissions · Permanent denial and "Open Settings" affordance missing for Camera**

- Evidence:
  - `ScanOcrView.tsx:23-31` checks `check.camera !== 'granted'`, requests once. If denied permanently still says `"Camera permission is required. Please enable it in Settings."` via toast but offers no deep-link to settings.
  - `BatchScanCompressView.tsx:110-121` same, plus eagerly calls `setTool('dashboard')` which forcibly exits the tool — disruptive.
  - AndroidManifest.xml declares `<uses-permission CAMERA>`, `<uses-feature camera autofocus>` etc. but does not gate flow when device lacks camera entirely.
- Why: Users who hit "Don't ask again" can never recover from inside the app; the toast telling them to go to Settings is not actionable. The destructive back-navigation leaves them disoriented.
- Fix:
  - Use `CapacitorCamera.checkPermissions()` to detect `'denied'` (permanently denied on Android returns `'denied'` or `'prompt'`-with-blocked-permanently depending on plugin version — VERIFY based on `@capacitor/camera` 8.x). On `'denied'` show a styled modal/bottom-sheet:
    - Title "Camera access required"
    - Description
    - Buttons: "Open Settings" (deeplinks to `package:com.pdfsplitter.app` settings via `App.openUrl({ url: 'android.settings.APPLICATION_DETAILS_SETTINGS' ...})` or `@capacitor/app` companion), "Cancel" (returns to the tool without forced navigation).
  - Listen to `appStateChange` — if permissions were granted in Settings, retry automatically when user returns.
  - When the device truly lacks a camera (use `Camera.checkPermissions` returns `'denied'` permanently OR `navigator.mediaDevices` is undefined), show an empty-state explaining no camera is available and offer file-upload fallback.
  - Centralize in `useDocumentScanner` hook (T1.2).
- Files affected: same as T1.2; new deeplink helper (Capacitor `App.openUrl`).
- Depends on: T1.2, T1.3 (use modal).
- Acceptance: Deny once → styled modal with "Open Settings". Deny permanently → same modal "Open Settings" still works. Grant in Settings → app auto-resumes scan on resume. Device without camera → empty state with "use a file" alternative.
- Testing: Manual — deny in dialog, deny permanently, verify modal; visit Settings, toggle permission, return, verify scan resumes.

---

**T1.5 · P1 · Android permissions · Audit Manifest for unused / incorrectly scoped permissions**

- Evidence (`AndroidManifest.xml:38-46`):
  ```xml
  <uses-permission android:name="android.permission.INTERNET" />
  <uses-permission android:name="android.permission.CAMERA" />
  <uses-feature android:name="android.hardware.camera" android:required="false" />
  <uses-feature android:name="android.hardware.camera.autofocus" android:required="false" />
  <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />
  <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />
  <uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />
  <uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />
  ```
- Why:
  - `READ_MEDIA_IMAGES` & `READ_MEDIA_VIDEO` are unused — the app uses `react-dropzone` (browser file input) and `DocumentScanner` (native). Picker-on-Android normally goes via the SAF or camera, neither needs media-image/video permission.
  - `WRITE_EXTERNAL_STORAGE` scoped to `maxSdkVersion=28` is fine for older Android but is functionally unneeded because we're using Filesystem + Share (see T0.2). Drop it once T0.2 lands.
  - `READ_EXTERNAL_STORAGE maxSdkVersion=32` likewise unneeded once the only file ingests are via browser input + document scanner.
  - No `POST_NOTIFICATIONS` is OK because we don't post notifications.
  - `READ_MEDIA_VISIBILITY` doesn't exist; ignore.
  - The `<intent-filter>` for opening PDF files from the System Files app or "Open with Slice" is missing. Without it, users cannot long-press a PDF and "Send to Slice" or "Open in Slice" — a major functional gap vs. Adobe/iLovePDF. Optionally add later (see T2.6).
- Fix:
  - Remove `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE` after T0.2 confirmed working (verify Play Store won't complain). Keep only `INTERNET` and `CAMERA` (and `<uses-feature camera>`).
  - Appendix: Add `POST_NOTIFICATIONS` only if you plan to surface downloads complete notifications (recommended for long-running PDF operations) — optional.
- Files affected: `android/app/src/main/AndroidManifest.xml`.
- Depends on: T0.2 (so removal can be verified to not break any file flow), T1.2, T1.4.
- Acceptance: Manifest contains only `INTERNET` and `CAMERA`. Data-safety review passes. App behavior unaffected.
- Testing: Manual — all upload/download/scan flows still work on API 28 and 35.

---

**T1.6 · P1 · Memory · 100 MB per-file limit reads entire file into memory — OOM on entry-level Android**

- Evidence: `Upload.tsx:39-53` caps files at 100 MB but reads the entire `file.arrayBuffer()` and stores it as `PdfFile.bytes` plus persists pdfjs's `PDFDocumentProxy` in a WeakMap (`PagePreview.tsx:8-18`). For a 100 MB PDF, pdfjs working memory for rendering can hit 300+ MB. On Android WebView low-end devices (~256 MB app heap) this is an instant `OutOfMemoryError`.
- Why: "It crashes when I add my 80 MB textbook" → instant 1-star reviews. The marketing of "competes with Adobe/iLovePDF" requires handling large PDFs.
- Fix:
  1. Lower the per-file limit to a reasonable Android-safe value (e.g. 25 MB on native Android via `Capacitor.getDeviceType()` or `navigator.deviceMemory`). Document the limit clearly in the UI ("Up to 25 MB per file on this device").
  2. For larger files (web only initially), use **streaming PDF processing** where possible: pdfjs supports `getDocument({ data: ArrayBuffer })` but a future improvement is to pass `data: { url: File }` to allow pdfjs to use range requests.
  3. Add a streaming "render individual page on demand" path (already done by PagePreview's IntersectionObserver — but the initial `file.arrayBuffer()` is the bottleneck). Re-evaluate using `pdfjs.getDocument({ url: file })` to defer full load.
  4. After processing, explicitly call `forgetPreview(file)` and `pdf.cleanup()` to release memory sooner. `forgetPreview` exists but only called on `remove`/`startOver`. Add an automatic cleanup when the user navigates away from a tool.
- Files affected: `src/components/Upload.tsx`, `src/store.ts` (could expose `clearBytes(id)`), `src/services/fileHelpers.ts` (`readPdfFromBytes`-streaming variant), `src/PagePreview.tsx` (consider passing File to pdfjs for streaming).
- Depends on: none (kind of independent — but informs T0.5).
- Acceptance: 30 MB PDF loads on a low-end Android with 256 MB heap without crash. 80 MB PDF on web renders within 30 s. Memory graph in Android Studio Profiler doesn't exceed the heap.
- Testing: Android Studio Profiler against `redmi-go-classic`-equivalent emulator (1 GB RAM). Long-press via `adb shell am dumpheap` optional. Visual smoke test on 30 MB / 80 MB PDFs.

---

**T1.7 · P1 · Loading states · No aria-live regions for processing / progress toasts; loading states missing for empty-input paths**

- Evidence:
  - `ToolFooter.tsx` shows `isWorking` with a spinner but has no `aria-busy` or `role="status"`. Screen reader users have no idea processing is happening.
  - `Upload.tsx` shows `loading` state via spinner + "Reading files…" but no `aria-live` announcement.
  - `PagePreview.tsx` skeleton has `aria-label="Loading page preview"` but the container is not `aria-live` so the transition from loading to ready is silent.
- Why: WCAG 4.1.3 (Status Messages) requires programmatic status updates. Blind users cannot reliably operate the OCR/compression flows.
- Fix:
  - Add a shared `<StatusLive>` component: a visually-hidden `aria-live="polite"` for non-critical and `aria-live="assertive"` for errors.
  - Decorate `ToolFooter` processing button with `aria-busy={isWorking}`.
  - On tool `processX()`, push the progress percentage to the live region.
  - On error toasts, ensure they announce via sonner's existing accessibility — sonner does provide `role="status"` on toast root; verify.
- Files affected: new `src/components/common/StatusLive.tsx`; `src/components/common/ToolFooter.tsx`; each tool view's `processX` function; `src/components/Upload.tsx`.
- Depends on: T1.1.
- Acceptance: TalkBack/Voice Assistant announces "Splitting 45%" continuously during processing. Errors are announced assertively.
- Testing: Android Accessibility Scanner + manual TalkBack.

---

**T1.8 · P1 · SignView canvas · Touch drawing not `preventDefault`-ed — page scrolls while signing**

- Evidence: `SignView.tsx:32-59` listens to `onTouchStart/Move/End` but does not call `e.preventDefault()` on touch events. The element has `touchAction: 'none'` in inline style (`SignView.tsx:202`) — this *should* prevent scrolling on the canvas itself, but if the user drags starting on the canvas and continues beyond it, the page may still scroll. Also `startDrawing` doesn't clear previous context settings — the `ctx.lineWidth/strokeStyle` are set once in the `ref` callback (`SignView.tsx:210-220`) but never re-asserted; on canvas resize or device rotation, settings reset.
- Why: Drawing signatures on Android may cause scroll-capture race conditions, especially when the canvas is small.
- Fix:
  - Verify `touch-action: none` is sufficient by testing on Android 14+ (Chromium WebView now respects it cross-OS).
  - In `startDrawing`, set `ctx.lineWidth`, `ctx.strokeStyle`, `ctx.lineCap`, `ctx.lineJoin` each time (defensive against resize/rotation).
  - Handle `OrientationEvent` or window resize to preserve the canvas content across config change — or explicitly clear with toast "Signature cleared due to rotation" since canvas is reset on re-render.
- Files affected: `src/components/tools/SignView.tsx`.
- Depends on: none.
- Acceptance: Drawing a signature while the page is scrollable on Android does not scroll the page. Rotating the device alerts the user that the signature was cleared.
- Testing: Manual on Android — open Sign, start drawing, attempt to drag beyond canvas — page does not scroll.

---

**T1.9 · P1 · Annotation history · `JSON.stringify` deep-compare for history dedup is slow and likely buggy**

- Evidence:
  - `OrganizeView.tsx:71-83` `setPagesWithHistory` does `JSON.stringify(prev) === JSON.stringify(next)` to dedup. With many pages, this becomes O(n) per change.
  - Same in `EditAnnotateView.tsx:30-43` for annotations.
  - `setHistory(h => { const newHistory = h.slice(0, historyIndex + 1); newHistory.push(prev); return newHistory })` inside the `setPages(prev => ...)` updater — **nested state updates** call both setters; React batches them but the logic uses `historyIndex` captured in the closure which may be **one-step stale** because `setHistoryIndex` hasn't run yet. Reports of "undo skipped a step" possible.
- Why: Performance degradation as user makes many edits + edge-case undo bugs. Makes products feel unreliable.
- Fix:
  - Use `useReducer` instead of three `useState` calls plus manual history.
  - OR keep useState but compute history in a single updater: `setPagesWithHistory` should accept `(next, historySnapshot)` and atomically update both `pages`, `history`, `historyIndex` via one batched update using `useReducer`.
  - Drop the `JSON.stringify` dedup in favor of comparing `next.length !== prev.length || next.some((p,i)=>p.id !== prev[i].id || p.rotation !== prev[i].rotation)`.
- Files affected: `src/components/tools/OrganizeView.tsx`, `src/components/tools/EditAnnotateView.tsx`.
- Depends on: none.
- Acceptance: Making 200 page reorder/rotate/duplicate operations is responsive; Undo steps back exactly one logical action each time regardless of how quickly the user acted.
- Testing: Vitest unit tests for the reducer; Playwright e2e hot-key heavy undo.

---

**T1.10 · P1 · Toast configuration · 2500ms duration too short on Android; toasts can hide behind system UI**

- Evidence: `main.tsx:14` `<Toaster duration={2500} />`. Sonner default position is `bottom-right` → may sit behind system gesture bar on Android 10+ edge-to-edge. No `position` prop means default.
- Why: Errors showing for 2.5s then disappearing is too brief for accessibility on Android. On bottom-edge-to-edge devices, toasts may be cut.
- Fix:
  - Set `duration={4000}` for errors / `3000` for success.
  - Add `position="top-center"` (avoids bottom gesture bar conflict and matches Android snackbar-vs-toast-from-bottom — there's no perfect match, but top-center avoids clipping).
  - Add `style={{ paddingBottom: env(safe-area-inset-bottom) }}` via CSS class to push toasts above the home indicator if at bottom; or use Sonner's `style` with `inset` payload.
- Files affected: `src/main.tsx`.
- Depends on: T1.1.
- Acceptance: Errors are visible for 4s and never clipped by the system gesture bar.
- Testing: Visual on Pixel-style device in gesture navigation.

---

**T1.11 · P1 · Dashboard layout · Stale bottom padding reserves space for a footer that doesn't render on dashboard**

- Evidence: `dashboard.css:5` `padding: 120px 5% 100px` retains `100px` bottom padding even though `ToolFooter` is not rendered on `dashboard` view (only inside tool views). On mobile, dashboard has 100 px of dead space.
- Why: Wastes precious mobile vertical space and pushes the tool grid down.
- Fix: Use `padding-bottom: calc(var(--space-12) + env(safe-area-inset-bottom, 0px))` for the dashboard view (no footer there) → tighter, still safe-area respected.
- Files affected: `src/styles/dashboard.css`.
- Depends on: none.
- Acceptance: Dashboard on a small phone shows the bottom of the tool grid flush with system nav bar with safe-area spacing; no stale gap.
- Testing: Visual on 5.5" 1080p device.

---

**T1.12 · P1 · Safe-area in landscape · No horizontal safe-area spacing for notch**

- Evidence: Only 3 `env(safe-area-inset-*)` usages exist (`navigation.css:16`, `tools.css:462`, `components.css:326`) — all **vertical**, all in mobile-only contexts. None handle horizontal safe-area. The dashboard and workspaces use `padding: 0 5%` which scales somewhat but a left-edge device in landscape (e.g. Pixel tablet with camera on the left bezel) doesn't get safe-area at the left/right content edges.
- Why: Content can be partially obscured behind the notch in landscape on tablets and modern phones.
- Fix: Wrap workspaces and dashboard in horizontal safe-area padding: `padding-inline: calc(5% + env(safe-area-inset-left)) calc(5% + env(safe-area-inset-right))`. The CSS already uses `viewport-fit=cover` in `index.html:5`.
- Files affected: `src/styles/dashboard.css`, `src/styles/layout.css`, `src/styles/components.css`.
- Depends on: none.
- Acceptance: On a Pixel tablet landscape, no content overlaps the front camera area. Status and gesture insets respected.
- Testing: Visual on landscape tablet & landscape phone with notch.

---

**T1.13 · P1 · OCR language hardcoded to `'eng'` despite `performOcr` accepting a `language` arg**

- Evidence: `ScanOcrView.tsx:65` calls `performOcr(pages, 'eng', ...)`. The `performOcr` signature accepts any language string. No UI to switch language.
- Why: A "PDF Super Suite competing with Adobe/iLovePDF" should support multilingual OCR.
- Fix:
  - Add a `<Select>` or modal language picker. Tesseract.js supports `'eng'`, `'spa'`, `'fra'`, `'deu'`, `'chi_sim'`, etc. Each language needs its own trained data.
  - Currently `corePath: '/ocr/'` and the wasm files are bundled, but **trained language data is NOT bundled** — Tesseract fetches from CDN. This breaks offline and contradicts privacy claim.
  - Bundle the desired language data into `public/ocr/` (similar to wasm). Then `createWorker(language, 1, { langPath: '/ocr/' })`.
  - This is a significant task because each language gzips to ~10 MB; the pragmatic scope is to ship 2-3 commonly-used languages and offer "download more" later. At minimum, make the UI aware of the current language; offline still works for `'eng'` once bundled.
- Files affected: `src/services/pdfOcr.ts`, `src/components/tools/ScanOcrView.tsx`. New task to bundle `eng.traineddata` (and others optionally).
- Depends on: T0.9 (offline OCR).
- Acceptance: User can choose between English + at least 2 additional languages; OCR works offline with chosen language.
- Testing: Manual — switch language, scan non-English document, verify extracted text.

---

### P2 — Medium

---

**T2.1 · P2 · Design system · Centralize shared primitives (`Button`, `Input`, `Card`, `Dialog`) and component-level styling**

- Evidence: ~30 inline `style={{ ... }}` blocks across tool views re-implement the same patterns (flex, gap, padding tokens). The `.primary`/`.secondary`/`.card`/`.input` classes exist as utility classes but no React components encapsulate them. Variants like `danger`, `compact`, `icon-only` and the long-tail of `style={{ width: '100%', justifyContent: 'center' }}` are copy/paste. `EmptyState`, `SuccessScreen`, `ToolFooter`, `SegmentedControl` are good shared components; `PagePreview`, `Queue`, `Editor`, `Viewer`, `Modal` would benefit.
- Why: Today changing a button height requires editing multiple files; tomorrow's design iteration will diverge. Plus tsc/tsx consistency matters.
- Fix:
  - Add `src/components/ui/Button.tsx` with `variant: 'primary' | 'secondary' | 'danger' | 'ghost'`, `size: 'sm' | 'md' | 'lg'`, `compact` boolean, `fullWidth`. Replace `className="primary"`, `className="secondary"` with `<Button variant="primary">`.
  - Add `Input.tsx`, `Card.tsx`, `IconButton.tsx` analogously. Do **incremental migration** of one tool view per commit (rewrite its button usages).
  - Migrate `EysOff`/`Eye` pattern out of `ProtectView.tsx:104-111` into `<Input type="password" revealToggle />`.
  - Document tokens (spacing, radius, color) in a `src/styles/README.md` so other contributors follow the pattern.
  - Note: T1.1 fixes the missing tokens first; this task builds components on those tokens.
- Files affected: new `src/components/ui/*` (several files), incremental edits to all view files.
- Depends on: T1.1.
- Acceptance:
  - `<Button>` available; ≥3 views migrated as proof.
  - All future visuals are produced from the same primitives.
  - `npm run check` passes.
  - No inline `style={{}}` for buttons in migrated views.
- Testing: Storybook (optional) or Playwright visual snapshots pre/post.

---

**T2.2 · P2 · WCAG contrast · `--text-muted` fails AA contrast in light theme**

- Evidence: `tokens.css:119` `--text-muted: #A3A5B0` on `--bg-base: #F7F5EF` (#F7F5EF). Ratio ~2.6:1, fails WCAG AA 4.5:1 for normal text. Used in `.fileSelect small` (`components.css:84`), `hint` (`components.css:766`), `viewerTop.pageCount` (`components.css:217`), `text-orange` etc. on light backgrounds.
- Why: Visible metadata (e.g. `"2 pages · 1.2 MB"`) is too low-contrast on the light theme. Accessibility lawsuit risk + 1-star from low-vision users.
- Fix: Bump `--text-muted` to a darker value e.g. `#6C6B68` (already used as `--text-secondary` — fine) → set `--text-muted: #8a8a85`? That's still ~3:1. Try `#767672` → ~4.4:1 close but still below. True AA needs `#6c6b68` which collides with `--text-secondary`. Recommend a single darker `--text-muted: #6C6B68` in light theme and rename `--text-secondary` to `--text-tertiary` semantically; OR darken to `#5F5F5B` for AA. Audit each usage to ensure prominence hierarchy preserved.
- Files affected: `src/styles/tokens.css`.
- Depends on: T1.1.
- Acceptance: All text ≥ 4.5:1 contrast against its background in both themes. Verified via automated tool (axe / Lighthouse Accessibility).
- Testing: Lighthouse Accessibility 100 on home + a tool view.

---

**T2.3 · P2 · Theme detection · Honor `prefers-color-scheme` for default theme**

- Evidence: `store.ts:60-69` `getInitialTheme` reads `localStorage['theme']`, else defaults to `'dark'`. No `matchMedia('(prefers-color-scheme: light)')` consult. Light-theme OS users get dark by default.
- Why: Familiarity violation for light-theme users.
- Fix: `getInitialTheme` consults `matchMedia('(prefers-color-scheme: light)').matches` first; falls back to `'dark'` if no support. Once user toggles, persist override.
- Files affected: `src/store.ts`.
- Depends on: none.
- Acceptance: Light-mode OS user gets light theme on first launch; OS dark-mode user gets dark.
- Testing: Toggle OS theme in emulator → first launch matches.

---

**T2.4 · P2 · PWA manifest · SVG icons prevent Play Store PWA install; theme_color mismatch between meta and manifest**

- Evidence:
  - `manifest.webmanifest` ships only SVG icons (`icon-192.svg`, `icon-512.svg`). Google Play/PWA install on Android Chrome **requires PNG** icons in `192` and `512` sizes. Bubblewrap also requires PNG.
  - `index.html:6` `theme-color` is `#000000`. `manifest.webmanifest` `theme_color: '#0f0f11'`. Inconsistent → user's status bar gets one color from meta, PWA splash takes the other.
  - Light theme users get dark `theme_color` regardless. Consider `media` query media `(prefers-color-scheme: light)` for the meta tag.
- Why: PWA install prompt fails on Android Chrome when icons are SVG only.
- Fix:
  - Generate `public/icon-192.png` and `public/icon-512.png` (opaque PNGs). Add them to manifest's `icons` array with `type: "image/png"` and `purpose: "any maskable"` (the latter needs a separate maskable variant with safe-zone padding).
  - Make `index.html`'s `<meta name="theme-color">` use `#0f0f11` consistent with manifest, and add a second `<meta name="theme-color" media="(prefers-color-scheme: light)" content="#F7F5EF">`.
- Files affected: `vite.config.ts` (manifest.icons), `index.html` (additional meta), new PNG files in `public/`.
- Depends on: T0.10 (branding).
- Acceptance: PWA install prompt appears on Chrome Android; installed app has correct status bar color in both themes; bubblewrap validates manifest.
- Testing: `npx bubblewrap validate` (or equivalent Lighthouse PWA audit).

---

**T2.5 · P2 · Drag-and-drop touch slop · 5 px activation distance too small for Android touch slop (~8 dp)**

- Evidence: `useDndSensors.ts:5-6` `PointerSensor` and `TouchSensor` both set `activationConstraint: { distance: 5 }`. Android's touch slop is typically 8 dp.
- Why: Tap vs. drag ambiguity — accidental reorders when user means to tap the file to activate.
- Fix: Set distance to 8 or 10 px. Better, use `delay: 100, tolerance: 8` for `TouchSensor` to require deliberate intent.
- Files affected: `src/hooks/useDndSensors.ts`.
- Depends on: none.
- Acceptance: Tapping a row to select it doesn't occasionally trigger drag.
- Testing: Manual on Android — tap rows in Queue and Merge; ensure no false drag.

---

**T2.6 · P2 · Open-with intent (optional) · Add intent-filter so Android shares a PDF into Slice (and back-out to other PDF apps once T0.2 ships)**

- Evidence: `AndroidManifest.xml:19-25` only has the MAIN/LAUNCHER intent filter. No `VIEW`/`SEND` filter for PDFs. Users can't "Open with Slice" from Files/Gmail/Drive.
- Why: This is a major iLovePDF/Adobe parity feature missed entirely.
- Fix:
  - Add `<intent-filter>` for `android.intent.action.SEND` with `mimeType="application/pdf"` — passes the PDF Uri into Slice as initial payload. Handle in `MainActivity`'s `onNewIntent`/`onCreate` and forward into the WebView via `BridgeActivity`'s `onIntent` hook (Capacitor 8 supports `App.addListener('appUrlOpen')`).
  - Optionally extend to `VIEW` filter (open file from file picker directly).
  - When a PDF arrives via intent, route to Split tool with the file pre-loaded into the Queue.
- Files affected: `android/app/src/main/AndroidManifest.xml` (add intent filters), `MainActivity.java` (process intent if Capacitor doesn't auto-handle), `src/App.tsx` (handle `appUrlOpen` Capacitor event to load the received file).
- Depends on: T0.2 (so download-and-open works). T1.5 (manifest cleanup).
- Acceptance: Long-press a PDF in Files → "Share → Slice" → Slice opens with the file in Queue.
- Testing: Manual on Android — share from Files, Gmail, Drive.

---

**T2.7 · P2 · Console output · Strip `console.log`/`console.error` from production builds**

- Evidence: 25 `console.error`/`console.log`/`console.warn` across the source (`grep` summary above). They expose internal error messages to anyone running `adb logcat` against the WebView.
- Why: Privacy posture — log lines may contain user info (filenames), stack traces leak internal structure. Also extra verbose logs in `logcat` look unprofessional on user devices.
- Fix: Add `vite-plugin` (e.g. `vite-plugin-purge-icons` or just `terser.formatOutput={ comments:false }` plus `drop_console: true` in build). Vite uses esbuild; use `esbuild.logLevelOverride` or a small `define: { 'console.log': 'noop' }`. Configure in `vite.config.ts` only for production builds. Keep `console.warn` for genuine warnings or strip all `console.*` and rely on a thin `logger` that's no-op in prod.
- Files affected: `vite.config.ts`.
- Depends on: none.
- Acceptance: `grep console dist/assets/*.js` returns no meaningful matches.
- Testing: Quick grep on built bundle.

---

**T2.8 · P2 · Build/release · Add release signing config and bundle (AAB) build**

- Evidence: `android/app/build.gradle:19-24` `buildTypes.release` lacks `signingConfig`. `minifyEnabled false` skips R8. No `signingConfigs` block anywhere.
- Why: Play Store requires an `.aab` signed with a release keystore. Without `signingConfig.release`, `./gradlew bundleRelease` produces an unsigned bundle that Play Console rejects.
- Fix:
  - Add `signingConfigs.release` reading keystore path/password from `keystore.properties` (gitignored — already covered by root `.gitignore` for `*.keystore`/`*.jks`).
  - Wire `buildTypes.release.signingConfig = signingConfigs.release`.
  - Enable `minifyEnabled true` + `shrinkResources true` + extensible ProGuard rules (keep `com.getcapacitor.*`; keep plugin classes; see proguard-rules.pro — uncomment `SourceFile,LineNumberTable`). Reduces APK/AAB size meaningfully.
  - Document the keystore setup in `playstore/README.md` (new cap-friendly instructions instead of the bubblewrap TWA docs).
- Files affected: `android/app/build.gradle`, `android/app/proguard-rules.pro`, `playstore/README.md`.
- Depends on: T0.10.
- Acceptance: `./gradlew bundleRelease` produces a signed `.aab`; Play Console internal-track upload succeeds.
- Testing: Manual — produce bundle, upload to internal track.

---

**T2.9 · P2 · UI consistency · Mobile footer shadows may overlap content; dashboard's transparent desktop header can overlap content under certain toolbars**

- Evidence: On desktop, `header.main-header` is `position: absolute` (`navigation.css:26`) and `mainContent` doesn't apply `padding-top: 80px` itself — the `.dashboard-container` does (`120px 5% 100px`); tool workspaces apply own top padding through `workspace*` classes. If a new tool view doesn't include sufficient `padding-top`, content hides under the absolute header.
- Why: Subtle bug — easy to miss in a new tool.
- Fix: Move the absolute-header offset into `.mainContent { padding-top: 80px; }` for desktop so all tools inherit it uniformly; remove from individual workspaces (or keep as safety margin). On mobile (`< 768px`) header is `position: relative` so doesn't overlap; no padding needed.
- Files affected: `src/styles/layout.css`, `src/styles/navigation.css`, `src/styles/dashboard.css`.
- Depends on: none.
- Acceptance: A new tool view with no top padding of its own doesn't hide under the desktop header. All existing tools unchanged visually.
- Testing: Add a new minimal tool route as a smoke test (in dev) — content visible under header.

---

**T2.10 · P2 · OCR worker error path · `try/finally { worker.terminate() }` doesn't surface Tesseract initialization errors; `ret.data.words` may be empty on v7**

- Evidence: `pdfOcr.ts:23-58` `try { ... } finally { await worker.terminate() }`. If `createWorker` rejects (e.g. language data missing), the toast shows `Failed to generate PDF: ...` but the user's pages are still in-memory state. `(ret.data as any).words` — older Tesseract 5 didn't always populate `.words` on the default `recognize` call; needs `{ blocks: ... }` output mode. With Tesseract 7 (current dep), verify.
- Why: OCR could succeed at image-embedding silently and produce a PDF *without* an invisible text layer — making the "searchable PDF" promise false.
- Fix:
  - Verify `worker.recognize(imageData, {}, { output: { words: true } })` (or correct v7 syntax) returns `words` consistently.
  - If `words` is missing, fall back to `ret.data.text` and embed full page text spanning the page.
  - Surface init errors with actionable toasts: "Could not load OCR language models. Check your connection." (offline + missing lang = bubble-wrap better message).
  - Cleanup happens regardless but the React state isn't reset on init error — at minimum, `setWorking(false)` and `setProgressMsg('')` should run on catch. Currently `try/finally` runs the `setWorking/setProgressMsg` only via process completion (at line 78-80 in component, not service). That's fine.
- Files affected: `src/services/pdfOcr.ts`, `src/components/tools/ScanOcrView.tsx`.
- Depends on: T0.9 (offline lang data), T1.13 (language picker).
- Acceptance: OCR always produces a PDF with a searchable text layer (test by selecting text in a PDF reader). Init failures show actionable error.
- Testing: Manual — scan an English page, open output in Adobe Reader, try selecting text.

---

**T2.11 · P2 · Crypto polyfill is dead code · Remove or document**

- Evidence: `main.tsx:21-40` defines `window.crypto.randomUUID` polyfill + `getRandomValues` fallback. Modern Android WebView (Chromium 92+) ships `crypto.randomUUID` natively.
- Why: Dead code; could lull a developer into thinking it's necessary.
- Fix: Remove the block (verify TypeScript `<reference lib="dom">` includes `crypto.randomUUID` cosigners). Keep the surrounding `try/catch` empty if needed.
- Files affected: `src/main.tsx`.
- Depends on: none.
- Acceptance: `npm run check` passes; no `getRandomValues`/`randomUUID` polyfill in source.
- Testing: Verify `crypto.randomUUID` works in `ScanOcrView` located tests.

---

### P3 — Polish

---

**T3.1 · P3 · UI polish · Several hard-coded `fontSize: '11px'` and overly shrink touch targets like the recent-files "Clear" button**

- Evidence: `Upload.tsx:125` `<button onClick={clearRecentFiles} className="secondary" style={{ padding: '2px 6px', fontSize: '11px', height: 'auto', minHeight: 0, minWidth: 'auto' }}>Clear</button>` explicitly disables the 44 dp minimum touch target. Used to fit beside "RECENT FILES" label but inaccessible to thumbs.
- Fix: Replace with a small icon-only `<IconButton size="sm">` that meets 44×44 dp via padding.
- Files affected: `src/components/Upload.tsx`.
- Depends on: T2.1 (Button component).
- Acceptance: "Clear recents" affordance is fully thumb-tappable.
- Testing: Manual on Android.

---

**T3.2 · P3 · UI polish · Hardcoded text cols/colors (`fontSize: 10px, color: '#fff'` etc. in BatchScanCompressView)**

- Evidence: `BatchScanCompressView.tsx:57` `fontSize: 10` PREVIEW label, `:286` `background: 'var(--accent-primary, #fff)'` (undefined var with white fallback). `:320-334` ad-hoc input styling.
- Fix: Use design tokens and shared input component.
- Files affected: `src/components/tools/BatchScanCompressView.tsx`.
- Depends on: T1.1, T2.1.
- Acceptance: No `var(--accent-primary, #fff)` indirection; consistent visual.
- Testing: Visual.

---

**T3.3 · P3 · UX clarity · Provide "How does this tool work?" inline guidance to each tool**

- Evidence: `HelpView.tsx` lists features top-level, no per-tool help. EmptyState gives a single sentence.
- Fix: For each tool, add an "info" icon next to the title that opens a modal with usage tips and the relevant processing limitations (e.g. PDF→Word is text-only per T0.5).
- Files affected: each tool view, new shared `HelpModal` component.
- Depends on: T1.3 (modal), T0.5.
- Acceptance: Each tool has discoverable in-app help.
- Testing: Manual.

---

**T3.4 · P3 · Docs · Update README to reflect Capacitor workflow, not TWA Bubblewrap**

- Evidence: `README.md` Lines 27-29 say "Play Store (Trusted Web Activity)… Follow the TWA handoff guide." But actual Android is Capacitor.
- Fix: Rewrite Play Store section to describe `npx cap sync`, `./gradlew bundleRelease`, assetlinks not needed (Capacitor app embeds web locally, no domain-bound linking), privacy policy URL still needed.
- Files affected: `README.md`, `playstore/README.md`.
- Depends on: T0.10.
- Acceptance: README's Android section mirrors actual workflow.
- Testing: Re-read.

---

**T3.5 · P3 · Animation · `framer-motion` undamped for low-end Android**

- Evidence: Many `transition: { type: 'spring', stiffness: 300, damping: 24 }` and bounce effects. On low-end Android, springs can cause dropped frames.
- Why: Visual jank during tool transitions.
- Fix: Either switch to motion-safe durations, or detect `navigator.deviceMemory < 4` and downgrade to tween. Wrap major motion in `useReducedMotion()` from framer-motion.
- Files affected: `src/App.tsx`, `src/components/ToolSelector.tsx`, etc.
- Depends on: none.
- Acceptance: Smooth 60fps on entry-level device.
- Testing: Systrace on Android Go device.

---

## E. UI/UX Consistency Plan — Web vs Android

### Shared product identity (must stay identical across platforms)

- **Color palette**: the "Evening Studio" dark + "Digital Paper Atelier" light tokens are the canonical brand. Both web and Android inherit from `tokens.css`.
- **Typography**: same Space Grotesk / Inter / JetBrains Mono families (T0.8 makes them local), same type scale.
- **Tool grid & color semantic per tool**: split=coral, merge=cobalt, etc. — identical on both.
- **Iconography**: lucide-react icons — identical across platforms.
- **Empty-state copy & success-state copy** — the wording for each tool's empty/success screen.
- **Loading skeletons** and **toast wording** (with adjustments per T1.10).
- **Single source of truth** for tokens (CSS variables shared by the same web bundle — Android inherits automatically since the WebView serves the same bundle).

### Android-specific implementation (must intentionally differ)

- **Output actions**: instead of "Download PDF" → "Share / Save" via the Android share sheet (T0.2). Hide the "Download ZIP" button when 1 result; show "Share ZIP" instead.
- **Confirm prompts**: bottom-sheet modal on Android (`max-width: 1023px`) vs centered modal on desktop (T1.3).
- **Navigation**: keep a single top header bar (already implemented). Do not introduce a hamburger drawer or bottom-tab navigation — the current back-to-tools is acceptable; add hardware-back correctness (T0.13).
- **Camera UI**: prefer native DocumentScanner (T1.2) on Android — WebView getUserMedia custom UI is the web fallback only.
- **Permission prompts**: styled modal with "Open Settings" deeplink (T1.4), not browser dialogs.
- **Status bar / safe areas**: respect `env(safe-area-inset-*)` in landscape (T1.12).
- **Status Theme color**: set to match selected theme (`prefers-color-scheme` aware) (T2.4).

### Web-specific implementation (must remain optimized for desktop/web)

- **Drag-and-drop on the upload area**: react-dropzone hover state with `isDragActive` styling (`components.css:155-160`) — leave this alone; not relevant on Android.
- **File System Access API** (`showSaveFilePicker`) and **anchor-click** download fallback — already correctly gated by `!Capacitor.isNativePlatform()` in `fileHelpers.ts:61`. Keep as-is.
- **Keyboard shortcuts** (Ctrl+S, Ctrl+Z, Esc to dashboard in `EditAnnotateView.tsx:179-203`) — keep on web; harmless on Android (no hardware keyboard).
- **`beforeunload` unsaved-work confirmation** — keep on web; harmless on Android.

### Do NOT change

- Don't force "Material You" theming or Android Roboto fonts — that breaks brand identity.
- Don't replace the gorgeous tool-grid dashboard with a Material-bottom-nav layout.
- Don't ditch framer-motion transitions — just damp them on low-end devices (T3.5).
- Don't make the web version an Android app — keep fine-tuned keyboard nav and hover states.

---

## F. Android Production Readiness Plan

| Domain | Issue | Task |
|---|---|---|
| Build | `colors.xml` missing | T0.1 |
| Output delivery | Wrong directory + false toast | T0.2 |
| Native APIs | `window.open(blob:)` preview | T0.3 |
| Camera | Two divergent implementations, lifecycle leak | T0.12, T1.2 |
| Permissions | No permanent-denial handling | T1.4 |
| Permissions | Unused media/storage permissions | T1.5 |
| Back button | State cleared without confirmation | T0.13 |
| Memory | 100 MB OOM | T1.6 |
| Security | WebView debugging enabled | T0.7 |
| Identity | Inconsistent package/name | T0.10 |
| Identity | Default launcher icon + splash | T0.11 |
| Identity | TWA contradicts Capacitor | T0.10, T3.4 |
| Offline/Privacy | Google Fonts leak + break | T0.8 |
| Offline | OCR wasm exceeds precache | T0.9 |
| Manifest | No `SEND`/`VIEW` intent filter | T2.6 (optional) |
| Release | No signing config + no AAB build | T2.8 |
| Release | ProGuard bare-bones | T2.8 |
| Logs | Console spam in prod | T2.7 |

**Order**: complete the P0 column before any P1 work; P0 is collectively a hard gate to entering production testing.

---

## G. Testing Matrix

### Devices / form factors

| Class | Example | Why |
|---|---|---|
| Small phone | 5.0" 720×1280 (e.g. Moto E) | Bottom-edge safe area, scroll, OOM |
| Standard phone | 6.1" 1080×2400 (Pixel 6) | Mainstream |
| Large phone | 6.8" 1440×3088 (S24 Ultra) | Edge-to-edge, tall viewport |
| Foldable unfolded | Galaxy Z Fold 5 (inner 7.6" 1768×2208) | Two-pane layout stress |
| Tablet 10" portrait | Pixel Tablet 10.95" 2560×1600 portrait | Wide layout, safe-area-inset-left for camera |
| Tablet 10" landscape | same, landscape | Notch handling (T1.12) |
| Low-memory device | 1 GB RAM | Memory pressure (T1.6) |
| Android Go | Android 13 Go Edition | Animation perf |

### SDK levels

- API 24 (minSdkVersion 24 per `variables.gradle`)
- API 28 — old storage
- API 30 — scoped storage
- API 33 — photo picker / media permissions
- API 35 (Android 15) — edge-to-edge by default
- API 36 (compileSdkVersion 36 in `variables.gradle`) — latest

### Scenarios

- Cold launch offline (airplane mode on, no cache) — verify install + launch
- Cold launch offline (after first online run) — verify offline OCR (T0.9), self-hosted fonts (T0.8), all tools available
- Background the app during a 20-page compression — auto-resume OK
- Background the app mid-camera-capture (T0.12) — camera released
- Press hardware back from tool with files loaded — confirm sheet shown (T0.13)
- Deny camera once, then again permanently — T1.4 modal + "Open Settings"
- Open a PDF via Files "Share → Slice" — T2.6
- Process a 25 MB PDF — no crash
- Process a 100 MB PDF on web — completes within ~30 s
- Switch system theme light/dark — app follows system unless user override (T2.3)
- RTL languages (Arabic) — many tools will need work; document gaps
- Font scale 1.3, 2.0 (Settings → Accessibility) — no clipping in toasts or buttons
- Keyboard open over a long scroll tool — content not hidden behind keyboard
- Rotate during signing — T1.8
- Heavy-multitask with Browser Chrome tabs open — verify JS heap survives

### Test suites (automated)

- `npm run test` (Vitest, current pass rate unknown — add unit tests for `pdfCore`, `pdfConvert`, `pdfEdit`, `pdfSecurity`, `pdfFormat`, `pdfCrop`, `pdfMeta`, `fileHelpers.download`).
- `npx playwright test` (current one trivial spec — add e2e for each tool's happy path, share-sheet invocation, and modal/back-button).
- `npx cap sync` + `cd android && ./gradlew clean assembleDebug` CI smoke test (P0).
- `axe`/`lighthouse:performance` + `:accessibility` ≥ 90 on home and one tool (T2.2).
- Android instrumented tests (`app/src/androidTest/`) currently contain only the default Capacitor template — add Espresso tests for MainActivity intent handling (T2.6) and share intent verification once implemented.

---

## H. Dependency Graph

```
T0.1 ─┬─ T0.2 ─┬─ T0.3
      │       ├─ T1.5
      ├─ T0.7
      └─ T2.8

T0.10 ─┬─ T0.11
       ├─ T2.4
       ├─ T2.8
       └─ T3.4

T1.1 ─┬─ T1.3 ─┬─ T0.13 (uses ConfirmDialog)
      ├─ T1.7
      ├─ T1.10
      ├─ T2.1
      ├─ T2.2
      └─ T2.10

T1.2 ─┬─ T0.12
      ├─ T1.4
      └─ T1.13

T0.9 ─→ T1.13 (offline lang data)
T0.8 ─→ (independent)
T0.4 ─→ (independent; verify on multiple viewports)
T0.5 ─→ (independent; cross-check ConvertView limitation disclaimer)
T0.6 ─→ (independent)
T2.6 ←─ requires T0.2 to be useful end-to-end
T1.9, T1.8, T1.11, T1.12 — independent
T2.3, T2.5, T2.7, T2.11 — independent
T3.x — final polish
```

---

## I. Recommended Implementation Phases

**Phase 0 — Unblock Android build (P0 critical path, no UI work)**
- T0.1 (colors.xml) → T0.7 (debug off) → T0.10 (identity) → T0.11 (icon/splash).
- Outcome: a buildable, branded APK that boots.

**Phase 1 — Production trust (P0 functional)**
- T0.2 (share/save) → T0.3 (preview fix) → T2.8 (signing + AAB).
- T0.4 (Edit coords), T0.5 (Word/Excel convert), T0.6 (compression truth), T0.8 (fonts), T0.9 (OCR offline), T1.6 (memory), T0.12 (camera lifecycle), T0.13 (back button).
- Outcome: Every output tool honestly produces output that is discoverable on Android; correctness bugs fixed.

**Phase 2 — Reliability & permissions (P1)**
- T1.2, T1.4 (camera/permission unification + permanent denial).
- T1.5 (manifest cleanup).
- T1.1 (tokens), T1.3 (modals), T1.7 (aria-live), T1.10 (toasts), T1.11 (dashboard padding), T1.12 (safe area landscape).
- T1.9 (history reducer), T1.8 (sign canvas touches).
- T1.13 (OCR language picker).

**Phase 3 — Design system & a11y (P2)**
- T2.1 (shared Button/Input/Card), migrating one view per commit.
- T2.2 (contrast), T2.3 (`prefers-color-scheme`), T2.4 (PWA PNG icons), T2.5 (touch slop), T2.7 (console strip), T2.9 (header padding), T2.10 (OCR worker hardening), T2.11 (crypto polyfill cleanup).
- T2.6 (open-with intent — optional but high-impact).

**Phase 4 — Polish (P3)**
- T3.1 (small touch targets), T3.2 (batch view hardcoded values), T3.3 (per-tool help), T3.4 (README rewrite), T3.5 (motion damping).

**Phase 5 — Final QA / Play Store hardening**
- Run Testing Matrix G end-to-end on real devices.
- Lighthouse accessibility/performance + axe scan.
- `bubblewrap validate` (T2.4) and `./gradlew bundleRelease` (T2.8) once.
- Privacy policy URL hosted.
- Internal track upload to Play Console, then closed testing.

---

## J. Definition of Done — "Production-Ready for Google Play"

All of the following are true:

1. **Build**: `cd android && ./gradlew clean assembleRelease bundleRelease` succeeds on a fresh checkout with a release `keystore.properties` — produces a Play Store-ready signed `.aab`.
2. **Identity**: One canonical app name (Slice / Slice PDF Studio), one package id across `capacitor.config.ts`, `applicationId`, `strings.xml`, `manifest.webmanifest`, `playstore/*`. Default launcher icon uses Slice branding (T0.11). Splash branded.
3. **Output discoverability**: On Android, every output flow opens the share sheet (or system "Save to Downloads" chooser) and the file is visible in Files app. No false "Saved to Downloads" toast (T0.2). `window.open(blob:)` no longer used on native (T0.3). FileOpener and Share plugins are imported and exercised (T1.5).
4. **Permissions**: Manifest lists only `INTERNET` and `CAMERA`. Runtime permission denial — incl. permanent — leads to a styled modal with "Open Settings" (T1.4). No unused media/storage permissions remain (T1.5).
5. **Camera**: Both Scan tools route through the same `useDocumentScanner` hook. Native Android uses `DocumentScanner`; web uses `getUserMedia` (or `<input capture>`). Camera is released on `appStateChange`/`visibilitychange` (T0.12).
6. **Back navigation**: From any tool with loaded files, pressing Android back shows a styled "discard unsaved work?" sheet (T0.13). Same as in-app "Back to Tools" button. No silent state-clearing.
7. **Functional correctness**:
   - Edit&Annotate annotations land at the user-visible positions on the exported PDF (T0.4).
   - Word→PDF and Excel→PDF fully paginate, no clipped/overlapping text (T0.5).
   - "Low" compression never inflates files; success state is honest when nothing changed (T0.6).
   - Convert / OCR output is searchable/selectable (T2.10).
8. **Offline & privacy**:
   - All fonts are bundled; no runtime requests to `fonts.googleapis.com` (T0.8).
   - OCR wasm + wasm.js files are precached by Workbox; OCR works fully offline (T0.9).
   - Privacy policy truthfully states "no third-party requests at runtime."
9. **Memory**: 25 MB PDFs work on Android Go-equivalent device; 100 MB PDFs work on standard devices (T1.6).
10. **Security**:
    - `webContentsDebuggingEnabled` is false in release builds; `allowMixedContent` removed (T0.7).
    - No `console.*` calls in the production bundle (T2.7).
11. **Accessibility**:
    - WCAG AA contrast meets 4.5:1 on all text in both themes (T2.2).
    - Touch targets ≥ 44×44 dp (T3.1).
    - All processing/error states announce via aria-live (T1.7).
    - Hardware-back and Escape behave identically through styled modals (T0.13, T1.3).
12. **Resilience**: A `global error` lands the user in a styled ErrorBoundary with the option to reload (T1.1). The app recovers from process death (verify by simulating `adb shell am kill com.pdfsplitter.app`).
13. **Tests**: Vitest covers each service (`pdfCore`, `pdfConvert`, `pdfEdit`, `pdfFormat`, `pdfCrop`, `pdfMeta`, `pdfSecurity`, `fileHelpers.download`, `pdfCompression.worker` for "low" inflation). Playwright covers happy paths for at least Split, Merge, Organize, Compress, Convert, Protect, Edit, Scan. Android instrumented tests cover intent-handling (T2.6). All green on CI.
14. **Docs**: `README.md` and `playstore/README.md` describe the actual Capacitor build/release workflow (T3.4). Each tool exposes in-app help (T3.3) and (where lossy conversion is offered) explicit limitation disclaimer (T0.5).
15. **Store assets**: 512×512 icon PNG, 1024×500 feature graphic PNG, ≥2 phone screenshots and a tablet screenshot. Privacy policy URL is reachable. Internal testing track run is green before any production rollout.

---

_End of audit._