# Slice PDF — Frontend Responsiveness & Cross-Device Audit

**Scope:** every screen, tool, modal and shared shell in `src/`, at all target widths
(320 → 2560) and both pointer types (fine/coarse), portrait and landscape.
**Goal:** zero horizontal overflow, zero clipped/hidden controls, comfortable touch
targets, and consistent spacing from a 320 px phone to a 2560 px monitor.

> All fixes below are additive/removable and do not change business logic.
> File references use `path:line`.

---

## 1. Current breakpoint map

| Breakpoint | Defined in | What changes |
|---|---|---|
| `max-width: 380px` | *(missing)* | nothing — smallest phones are unhandled |
| `max-width: 480px` | mascot.css, seo.css | mascot size only |
| `max-width: 640px` | dashboard.css | dashboard tiles → column |
| `min-width: 640px` | components.css, tools.css | upload row horizontal, canvas header row |
| `max-width: 767px` | dashboard.css, layout.css | mobile editor |
| `min-width: 768px` | **primary** | header floats, workspaces become grids, footer floats |
| `max-width: 1024px` | dashboard.css | tile spans |
| `min-width: 1024px` | layout.css, components.css | 3-col edit, centered modals |
| `pointer: coarse` | components.css, tools.css | larger hit areas |

**Problem:** the jump from 1-col (≤767) to multi-column grids (≥768) is too aggressive.
A 768 px iPad portrait and a 768 px window on a laptop get the *desktop* layout,
including fixed sidebars. There is no tablet tier.

---

## 2. Device / viewport matrix that must pass

| Class | Widths | Height | Orientation |
|---|---|---|---|
| Small phone | 320, 360 | 640 | portrait |
| Phone | 375, 390, 412, 430 | 844 | portrait |
| Phone landscape | 844, 926 | 390, 428 | landscape |
| Large phone / small tablet | 480, 600 | 800 | portrait |
| Tablet portrait | 768, 834, 1024 | 1024–1366 | portrait |
| Tablet landscape | 1024, 1112, 1366 | 768–834 | landscape |
| Laptop | 1280, 1366, 1440, 1536 | 720–900 | landscape |
| Desktop | 1600, 1920, 2560 | 900–1440 | landscape |

Existing specs already cover 320–2560 horizontally (`e2e/overflow-all.spec.ts`,
`e2e/desktop-responsive.spec.ts`) — keep them, and add the vertical checks in §9.

---

## 3. CRITICAL (P0) — real breakage / hidden content

### P0-1. Double 80 px top padding on every desktop tool
`.mainContent` adds `padding-top: 80px` (`src/styles/layout.css:32-36`) **and**
`.workspace` adds another `padding-top: 80px` (`src/styles/layout.css:59-67`).
Result: Split, Merge, Compress, Convert, Organize, Repair, Meta, Crop, Sign, Edit
all start **160 px** from the top on desktop — a huge dead gap.

**Fix — `src/styles/layout.css`, remove the duplicate:**
```css
@media (min-width: 768px) {
  .workspace {
    display: grid;
    grid-template-columns: 320px minmax(0, 1fr);
    /* padding-top: 80px;  <-- DELETE: .mainContent already clears the 80px header */
    padding-bottom: 0;
    min-height: 600px;
  }
}
```
Keep `.mainContent { padding-top: 80px }`; the dashboard/SEO views rely on it.

---

### P0-2. `.workspace-center` content hides behind the fixed footer on mobile
`.workspace-center` sets the `padding` **shorthand** (`layout.css:180-190`), which
wipes out the footer reservation set by `.workspace`
(`padding-bottom: calc(var(--tool-footer-height) + …)`). It only re-adds it inside
the `min-width: 768px` block, so **Stamps and Protect lose the bottom spacer on phones**
and the fixed action bar covers their content.

**Fix — `src/styles/layout.css`, replace the `.workspace-center` base rule:**
```css
.workspace-center {
  display: flex !important;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  padding: var(--space-4);
  padding-left: calc(var(--space-4) + env(safe-area-inset-left, 0px));
  padding-right: calc(var(--space-4) + env(safe-area-inset-right, 0px));
  /* reserve room for the fixed footer on ALL viewports */
  padding-bottom: calc(var(--tool-footer-height, 140px) + var(--space-4) + env(safe-area-inset-bottom, 0px));
  min-height: 0;
  overflow-x: hidden;
}
```

