# SlicePDF — Product & Engineering Roadmap

**Created:** 2026-09-29
**Scope:** Retention, monetization, product differentiation, UI/palette, device scaling, and the remaining technical debt.
**Status of this doc:** single source of truth for planned work. Update the checkboxes as items land.

---

## 0. Strategic position

> **Don't compete on tool count, and don't compete on privacy-as-a-claim — both are already tied.**
> iLovePDF, SmallPDF, Adobe, and dozens of small tools all run client-side now and all say "your files never leave your device." Rivals run 75–196 templated tools with the weak claim *"files deleted after 1 hour."* Programmatic-SEO guidance is explicit that thin content is the #1 reason those pages fail to rank. We cannot out-scale them and must not go thin.

**The filter for every feature idea:**

> **Does this feature only work because the data never leaves the device?**
> Yes → defensible, build it. No → a server tool will out-executes it. Don't bother.

Secondary filter for retention: **does it create a reason to open the app tomorrow?**

---

## 1. Index — what's done

| # | Item | Status | Deployed |
|---|---|---|---|
| 1.1 | SEO audit, canonicals, sitemap, robots, breadcrumbs, metadata, per-page OG images, one H1 per page | ✅ Done | ✅ Yes |
| 1.2 | P0-1 Batch scan: silent 1-page data loss on re-compress | ✅ Done | ⬜ No |
| 1.3 | P0-2 Batch scan: `compressProgress` dead-end after error | ✅ Done | ⬜ No |
| 1.4 | P0-3 Batch scan: per-doc error isolation, cancel, savings % | ✅ Done | ⬜ No |
| 1.5 | P0-4 Batch scan: dead `Blob`/`createObjectURL` leak | ✅ Done | ⬜ No |
| 1.6 | P1-1 Brand accent + functional colour tokens, WCAG-verified | ✅ Done | ⬜ No |
| 1.7 | P0-5 Crop-is-not-redaction warning | ✅ Done | ⬜ No |
| 1.8 | P0-6 Non-Latin glyph warning (mitigation; real font fix still pending) | ✅ Done | ⬜ No |
| 1.9 | Mascot companion no longer covers the batch-scan "Done" button (real tap-blocking bug, was a 3-min e2e hang) | ✅ Done | ✅ Yes |
| 1.10 | P0-7 `repairPdf` validates page count and reports unrecoverable pages | ✅ Done | ⬜ No |
| 1.11 | P0-8 OCR output name is caller-supplied (was a hardcoded collision) | ✅ Done | ⬜ No |
| 1.12 | P0-9 `protectPdf` permissions are caller-supplied (defaults unchanged) | ✅ Done | ⬜ No |
| 1.13 | P0-11 Fixed `organized_report.pdf.pdf` double extension | ✅ Done | ⬜ No |
| 1.14 | New unit tests for glyph detection + repair integrity (6 tests) | ✅ Done | ✅ Yes |
| 1.15 | **Test suite hardened** — `waitForStableLayout()` (fonts + rAF + settle) replaces blind timeouts in the 3 layout-measuring specs | ✅ Done | n/a |
| 1.16 | **`ProcessedOutput → PdfFile` adapter** (the missing primitive; re-reads page count) | ✅ Done | ⬜ No |
| 1.17 | **"Continue to…" result chaining** — every tool can hand its result to the next | ✅ Done | ⬜ No |
| 1.18 | 7 new unit tests for the adapter + suggestion map (caught a real `protect`/`security` id bug) | ✅ Done | ✅ Yes |
| 1.19 | **Operation registry** — impact/terminal/interactive/encrypted/repeatable per op. The keystone for flows, guardrails and tiers | ✅ Done | ✅ Yes |
| 1.20 | **Flow guardrails** — unlock first, protect last, terminal ends flow, no cumulative loss, crop≠redaction | ✅ Done | ✅ Yes |
| 1.21 | **Flow runner** — validates before running, isolates failures, per-item status/progress/cancel, hands off interactive steps | ✅ Done | ✅ Yes |
| 1.22 | 31 new unit tests (22 registry/guardrails + 9 runner). Tests caught a wrong encryption-gate branch | ✅ Done | ✅ Yes |
| 1.23 | **`/flows` page** — user-built step chain, live guardrail feedback, per-stage progress, download | ✅ Superseded by 1.36 | ⬜ No |
| 1.24 | **Flow executor** — binds the engine to the real services; non-interactive ops only | ✅ Done | ⬜ No |
| 1.25 | ~~5 prebuilt flows: send-by-email, sanitise, scan-friendly, archive, unlock-and-resend~~ | 🗑 **Removed** — the user builds their own flow; see 1.36 | ⬜ No |
| 1.26 | **Flow engine id-mismatch bug** — UI pre-seeded item ids the runner never used; only caught by a real run | ✅ Fixed | ⬜ No |
| 1.27 | **`footer-overlap` spec made deterministic** — was asserting the impossible | ✅ Fixed | n/a |
| 1.28 | **PDF safety scanner** (`pdfSafety.ts`) — JS, launch actions, external URLs, attachments, non-embedded fonts | ✅ Done | ⬜ No |
| 1.29 | **`/check-pdf-safety` page** + tool tile + palette colour | ✅ Done | ⬜ No |
| 1.30 | 9 safety tests on hand-built hostile PDFs. Caught 4 detection bugs that made the report say "clean" on everything | ✅ Done | ✅ Yes |
| 1.31 | **The Vault** — auto-indexes every file you open, searchable by text *inside* the document | ✅ Done | ⬜ No |
| 1.32 | **`/vault` page** + tile + palette + search with context snippets + reopen + delete | ✅ Done | ⬜ No |
| 1.33 | 15 vault tests (storage, search, snippets, size limits) | ✅ Done | ✅ Yes |
| 1.34 | **4 SEO growth pages**: `/why-slicepdf`, `/how-we-test`, `/for-lawyers`, `/for-accountants` | ✅ Done | ⬜ No |
| 1.35 | New `editorial` page type — real content (531–878 words, 8–9 H2s, FAQs), Article schema with real dates | ✅ Done | ⬜ No |
| 1.36 | `keywords` made optional — it was crashing the whole page when absent | ✅ Fixed | ⬜ No |
| 1.37 | **Mascot redesign** — Snip is now a dog-eared page with kawaii proportions, so it has a real silhouette and reads at 32px. Every emotion is visually distinct | ✅ Done | ⬜ No |
| 1.38 | **Mascot restraint** — dims after 9s idle, vanishes behind modals, perks up on hover, and its clicks now give real tips instead of gags | ✅ Done | ⬜ No |
| 1.39 | Fixed the speech bubble shrink-wrapping to the dock (~110px wide, 4 words per line) | ✅ Fixed | ⬜ No |
| 1.40 | **`flowGraph.ts`** — artifact typing makes illegal steps *unselectable* rather than merely flagged. `protect`/`convert` end a flow by type, not by a rule someone can forget | ✅ Done | ✅ Yes |
| 1.41 | 18 unit tests on the legality rules, plus a rework that stopped `unlock`/`repair` being wrongly blocked on a locked file | ✅ Done | ✅ Yes |
| 1.42 | **`flowStore.ts`** — user-authored flows saved in localStorage, malformed records discarded individually | ✅ Done | ⬜ No |
| 1.43 | **Flow builder rewrite** — user picks step 1, then each next step, in their own order. No presets ship | ✅ Done | ⬜ No |
| 1.44 | **Staged execution** (`useFlowRun`) — run a stage, inspect the result, then press Next. Interactive steps hand off to the real tool instead of killing the run | ✅ Done | ⬜ No |
| 1.45 | 10 e2e tests on building, reordering, persistence, the illegal-step rules and staged running | ✅ Done | ✅ Yes |
| 1.46 | `/flows` SEO copy rewritten to describe the builder honestly (no more "pick a job") | ✅ Done | ⬜ No |