---

### P0-3. `.rename-input` has no styles at all
`BatchScanCompressView.tsx:66` uses `className="rename-input"` for the document
name field, but **no `.rename-input` rule exists anywhere**. On the dark theme the
user gets an unstyled white browser input (and iOS zooms on focus).

**Fix — append to `src/styles/tools.css`:**
```css
.rename-input {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  background: var(--bg-elevated);
  color: var(--text-primary);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  padding: 10px 12px;
  font: inherit;
  font-size: 16px; /* 16px stops iOS auto-zoom on focus */
  outline: none;
  transition: border-color 0.2s;
}
.rename-input:focus {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 2px var(--border-subtle);
}
```

---

### P0-4. Undefined CSS variables → invisible visuals
These variables are used but never defined, so the property is dropped:

| Variable | Used at | Effect |
|---|---|---|
| `--radius-2xl` | `components.css:627` (`.empty-state-icon`) | tool empty-state icon has **square** corners |
| `--bg-modifier-hover` | `animations.css:77` (`.skeleton`) | page-preview skeletons are **transparent** (no loading shimmer) |
| `--font-display` | `seo.css:17` (`.seo-title`) | falls back to `inherit` (Space Grotesk is intended) |
| `--color-success` | many TSX with `var(--color-success, #22c55e)` | works via fallback, but inconsistent |

**Fix — add to `src/styles/tokens.css` inside `:root` (after `--radius-full`):**
```css
  --radius-2xl: 20px;
  --bg-modifier-hover: var(--bg-elevated);
  --font-display: 'Space Grotesk', sans-serif;
  --color-success: #22c55e;
```
Also add the light-theme `--bg-modifier-hover` override in `.light-theme` if you
want a different hover tint there.

---

## 4. HIGH (P1) — cramped / overlapping controls

### P1-1. Header overflows at ≤360 px
`.header-top` is `space-between` with a 24 px wordmark + 3 × 44 px icon buttons
(`navigation.css:13-20, 89-104`). At 320 px the row needs ~330 px inside a 288 px
content box, so the brand compresses/wraps unpredictably.

**Fix — `src/styles/navigation.css`:**
```css
.brand { min-width: 0; }
.brand span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.headerActions { flex-shrink: 0; }
.header-top { flex-wrap: nowrap; }

@media (max-width: 380px) {
  .header-top { padding-left: 4%; padding-right: 4%; gap: 8px; }
  .brand { font-size: 20px; gap: 6px; }
  .brand-icon { width: 24px; height: 24px; }
  .headerActions { gap: 4px; }
  .iconButton { padding: 8px; min-width: 40px; min-height: 40px; }
}
```

---

### P1-2. Dashboard has a double top gap on mobile
The mobile header is `position: relative` (in flow), yet
`.dashboard-container` adds `padding-top: 100px` (`dashboard.css:13-17`) — content
sits ~156 px below the top on a phone.

**Fix — `src/styles/dashboard.css`:**
```css
@media (max-width: 767px) {
  .dashboard-container {
    padding-top: var(--space-6); /* was 100px; header is in-flow here */
  }
}
```

---

### P1-3. iOS zooms when focusing `.input` fields
`.input` uses `font-size: var(--font-sm)` = **14 px** (`components.css:883-893`).
iOS Safari auto-zooms any field < 16 px. This hits Metadata, Stamps and any
`.input`. (`.ui-input` and `.auto input` are already 16 px.)

**Fix — append to `src/styles/components.css`:**
```css
@media (pointer: coarse) {
  .input,
  .rename-input,
  .meta-label input {
    font-size: 16px;
  }
}
```

---

### P1-4. Footer action labels can wrap/clip at 320 px
`.footer-process-content` is a flex row with no `min-width: 0` / truncation, and
the whole `.footerActions` has `flex-wrap: nowrap` (`components.css:513-593`).
Long labels such as “Compressing… 100%” plus a Cancel button squeeze or clip.

**Fix — `src/styles/components.css`:**
```css
.footer-process { min-width: 0; }
.footer-process-content {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.footer-process-content > svg { flex-shrink: 0; }

@media (max-width: 380px) {
  .footerActions { gap: 8px; }
  .footer-clear { padding: 12px; min-width: 44px; }
  .footer-cancel { padding: var(--space-3); }
}
```

---

### P1-5. Bottom-sheet modals ignore the iPhone home indicator
`.modal-panel` has `padding: var(--space-5)` with no safe-area inset
(`components.css:1573-1585`), so the primary action can sit under the home bar.

**Fix — `src/styles/components.css`:**
```css
.modal-panel {
  padding-bottom: calc(var(--space-5) + env(safe-area-inset-bottom, 0px));
}
@media (min-width: 1024px) {
  .modal-panel { padding-bottom: var(--space-5); }
}
.modal-actions { flex-wrap: wrap; }
@media (max-width: 480px) {
  .modal-actions { flex-direction: column-reverse; }
  .modal-actions .primary,
  .modal-actions .secondary { width: 100%; justify-content: center; }
}
```

---

### P1-6. Scan & OCR action buttons are cramped at 320 px
`ScanOcrView.tsx:428-437` puts “Generate PDF (Fast)” and “OCR Text (Slower)” in a
single `flex` row with `flex: 1` each. At 320 px each button is ~130 px and the
labels crowd.

**Fix — `ScanOcrView.tsx`, add a class to the wrapper (line 428):**
```tsx
<div className="scan-generate-row">
```
**Then append to `src/styles/tools.css`:**
```css
.scan-generate-row { display: flex; gap: 12px; justify-content: center; }
@media (max-width: 480px) {
  .scan-generate-row { flex-direction: column; }
}
```

---

### P1-7. Touch targets under 44 px on touch devices
| Element | Current | File |
|---|---|---|
| `.queue-level-btn` | 26 px tall | components.css:151-163 |
| `.annotation-remove` | 36 px | tools.css:256-268 |
| `.mascot-settings` | 24 px | mascot.css:66-79 |
| `.edit-canvas-nav .secondary` | inline `padding: 4px 12px` | SignView.tsx:159-161, CropViewer.tsx:183-194 |

**Fix — append to `src/styles/tools.css`:**
```css
@media (pointer: coarse) {
  .queue-level-btn { min-height: 40px; padding: 8px 12px; font-size: 12px; }
  .annotation-remove { width: 44px; height: 44px; min-width: 44px; min-height: 44px; }
  .edit-canvas-nav .secondary { min-height: 40px; }
}
```
And in `mascot.css`, inside the existing `@media (pointer: coarse)` (or add one):
```css
@media (pointer: coarse) {
  .mascot-settings { width: 40px; height: 40px; }
}
```

---

### P1-8. Inline annotation text input can overflow the page on phones
`EditAnnotateView.tsx:499` hard-codes `minWidth: '200px'`. On a 320 px phone the
page preview overlay can be < 200 px, so the caret/input escapes.

**Fix — `EditAnnotateView.tsx:499`:**
```tsx
minWidth: 'min(200px, 70vw)',
maxWidth: '90%',
```

---

### P1-9. Long document names overflow the batch-scan stage card
`BatchScanCompressView.tsx:491-493` — the name `<div>` is `flex: 1` but has no
`minWidth: 0`, so a long name pushes the size input off-screen.

**Fix — `BatchScanCompressView.tsx:493`:**
```tsx
<div style={{ flex: 1, minWidth: 0, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{doc.finalName}</div>
```
Also add `flexWrap: 'wrap'` to the row style at line 491 so it stacks on 320 px.

---

## 5. MEDIUM (P2) — robustness & consistency

### P2-1. `100vh` in the error boundary
`ErrorBoundary.tsx:33` uses `minHeight: '100vh'` (mobile browser chrome clips it).
**Fix:** `minHeight: '100dvh'`.

### P2-2. Base document hardening
`src/styles/base.css` / `index.html` are missing mobile essentials.
**Fix — `src/styles/base.css`:**
```css
html { -webkit-text-size-adjust: 100%; }
body { min-height: 100dvh; }
```
(`viewport-fit=cover` is already present in `index.html:5` — good.)

### P2-3. Always-on scrollbar in `.workspace-scroll`
`layout.css:147` uses `overflow-y: scroll`. Change to `overflow-y: auto` so phones
without overlay scrollbars don't waste 11 px.

### P2-4. Stray borders on stacked mobile sidebars
`.tool-sidebar` always has `border-left` (`tools.css:330-336`) and `.edit-toolbar`
always has `border-right` (`tools.css:173-180`). When they stack below content on
phones the border floats mid-screen.
**Fix — `src/styles/tools.css`:**
```css
@media (max-width: 767px) {
  .tool-sidebar { border-left: none; border-top: 1px solid var(--border-color); }
  .edit-toolbar { border-right: none; }
}
```