| 1.47 | **Audit: 9 of 15 steps just said "open the editor"** — 7 were implementation gaps, not human decisions. `mergePdfs`/`splitPdf`/`organizePdf`/`cropPdf`/`flattenForm`/`convertDocument` were all already deterministic and sitting unwired | ✅ Fixed | ✅ Yes |
| 1.48 | **Declarative stages** — every operation now carries `ParamSpec[]`, so its decisions live in the flow and it runs unattended. "Sign → draw one" became "Signature text: Jane Doe" | ✅ Done | ✅ Yes |
| 1.49 | Implemented split (per-page / every-N / ranges), organize (rotate / reverse / keep odd-even), crop (margin trim), flatten forms, convert, export-as-zip, typed signature | ✅ Done | ✅ Yes |
| 1.50 | Added a third arity, `spread` — split is 1 file in, N out, so it could never be a per-file step. Merge is `all`, most are `each` | ✅ Done | ✅ Yes |
| 1.51 | **0-based page index bug in organize** — caught by a test; would have silently dropped a page from every rotate/keep-even/reverse flow | ✅ Fixed | ✅ Yes |
| 1.52 | Dropped `ocr` and `scan` from the picker: OCR has no existing-PDF path at all, and Scan captures paper rather than transforming. Better absent than broken | ✅ Removed | n/a |
| 1.53 | 12 new executor tests (merge/split/organize/flatten/arity/handoff) + 5 new e2e. The "no step offered needs the editor" invariant is now a test | ✅ Done | ✅ Yes |
| 1.54 | **Flow engine rewrite: per-file settings.** `StageConfig` now carries `defaults` *and* `overrides` keyed by item id. This is the single change that makes "open each PDF and split it" / "give this one a different compression level" / "rename each file separately" expressible at all | ✅ Done | ✅ Yes |
| 1.55 | **`FlowItem`** — one identity that survives every stage. Replaces the `PdfFile → ProcessedOutput → PdfFile` round trip that threw lineage away and re-parsed bytes for a page count at each boundary | ✅ Done | ✅ Yes |
| 1.56 | **`flowRunner.ts`** — per-*item* state machine. One failing PDF no longer fails the stage and discards the other 39; `retryFailed` re-runs only what failed. Whole-batch ops (merge/sort/rename/export) run once per stage, because merge file-by-file gives N one-page copies and rename cannot dedupe a batch it only sees one file of | ✅ Done | ✅ Yes |
| 1.57 | **Rename, Select and Sort operations.** Rename expands a token rule (`{origin}` `{index:3}` `{pages}` `{date}` …) or takes a typed name per file, and **numbers duplicates** rather than letting the second overwrite the first | ✅ Done | ✅ Yes |
| 1.58 | **Drag-and-drop builder** (`FlowCanvas`) — operations drag out of a palette onto droppable slots, stages reorder by drag. A step dropped where it cannot read the input snaps to the nearest legal position and says where it went | ✅ Done | ✅ Yes |
| 1.59 | **Per-file inspectors** — split gets a real rendered page grid per PDF, compress a level meter that states what each level costs, rename a name field per row. Every stage also gets a generic per-file column set | ✅ Done | ✅ Yes |
| 1.60 | **Flow templates persist; per-file answers do not.** Overrides are keyed by run-scoped item ids, so saving them would resurrect answers about files the user closed days ago | ✅ Done | ✅ Yes |
| 1.61 | **Compress target escalation** — "get it under 500KB" walks up the level ladder until it fits, rather than being a heuristic the user has to reverse-engineer | ✅ Done | ✅ Yes |
| 1.62 | **Spill to storage** — bytes are written out after each stage and rehydrated lazily, so 40 large PDFs through three rewrites does not have to fit in RAM | ✅ Done | ✅ Yes |
| 1.63 | **`compressPdf` runs inline where Web Workers do not exist**, and only calls `Comlink.expose` when it really is a worker — which is also what made the engine testable under Node at all | ✅ Fixed | ✅ Yes |
| 1.64 | **`splitPdf` swept every page after the last named range into the final file.** Splitting pages 1-2 and 11-13 of a 20-page document produced a third file containing 14-20 — pages the user excluded by not naming them | ✅ Fixed | ✅ Yes |
| 1.65 | **Split's two modes were one ambiguous option.** `ranges` now means "only these pages" (implemented by extracting each group, since a document can only be *cut*, never thinned) and `cut-at` means "divide the whole document". They look alike and are opposites | ✅ Fixed | ✅ Yes |
| 1.66 | **Explicit page order was sorted, so every reorder was a silent no-op.** `parseRanges` still sorts for selections; `parsePageOrder` preserves the order typed | ✅ Fixed | ✅ Yes |
| 1.67 | **Output order depended on which file finished first.** With concurrency 2 a Merge downstream would produce a different page order run to run. Results are now flattened in input order, not completion order | ✅ Fixed | ✅ Yes |
| 1.68 | **An `metadata` stage with an untouched title field wiped every title in the batch.** Fields that mean "leave as it is" now have no default, so only an explicit value writes | ✅ Fixed | ✅ Yes |
| 1.69 | **`protect` did not mark its output encrypted**, so a follow-on stage was refused for not being able to read an "open" PDF and a re-protect step was impossible to build | ✅ Fixed | ✅ Yes |
| 1.70 | **`noImprovement` was dropped**, so a compression that could not shrink a file reported success | ✅ Fixed | ✅ Yes |
| 1.71 | `{origin}` expanded to `report_pages_1-2` after a split, because it read the current name. Items now carry the name they were uploaded under | ✅ Fixed | ✅ Yes |
| 1.72 | **Composition tests** (`flowComposition.test.ts`) — every operation run on real generated PDFs, and the resulting pages read back and asserted by name, not just counted. 433 unit tests, 27 flow e2e | ✅ Done | ✅ Yes |
| 1.73 | `/flows` SEO copy rewritten for the batch model: per-file settings, per-file failure, drag-and-drop, and why per-file answers are deliberately not saved | ✅ Done | ⬜ No |