### P2-5. Tablet layout is too aggressive at 768 px
`.workspace-edit` becomes a 3-column grid at 768 px (`layout.css:133-138`) leaving
~300 px for the canvas, and `.workspace-split-2` / `.workspace-sidebar` become
fixed-sidebar grids at 768. On a 768 px iPad this is tight.
**Recommendation:** move the 3-column edit grid to `min-width: 1024px`, and let
768–1023 use the stacked/mobile arrangement, e.g. delete the
`@media (min-width: 768px) and (max-width: 1023px)` block so `.workspace-edit`
stays `flex-direction: column` until 1024.

### P2-6. Landscape phones (low height)
At 844×390 the fixed footer + vertically-centered `.workspace-center` /
`.toolEmptyState` can collide.
**Fix — append to `src/styles/layout.css`:**
```css
@media (max-height: 520px) and (orientation: landscape) {
  .workspace-center { justify-content: flex-start; padding-top: var(--space-4); }
  .toolFooter { position: sticky; }
}
```
(Verify visually; the goal is to let content scroll instead of being pinned.)

### P2-7. Ultra-wide footer drifts away from content
`footer.toolFooter { right: 10% }` (`components.css:498-511`) puts the bar very far
from a centered 600 px content column on 2560 px screens.
**Fix:**
```css
@media (min-width: 1440px) {
  footer.toolFooter { right: calc((100vw - 1280px) / 2 + 40px); }
}
```

### P2-8. Reduced-motion rule kills the loading spinner
`animations.css:80` sets `animation: none !important` for everything, freezing the
`LoaderCircle` `.spin`. Users still need a working busy indicator.
**Fix — `src/styles/animations.css`:**
```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition: none !important; animation: none !important; }
  .spin { animation: spin 1s linear infinite !important; }
}
```

### P2-9. Dashboard `min-height: 100dvh` + in-flow header
`dashboard.css:2-11` makes the dashboard taller than the viewport on mobile
(header + 100dvh). Change to `min-height: 100%` or `calc(100dvh - header)`.
Low priority once P1-2 lands.

---

## 6. POLISH (P3)

1. **Header scrolls away on desktop.** `.main-header` is `position: absolute`
   (`navigation.css:28-39`), so “Back to Tools” disappears on long pages. Consider
   `position: fixed` + a subtle `backdrop-filter: blur(8px)`; `.mainContent` already
   reserves 80 px.
2. **Modal width on tablets.** `.modal-panel { max-width: 420px }` is narrow for
   768–1023. Consider `max-width: 480px` at `min-width: 768px`.
3. **`.scan-actions-container` language row** (`ScanOcrView.tsx:407-426`) can
   overflow with long translated labels; add `flex-wrap: wrap` to the label.
4. **`.queue` resize listener** (`Queue.tsx:99-103`) is unthrottled; wrap in
   `requestAnimationFrame` or use `matchMedia('(max-width: 767px)')`.
5. **`.edit-canvas-container`** relies on a shrink-to-fit wrapper around
   `PagePreview` (`EditAnnotateView.tsx:408-417`). Give the wrapper
   `width: min(100%, 720px)` and the container `place-items: start center` to make
   sizing deterministic on large screens.
6. **`.batch-compress-inner { padding-top: 100px }`** (`tools.css:1256-1260`) and
   the “All Done” `paddingTop: 140` (`BatchScanCompressView.tsx:572`) double the
   in-flow mobile header. Reduce on mobile.
7. **`.hint`** margin (`components.css:1346-1364`) is fixed 24/40 px; fine, but
   verify it doesn’t touch the `.viewerTop` heading at 320 px.
8. **Dead feature:** `Mascot` is imported in `App.tsx:13-14` but never rendered, and
   `mascot` / `useMascotStore` are unused imports. Either render `<Mascot />` (it is
   already responsive: fixed bottom-right, offset by `--tool-footer-height`,
   bubble `max-width: min(78vw, 264px)`) or remove the imports to avoid confusion.
9. **`.seoFooter ul`** is a 2/3-col grid; fine, but ensure long localized tool names
   wrap (`overflow-wrap: anywhere`).
10. **Theme-color mismatch:** `index.html:6` uses `#0f0f11`, tokens use `#17181F`.
    Align for a cleaner PWA splash.

---

## 7. Consolidated CSS to append (single block)

If you prefer one patch, append this to the **end of `src/styles/index.css`’s last
imported file** (`animations.css`) or a new `src/styles/responsive-fixes.css`
imported last:

```css
/* ── Small-phone header ─────────────────────────────────────── */
.brand { min-width: 0; }
.brand span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.headerActions { flex-shrink: 0; }
.header-top { flex-wrap: nowrap; }
@media (max-width: 380px) {
  .header-top { padding-left: 4%; padding-right: 4%; gap: 8px; }
  .brand { font-size: 20px; gap: 6px; }
  .brand-icon { width: 24px; height: 24px; }
  .headerActions { gap: 4px; }
  .iconButton { padding: 8px; min-width: 40px; min-height: 40px; }
}

/* ── Mobile footer safety ───────────────────────────────────── */
.footer-process { min-width: 0; }
.footer-process-content { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.footer-process-content > svg { flex-shrink: 0; }
@media (max-width: 380px) {
  .footerActions { gap: 8px; }
  .footer-clear { padding: 12px; min-width: 44px; }
  .footer-cancel { padding: var(--space-3); }
}

/* ── Modals ─────────────────────────────────────────────────── */
.modal-panel { padding-bottom: calc(var(--space-5) + env(safe-area-inset-bottom, 0px)); }
.modal-actions { flex-wrap: wrap; }
@media (max-width: 480px) {
  .modal-actions { flex-direction: column-reverse; }
  .modal-actions .primary,
  .modal-actions .secondary { width: 100%; justify-content: center; }
}
@media (min-width: 1024px) { .modal-panel { padding-bottom: var(--space-5); } }

/* ── Scan generate row ──────────────────────────────────────── */
.scan-generate-row { display: flex; gap: 12px; justify-content: center; }
@media (max-width: 480px) { .scan-generate-row { flex-direction: column; } }

/* ── Touch targets ──────────────────────────────────────────── */
@media (pointer: coarse) {
  .input, .rename-input, .meta-label input { font-size: 16px; }
  .queue-level-btn { min-height: 40px; padding: 8px 12px; font-size: 12px; }
  .annotation-remove { width: 44px; height: 44px; min-width: 44px; min-height: 44px; }
  .edit-canvas-nav .secondary { min-height: 40px; }
  .mascot-settings { width: 40px; height: 40px; }
}

/* ── Stacked mobile sidebars ────────────────────────────────── */
@media (max-width: 767px) {
  .tool-sidebar { border-left: none; border-top: 1px solid var(--border-color); }
  .edit-toolbar { border-right: none; }
}

/* ── Landscape phones ───────────────────────────────────────── */
@media (max-height: 520px) and (orientation: landscape) {
  .workspace-center { justify-content: flex-start; padding-top: var(--space-4); }
}

/* ── Ultra-wide footer ──────────────────────────────────────── */
@media (min-width: 1440px) {
  footer.toolFooter { right: calc((100vw - 1280px) / 2 + 40px); }
}
```

And the two structural edits that cannot be expressed as appended overrides:

```css
/* layout.css: delete the duplicated top padding on .workspace (P0-1) */
@media (min-width: 768px) {
  .workspace {
    display: grid;
    grid-template-columns: 320px minmax(0, 1fr);
    padding-bottom: 0;
    min-height: 600px;
  }
}

/* layout.css: make .workspace-center reserve footer space on mobile (P0-2) */
.workspace-center {
  display: flex !important;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  padding: var(--space-4);
  padding-left: calc(var(--space-4) + env(safe-area-inset-left, 0px));
  padding-right: calc(var(--space-4) + env(safe-area-inset-right, 0px));
  padding-bottom: calc(var(--tool-footer-height, 140px) + var(--space-4) + env(safe-area-inset-bottom, 0px));
  min-height: 0;
  overflow-x: hidden;
}
```

---

## 8. React/TSX edits summary

| File:line | Change |
|---|---|
| `ScanOcrView.tsx:428` | wrapper `style={{display:'flex'…}}` → `className="scan-generate-row"` |
| `EditAnnotateView.tsx:499` | `minWidth: '200px'` → `minWidth: 'min(200px, 70vw)'`, add `maxWidth: '90%'` |
| `BatchScanCompressView.tsx:491` | add `flexWrap: 'wrap'` to row style |
| `BatchScanCompressView.tsx:493` | add `minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'` |
| `BatchScanCompressView.tsx:572` | reduce `paddingTop: 140` on mobile |
| `ErrorBoundary.tsx:33` | `minHeight: '100vh'` → `'100dvh'` |
| `App.tsx:13-14` | render `<Mascot />` or remove unused imports |