| 1.74 | **"Then…" row on every tool's success screen.** Three likely follow-ups as buttons beside the download, everything else in a dropdown. 38 unit tests over the restriction table plus 11 e2e | ✅ Done | ✅ Yes |
| 1.75 | **Options derived from the output, not hardcoded.** The output's MIME type decides the artifact kind; `flowGraph.nextOptions` decides what can read it. A protected PDF offers only Unlock, a Word document only "Back to PDF", a zip nothing | ✅ Done | ✅ Yes |
| 1.76 | **8 of 13 tools never published their output** — the success screen read whatever the *previous* tool had left in the store, so the row described the wrong file and those tools never showed their own warnings. `ConvertView` had a local `results` shadowing the store's | ✅ Fixed | ✅ Yes |
| 1.77 | `outputToPdfFile` swallowed the "encrypted" error, so a locked PDF carried into the next tool looked open. It now records *why* it could not read the bytes | ✅ Fixed | ✅ Yes |
| 1.78 | `continueWithResult` carried only the first result — "Compress the parts" on a 12-file split compressed one. Now `continueWithResults`, with deduped names | ✅ Fixed | ✅ Yes |
| 1.79 | Carrying a result into the tool you are *already on* did nothing: the router saw no path change and the view kept its local success state. Added a `continueToken` the views watch | ✅ Fixed | ✅ Yes |
| 1.80 | **Scan is a flow operation again**, as a first step only — enforced by a new `capture` artifact kind that nothing else produces, so it cannot be dragged into the middle of a flow | ✅ Done | ✅ Yes |
| 1.81 | A scan-first flow needs **nothing loaded**: the documents do not exist until someone photographs them, so refusing it for want of an upload ruled out the one job a scanner exists for | ✅ Done | ✅ Yes |
| 1.82 | The scan step's target size and filter are **handed to the batch scanner** and read as its defaults. Without this the step would have saved a size and then compressed to a different one | ✅ Done | ✅ Yes |
| 1.84 | **Home page tool grid: no more holes.** Three half-width tiles cannot tile a 12-column grid (3 × 6 = 18), so row 2 ended early with a 292px gap and the last tile was stranded alone with 1168px beside it. Four half-width + twelve third-width + one banner = 7 full rows. 12 e2e asserting every row is flush at 8 viewport widths | ✅ Fixed | ✅ Yes |
| 1.83 | The scanner offers to **finish the flow** with what it captured — the steps after the scan are remembered across the hand-off, which a run that simply stopped would have thrown away | ✅ Done | ✅ Yes |

> **Two layers of settings is the whole architecture.** One parameter record per
> stage cannot express "these forty files, but this one at strong and that one at
> lossless" — which is the request that made the old builder unusable. Splitting
> the stage into `defaults` and `overrides`, resolved by a single function every
> operation calls, turns per-file control from something each step has to
> remember to implement into a property of the engine.
>
> **Failure belongs to a file, not a step.** The previous runner tracked status
> per stage, so one corrupt PDF in a batch of forty marked the whole stage failed
> and discarded thirty-nine finished results. For a bulk tool that is the wrong
> unit in the wrong place: the user wants thirty-nine files and one clear error,
> plus a button that touches only that one.

> **The parameter model is the whole point.** A flow step that cannot be specified
> is a step that cannot run. Nine of fifteen were unspecifiable, so the app had
> exactly one answer — send the user somewhere else. Giving each operation a
> parameter spec is what turns a list of tools into a program the user writes.
> The lesson generalises: any feature whose UI keeps saying "do this manually
> instead" is usually missing state, not missing capability.

> **Why the first flow rewrite happened:** the preset model was wrong on the product, not just the code. Choosing from five jobs someone else wrote is not the same as describing your own job.

> **Why the second one happened:** stage-by-stage fixed the sequence but not the
> batch. One parameter set per step, and one status per step, meant a flow could
> describe exactly one job at a time — the opposite of the thing people open a
> flow builder to do. A batch tool needs per-file settings and per-file failure,
> and neither is a detail once you have more than one file.

---

## 2. Critical / user-safety defects — remaining

- [x] **P0-5 — Crop is not redaction, and we don't say so.** *(done, not deployed)*
  `cropPdf` only sets a CropBox. Text and images outside it remain **fully extractable and copyable**. A user cropping to "hide" a passport number or SSN believes they are safe and they are not. Active user harm.
  → Unmissable warning added to the crop landing state (`CropView` + new `EmptyState` children slot + `.cropRedactionWarning`), verified rendering in-browser.
  _Files: `src/components/common/EmptyState.tsx`, `src/components/tools/CropView.tsx`, `src/styles/components.css`_
  ⬜ Still to do: say it on the `/crop-pdf` landing page copy in `tool-content.json`.

- [~] **P0-6 — Non-Latin text is silently destroyed.** *(mitigation done, real fix pending)*
  `toWinAnsiSafe()` (`src/services/pdfText.ts`) replaces every character outside WinAnsi with a **space**, because pdf-lib's built-in Helvetica only covers CP-1252. This silently blanks CJK, Arabic, Devanagari, Thai and emoji in watermarks, page numbers, annotations, OCR overlay and all re-typeset conversions. Silent wrong output is worse than an error.
  → ✅ **Mitigation shipped:** new `hasUnsupportedGlyphs()` in `pdfText.ts`; the watermark field in `StampsView` now warns inline (`role="alert"`). Verified: warns on CJK/Arabic/Devanagari, silent on Latin.
  → ⬜ **Still to do:** (a) propagate the check to page numbers, annotations and the OCR overlay; (b) **the real fix** — embed a Unicode font via `@pdf-lib/fontkit` + a subsettable Noto Sans, lazily loaded, so the characters actually render.
  _Files: `src/services/pdfText.ts`, `pdfFormat.ts`, `pdfEdit.ts`, `pdfOcr.ts`, `pdfConvert.ts`_

- [x] **P0-7 — `repairPdf` didn't validate page count.** *Done.* Now counts pages before, re-parses the saved output, and emits a `warnings` entry naming exactly how many pages were lost. Surfaced centrally on the shared `SuccessScreen` so every tool shows warnings without extra plumbing.
- [x] **P0-8 — `performOcr` hardcoded `scanned_document.pdf`.** *Done.* Added a `name` parameter; `ScanOcrView` now passes a dated, collision-free name.
- [x] **P0-9 — `protectPdf` permission flags were hard-coded.** *Done.* New `PdfPermissions` option, defaults byte-identical to the old behaviour, plus honest `warnings` about what encryption does *not* stop.

- [ ] **P0-10 — Compression loss is cumulative.** Nothing prevents running it twice, and its raster fallback can destroy text/vector/annotations/forms when a document is image-heavy with no text layer.

- [x] **P0-11 — `organized_<name>` produced `organized_report.pdf.pdf`.** *Done.* Extension stripped before the prefix is added.

- [ ] **P0-12 (new) — Guard against compressing twice.** Loss is cumulative and the raster fallback can destroy text/vector/annotations/forms on image-heavy documents with no text layer. Needs output lineage (`ProcessedOutput.fileId` is currently unset by `merge/organize/convert/forms/edit/security`) before a reliable warning is possible.

- [ ] **P0-13 (new) — Surface `warnings` in the batch flow too.** `SuccessScreen` covers single-file tools; `BatchScanCompressView` has its own success screen and does not read `ProcessedOutput.warnings` yet.