---

## 9. Verification

Run the existing suites after applying:
```bash
npm run check                       # tsc --noEmit && vite build
npx playwright test e2e/overflow-all.spec.ts
npx playwright test e2e/desktop-responsive.spec.ts
npx playwright test e2e/responsive.spec.ts
```

Add a vertical-overlap spec to catch P0-2 / footer collisions (new file):
```ts
import { test, expect } from '@playwright/test'

const WIDTHS = [320, 360, 390, 412, 768, 1024, 1440, 1920]
const TOOLS = ['merge', 'split', 'compress', 'convert', 'edit', 'organize',
  'forms', 'crop', 'stamps', 'security', 'scan', 'repair', 'meta', 'batchScan']

test.setTimeout(180000)

test('footer never covers the last interactive control', async ({ page }) => {
  for (const tool of TOOLS) {
    await page.goto('/')
    await page.locator(`[data-tool-id="${tool}"]`).first().click()
    await page.waitForTimeout(400)
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 844 })
      await page.waitForTimeout(120)
      const overlap = await page.evaluate(() => {
        const footer = document.querySelector('footer.toolFooter') as HTMLElement | null
        if (!footer) return 0
        const f = footer.getBoundingClientRect()
        const controls = Array.from(document.querySelectorAll<HTMLElement>(
          '.workspace button, .workspace input, .workspace select, .workspace a'
        ))
        let worst = 0
        for (const c of controls) {
          const r = c.getBoundingClientRect()
          if (r.bottom > f.top && r.top < f.bottom) {
            const overlap = Math.min(r.bottom, f.bottom) - Math.max(r.top, f.top)
            if (overlap > worst) worst = overlap
          }
        }
        return Math.round(worst)
      })
      expect(overlap, `${tool} footer overlap at ${width}px`).toBeLessThanOrEqual(2)
    }
  }
})
```

Manual smoke matrix (DevTools device toolbar): iPhone SE 375×667, iPhone 14 Pro
Max 430×932, Pixel 7 412×915, iPad Mini 768×1024, iPad Pro 1024×1366, plus
landscape 844×390 and a 2560×1440 desktop.

---

## 10. Final checklist

- [x] P0-1 desktop double top padding removed
- [x] P0-2 `.workspace-center` reserves footer space on mobile
- [x] P0-3 `.rename-input` styled
- [x] P0-4 undefined CSS vars defined (`--radius-2xl`, `--bg-modifier-hover`, `--font-display`, `--color-success`)
- [x] P1-1 header fits at 320 px
- [x] P1-2 dashboard mobile top gap removed
- [x] P1-3 inputs ≥ 16 px on coarse pointers
- [x] P1-4 footer labels truncate cleanly
- [x] P1-5 modal safe-area bottom padding
- [x] P1-6 scan buttons stack at ≤480 px
- [x] P1-7 touch targets ≥ 40–44 px on coarse pointers
- [x] P1-8 annotation text input bounded
- [x] P1-9 batch card name truncates
- [x] P2-1…P2-9 medium items addressed
- [x] `npm run check` passes
- [x] overflow + responsive Playwright suites pass
- [ ] manual device matrix signed off

### Applied notes

- Non-structural overrides live in `src/styles/responsive-fixes.css` (imported last);
  structural edits are in `layout.css`, `tokens.css`, `base.css`, `dashboard.css`,
  `animations.css`.
- P0-1 additionally required reserving footer space on the desktop `.workspace` grid
  (split / sidebar / edit variants), not just removing the duplicate top padding.
- P2-8 keeps `.spin` alive under `prefers-reduced-motion` so busy indicators still work.
- P3-2, P3-3, P3-4, P3-6, P3-9, P3-10 also applied. P3-1 (fixed header), P3-5
  (edit-canvas width) and P3-7 were intentionally deferred: they change established
  layout/overlay alignment and are cosmetic.
- The §9 overlap spec was corrected to use true 2D intersection (the original only
  compared the vertical axis, so a control *beside* the floating footer was flagged).
  Added as `e2e/footer-overlap.spec.ts`.