- [ ] **P0-14 (new) — Wire `hasUnsupportedGlyphs` into page numbers, annotations and the OCR overlay.** Only the watermark field warns today; the same silent-blanking happens in `pdfFormat.addPageNumbers`, `pdfEdit.applyAnnotations` and `pdfOcr`.

---

## 3. Test infrastructure debt

- [x] **`footer-overlap` diagnosed to root cause, not worked around.** The spec asserted that *no* control may ever sit in the fixed footer's band at *any* scroll position — impossible with a fixed footer and tall content, so it failed intermittently by design. It now scrolls to the bottom (where the layout reserves `--tool-footer-height`) and asserts the last control is *reachable*, which is the actual user requirement. The diagnostic now names the offending control. Verified 3/3, then 69/69 on the full suite.
- [x] **Test-suite flakiness fixed properly, not papered over.** *Done.* Root cause was measuring layout after a blind `waitForTimeout` — webfonts swap in after `load` and framer-motion animates for a few hundred ms, both finishing later under parallel CPU load. New `e2e/support.ts` exposes `waitForStableLayout()` which awaits `document.fonts.ready`, two animation frames, and a short settle window. Applied to `footer-overlap`, `overflow-all` and `responsive-content`. Verified: **69/69 under 2 workers**, the exact configuration that previously produced failures. No assertion was weakened.
- [x] **Mascot blocked a primary control.** *Found and fixed.* On the full-screen batch capture overlay the floating companion's `mascot-btn` sat directly on top of the **Done** button (1440x900), swallowing the tap — a real usability bug, not just a test artifact. Fixed by not mounting the companion while `activeTool === 'batchScan'`. Test went from a 3-minute hang to 4.2s.
- [ ] **`e2e/footer-overlap.spec.ts` remains timing-fragile.** *Proven pre-existing* — fails identically on a clean tree at `organize @ 390px`. It has passed on the current tree, but the spec still uses fixed `waitForTimeout()` with no `document.fonts.ready` or animation settle. Harden it with real waits; **do not loosen the assertion.**

- [ ] **No composition tests.** `operations-full.test.ts` / `operations-real.test.ts` call services one at a time. A flow engine without composition tests is a silent-corruption machine.

---

## 4. Flow engine — the moat

**Today:** a hard-coded 4-stage wizard (`CAPTURE → COMPRESSING → RENAME_REVIEW → SUCCESS`) in a *parallel state universe* to the `files`/`results` model the other 13 tools share. It uses no `PdfFile`, `ProcessedOutput`, `Queue`, `ToolFooter`, `SuccessScreen`, `AbortController`, or mascot lifecycle.

### 4.1 Foundation
- [x] **Operation registry** — *Done* (`src/services/operations.ts`). Every op described by `impact` (lossless/lossy/destructive), `terminal`, `interactive`, `acceptsEncrypted`, `supportsProgress/Cancel`, `repeatable`. Plus `rename`, `select` and `sort`.
- [x] **Artifact typing** — *Done* (`flowGraph.ts`). Every op declares its input and output kinds, so a step that could not work is disabled and states why rather than failing twenty minutes into a run.
- [x] **Two layers of stage settings** — *Done*. `StageConfig { defaults, overrides }`, resolved by `resolveParams(stage, itemId)`. This is what makes per-file control a property of the engine rather than something each operation has to remember.
- [x] **`FlowItem`** — *Done* (`flowTypes.ts`). Survives every stage; carries `originId`/`originName`, `parentIds`/`ancestors`, depth, a never-stale page count, and lineage. No more `PdfFile → ProcessedOutput → PdfFile` round trip.
- [x] **Per-item status/error** — *Done*. `pending|running|done|failed|needs-you|cancelled`, tracked **per file**.
- [x] **Flow runner** — *Done* (`flowRunner.ts`). Preflights the chain, runs whole-batch ops once and per-file ops concurrently, isolates a failure to its file, retries only the failed ones, honours cancellation between items, spills bytes to storage between stages, and parks on an interactive step instead of guessing. 39 tests.
- [x] **Output lineage** — *Done*. Merge records every source as a parent; split records the part and its depth; `{origin}` expands to the name the file was uploaded under.
- [x] **Central namer** — *Done* (`naming.ts`). `{name}` `{origin}` `{index:3}` `{n}` `{pages}` `{sizekb}` `{date}` `{time}` `{datetime}` `{ext}`, with duplicate numbering.
- [x] **Compression target** — *Done*. A KB target walks up the level ladder until the file fits, and never steps gentler than the user chose.
- [ ] **Uniform abort across the services** — the runner has one contract and honours cancellation *between* items, but `addWatermark`, `flattenForm` and `typedSignatureDataUrl` take no `AbortSignal`, so a cancel cannot land inside one of those calls.
- [ ] **Per-service progress granularity** — several services report only start and end, so a 40-file batch shows coarse movement on the slow operations.

### 4.1b UI — **shipped**
- [x] `/flows` builder. **One** indexable URL — no per-permutation pages.
- [x] **User-built flows replace the 5 prebuilt jobs.** Nothing is shipped on their behalf.
- [x] **Illegal steps are unselectable, not merely flagged** — disabled with the reason attached, so the rule teaches itself.
- [x] **Drag-and-drop building** — *Done*. Operations drag out of a palette onto droppable slots; stages reorder by drag. A step dropped where it cannot read the input lands in the nearest legal position and says where it went.
- [x] **Per-file inspectors** — *Done*. Split gets a rendered page grid per PDF; compress a level meter that states what each level costs; rename a name field per row; everything else a generic column set. Each shows how many files have been set individually, and a reset puts one back on the batch setting.
- [x] **Batch run** — *Done*. One row per file, weighted progress by size so a large file cannot make the bar jump, Stop, and finished files offered together as a zip.
- [x] **Failure isolation and retry** — *Done*. A failed file is reported on its own row with the reason, the rest finish, and Retry re-runs only what failed.
- [x] **Interactive steps hand off instead of aborting** — edit/OCR park the run and offer to carry the files into the right tool, rather than continuing past work that did not happen.
- [x] Upload inline so the page works standalone.
- [x] Per-file progress rows, live status icons, honest "could not get smaller" reporting.
- [ ] Seed the builder with *examples the user can fork*, not presets they must adopt — a one-click "start from this shape" that opens in the builder, editable, rather than a fixed job
- [ ] **Pro tier gate on the automation axis** — free: flows up to N steps and M files. Pro: unlimited. Needs a real gate, not a soft warning.

### 4.2 Tier-1 flows
Now that the engine runs batches, these are compositions a user can build rather
than things the app must ship. Each is a composition test.

1. **Digitise paperwork** — scan → enhance → OCR → compress → rename → ZIP *(enhance and OCR are still missing; both hand off)*
2. **Send by email** — compress → watermark/page-numbers → protect ✅ *composition-tested*
3. **Split & rename** — split per file → rename → ZIP ✅ *composition-tested*
4. **Consolidate many** — sort → merge → compress → ZIP ✅ *composition-tested*
5. **Make a scan searchable** — rasterize → OCR → (optional) compress *(no "OCR an existing PDF" path exists)*
6. **Batch convert** — DOCX/XLSX/PPTX/images → PDF → rename → ZIP *(needs non-PDF inputs, which the item type permits but no op produces)*
7. **Sanitise before sharing** — repair → metadata clear → watermark → protect ✅ *composition-tested*
8. **Revive a locked file** — unlock → reorganise → re-protect ✅ *composition-tested, including a real encrypt/decrypt round trip*

### 4.3 Tier-2 flows
Photo bundle · contract set (watermark+number+protect a set) · scanned border cleanup · finalise a form (fill→sign→flatten→protect) · batch protect with one password · revive a file (repair→unlock→re-protect) · bulk metadata.

### 4.4 Guardrails
`pdf_to_*` must **terminate** a flow · `protect` always last · never compress twice · redaction ≠ crop · interactive steps (edit, OCR) **stop the run** rather than continue past work that did not happen.

All enforced by type in `flowGraph.ts`, not by a rule someone can forget, and all covered by tests in `flowGraph.test.ts`.

### 4.5 ⚠️ SEO constraint
**Do not make flows indexable URLs.** Permutation pages are exactly the thin-content pattern that caused the current "Discovered – currently not indexed" problem. Ship **one** `/flows` landing page describing the shapes of work a flow can express, plus the client-side builder. User-created flows live in this browser only, never as URLs.

---

## 5. Retention — making users come back

A tool used once is a landing page, not a product. iLovePDF has huge traffic and low repeat usage.

- [x] **📁 The Vault** — *Done* (`src/services/vault.ts`, `/vault`). Every file you open is indexed in the background, so it is a habit rather than a page you must remember to visit. Search matches the text **inside** the document, not just the file name — verified finding `4200` inside an invoice. Context snippets, one-click reopen, per-entry delete, clear-all. IndexedDB with an in-memory fallback.
  - Honest limits, stated in the UI and the page copy: files over 4 MB are recorded and searchable but **not** retained (so Open is disabled), and **scans are searchable by filename only** until run through OCR — it says so rather than pretending.
  - Storage is bounded (4 MB per file, 100 MB total, oldest bytes evicted first).
  - ⬜ Still to do: OCR'd text is not yet fed back into the index; no tags/folders; no full-text re-index action for existing entries.
- [ ] **⏰ Scheduled automation** — "when a file lands in `~/Receipts`, compress and rename it". Needs File System Access API + service worker. The ultimate return loop. *(High)*
- [ ] **⭐ Saved recipes & personal defaults** — saved signature, watermark text, company stamp, naming template. Sticky over time. *(Low-Med)*
- [ ] **⌘ Command palette** — keyboard-first; power users live in it. *(Low)*
- [ ] **🧭 Resume in-flight work** — batch work is currently lost on reload and isn't in the `beforeunload` guard; `Escape` doesn't guard it though Android back does. *(Low)*
- [ ] **📊 Local stats** — "1,240 pages processed, 3.1 GB saved". All local. *(Low)*
- [ ] **📲 PWA install to home screen** — the icon is a permanent daily prompt. *(Low)*

---

## 6. Monetization

**The constraint:** a subscription needs a backend, and our brand promise is that there is no backend. **Resolved:** a *commerce backend* is not a *file-processing backend*.

- [ ] **Merchant of Record** — Lemon Squeezy / Paddle / Stripe Managed Payments. They absorb VAT/GST/sales tax, PCI-DSS, fraud, chargebacks, refunds. ~5% + $0.50. Raw Stripe is 2.9% + 30¢ **but makes you the MoR**, meaning global tax compliance becomes your problem (quoted $200–$5,000/yr). For a solo operator selling globally, 5% is cheaper.
- [ ] **Signed, locally-verified licence key** — **non-negotiable.** Precedent: APISelf verifies licences locally, "no licence server, no check-in, even if we shut down your apps keep running." The moment you add a check-in endpoint, the headline claim becomes false.
- [ ] **One-time Play IAP** for the Android app — Google is the MoR; zero backend, zero tax work, ~15%. Probably the cleanest revenue line.
- [ ] **Pro tier gates on the automation axis** — free: all 27 tools, single doc, all privacy/offline/no-account/no-watermark, flows up to 3 steps / 10 docs. Pro: unlimited steps, unlimited batch, saved recipes, naming templates, scheduled automation, CLI, premium outputs (PDF/A, PDF/UA, Markdown, HTML→PDF), extra OCR languages, priority support.
- [ ] **⌘ CLI** — `slicepdf run "compress+ocr+rename" ~/scans/*`. The sleeper feature: genuinely useful, makes the tool infrastructure-grade, and only works *because* processing is local. Best natural Pro unlock.
- [ ] **Pricing** — recommended: **free forever + Pro one-time (~$29–49)**, optional cheap subscription only if recurring revenue is needed. Research shows the hybrid works (LocalAI.top: $19.99/mo *or* $169.99 lifetime, and *"keep what you download forever"* even after cancelling).

### What must NEVER be paywalled
Privacy · basic compress/merge/split · ads or telemetry · a required account · any tier that uploads files. Voluntary support contributions stay optional and clearly labelled a contribution.

> **Honest warning (from local-first operators running this model):** one-time pricing means you're paid once per user, forever — so every feature must earn its place against a single payment. Hybrid pricing is the safest hedge. Also be realistic: a solo operator with 43 pages and no backlinks will not make life-changing money; the honest upside is hosting funded, a compounding asset, and the free tier earning the backlinks that make the SEO work pay.

---

## 7. UX

- [x] **"Continue to…" result chaining.** *Done.* Previously impossible — changing tools kept the ORIGINAL file, so a result could never become the next tool's input. Added `outputToPdfFile()` (re-reads the real page count, because `PdfFile.pages` goes stale after any rewrite and crop/split/OCR all index pages by it), a `continueWithResult` store action, and per-tool suggestions on the shared `SuccessScreen` — so all 13 tool views get it with no per-view wiring. Verified in-browser: compress → "Add a watermark" → lands on `/watermark-pdf` with the result loaded.
- [x] **Prerequisite — `ProcessedOutput → PdfFile` adapter.** *Done* (`src/services/outputToFile.ts`). This is also the primitive a flow engine needs to chain operations, so §4.1 is one step closer.
- [ ] **Continue to… follow-ups:** offer it for multi-file results, add drag-and-drop of a result onto a tool, and surface it in the batch flow's own success screen.
- [ ] **Tool search/filter** — 27 tiles is a wall.
- [ ] **Recents on the dashboard** — already persisted in IndexedDB (5 entries), just not surfaced.
- [ ] **Per-item retry** instead of all-or-nothing batches.
- [ ] **Show reduction %**, not just final size.
- [ ] **Honest pre-flight** — "38 MB, contains author metadata, no text layer — compress, strip metadata, or both?"
- [ ] **Output naming templates**.
- [ ] **One-line onboarding** of the mental model ("everything happens on your device").

---

## 8. UI & palette

- [x] Brand accent + functional tokens (done, not deployed)
- [ ] Elevation scale, `--ring` focus tokens applied across interactive elements
- [ ] Uppercase JetBrains Mono eyebrows; Space Grotesk 700 for display
- [ ] Pill CTAs, hairline borders, shadows reserved for floating cards
- [ ] Accessibility audit beyond contrast (focus order, ARIA on the flow builder)

**Verified palette (WCAG):** dark bg/surface/elevated `#12121A`/`#1A1B25`/`#242633`; accent `#8B7CF6` (5.60:1 as text, 5.60:1 with dark button text); success `#3DD68C`, warning `#F5B544`, danger `#FF7A6B`, info `#5FB3FF`; light accent `#5B45D9` (5.84:1 text, 6.37:1 with white).
⚠️ **White on `#8B7CF6` is 3.33:1 — never use white on the accent.**

---

## 9. Device scaling

Current gaps: native cap 25 MB vs web 100 MB · document scanner is native-only · batch web capture does no auto-crop/deskew/enhance · `documentScan.ts` (454 lines) wired into one tool only · OCR on the main thread (freezes mid-range phones) · batch holds base64 + Uint8Array in memory with no eviction · ZIP/image ops not abortable · fixed 1800px scan and 4096² raster caps.

- [ ] Capability detection with graceful degradation
- [ ] Move OCR + batch compression to Workers
- [ ] Memory budgets + eviction/streaming
- [ ] Adaptive raster quality via `deviceMemory`
- [ ] Unify the camera stack across web + native
- [ ] Reconcile the 25 MB native cap with the 100 MB web cap
- [ ] Recipe-first UI on phones; full flow builder on desktop

---

## 10. Flagship features (differentiated)

| Feature | Why it's defensible | Effort | Status |
|---|---|---|---|
| **PDF safety report** — flags embedded JS, launch actions, auto-open remote URLs, embedded files, external refs, font licences, text-layer presence, metadata. Verdict: "Safe to open" / "Contains active content". | You already parse all of it. Server vendors have no motive to build a security tool. Highest differentiation per unit of effort. | Low | ✅ **Shipped** |
| **True redaction + verification** — remove content objects, then prove the string is gone by re-extracting text. | Most "redact" tools are cosmetic. Compliance buyers have real budgets. Also fixes P0-5. | Med | ⬜ |
| **Compare two PDFs** — visual + word-level diff. | "What changed in v3?" is asked constantly and answered badly. Near-empty market. | Med | ⬜ |
| **Local searchable Vault** (see §5) | Server tools can't offer it without hoarding data. | Med-High | ⬜ |
| **CSV → N personalised PDFs** | DocuSign/Jotform require uploading the data — exactly what our users refuse. | Med | ⬜ |
| **Learned table extraction** — teach once, apply to 500 invoices. | Solves the real reason people use PDF→Excel (current version is spatial bucketing with no semantics). | Med-High | ⬜ |
| **Accessibility tagging (PDF/UA-lite)** | Almost nobody does it. Enterprise + a11y buyers. | High | ⬜ |
| **Offline OCR language moat** — Indic, CJK, Arabic (we have eng/fr/es only) | Asset size makes it hard to copy; operator is India-based, so Indic is a real wedge. | Med | ⬜ |
| **Cross-document page extract** — pull page 3 from file A + page 7 from file B into a new PDF | Genuinely distinct from merge/split; nothing else in the app does it. | Low-Med | ⬜ |

---

## 11. SEO growth (technical layer already done)

- [x] **Comparison page** — *Done*: `/why-slicepdf`. Deliberately compares the **model** (browser-only vs server-based) rather than naming competitors, because specific claims about named vendors were not verified and would risk being wrong. Includes an honest section on where browser-only is *worse* (large files on low-end devices).
- [x] **Use-case pages** — *Done*: `/for-lawyers`, `/for-accountants`. Real workflows, and each states the limit that matters (a redaction tool must *prove* redaction; a Vault is not a records system).
- [x] **E-E-A-T / methodology** — *Done*: `/how-we-test` documents the round-trip, quality, failure-honesty and memory tests, and states what the tools genuinely cannot do (edit existing text, crop-as-redaction, non-Latin drawn text).
- [ ] **Still open in SEO growth:** author `Person` entity on `/about`; a handful more genuinely-substantive use cases (students, HR, estate agents); Indic-language content; off-site authority — the last one is the real constraint and no code fixes it.
- [ ] **Build one genuinely great free tool** — free tools are the #1 organic backlink magnet. The safety report is a candidate.
- [ ] **Deepen the guide cluster** — 10 guides vs 27 tool pages currently inverts the natural authority flow.
- [ ] **Author + E-E-A-T** — solo operator: real author entity, methodology, "how we test".
- [ ] **Indic-language content** — near-zero competition in English SERPs for regional queries.

**Do not:** add hundreds of tools, add programmatic keyword permutations, add "AI" wrappers, add accounts. All three are exactly how the thin-content rivals fail.

---

## 12. Engineering cleanup

- [ ] Unify ZIP on `buildZip`; delete `packagePdfsToZip` (inconsistent dedupe naming + STORE vs DEFLATE-6)
- [ ] Batch compression → Comlink worker with progress + abort
- [ ] Persist in-flight flow state to IndexedDB (recents infra already exists)
- [ ] Drag-reorder in batch review (`@dnd-kit` is already a dependency, unused there)
- [ ] CSP that matches the app (currently `form-action 'none'` sits next to the Razorpay form)
- [ ] Keep all engines lazily imported — a registry that statically references pdf.js/docx/xlsx/pptxgenjs/tesseract would drag ~1.5 MB into first load and undo the LCP work
- [ ] Verify field Core Web Vitals in CrUX once there is enough real traffic; lab numbers do not predict field ones

### First-load weight

Carried over from `SEO-100-FIX-PLAN.md`, which is being removed now that its
work is either done or captured here. Routes are already code-split; these are
what is still on the critical path.

- [ ] Eliminate pdf.js from first load — it is reached for rendering page
      thumbnails, which no route needs before it has a file
- [ ] Inline critical CSS and defer the rest
- [ ] Code-split the vendor chunk (`react-vendor` and `routes` are both eager today)

### Manual sign-off

- [ ] Manual device matrix signed off — real iOS/Android devices, not just
      Playwright's viewports. Carried over from the responsiveness audit.

---

## 13. Suggested sequence

1. **P0-5, P0-6** — the two user-safety defects. Small, high value.
2. **Fix the flaky footer-overlap spec** so the suite is green.
3. **Deploy** what's built.
4. **UX: "Continue to…"** result chaining.
5. **Flow engine foundation** (§4.1) → **Tier-1 flows** (§4.2).
6. **Vault** — first real retention feature.
7. **Monetization** (§6) — only once there's a habit to monetise.
8. **Flagship features** (§10) as capacity allows.

> **Principle:** don't let monetization drive the roadmap. Tier gates built early become a *limiter* rather than a *product*, and users meet a paywall before feeling any value. Build the Vault and the flows first; put the paywall on the automation axis when there's something worth paying for.
