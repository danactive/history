# Curation Inbox verification — 2026-10-07

## Node.js scheduler replacement — 2026-10-10

- At the owner's request, removed LaunchAgent generation and OS installation instructions. `npm run curation:schedule` now starts Node.js directly with the existing TypeScript loader, validates setup, scans immediately, and schedules hourly scans at a configurable minute.
- Six scheduler tests cover minute validation, startup/hourly timing, delayed callbacks and long scans, failure recovery, cancellation, fixture-backed restart, and a real Node.js subprocess that scans a temporary library and exits cleanly on SIGTERM. Existing scan-mode coverage also verifies the seven-day full-scan boundary.
- The temporary fixture verifies full then incremental selection on restart, unchanged source XML, and no generated plist. Timing tests simulate suspension; no OS scheduler installation or physical sleep/wake test is required by the revised scope. No scheduler was left running against the owner's library.
- All 757 tests in 113 files pass. Repository lint, TypeScript, strict OpenSpec validation, and diff whitespace checks pass. Production build was not rerun for this standalone scheduler change; previous build results below remain historical.
- Tasks 3.1, 3.2, and 6.3 now describe the Node.js implementation and are complete. All 32 tasks are complete; ready for review and archiving.

## Today-first refinement — 2026-10-08

- All 748 tests in 112 files pass; lint, typecheck, production build, and strict OpenSpec validation pass. The existing libheif build warning remains.
- Added coverage for prioritization before pagination across galleries, recorded-date precedence and filename fallback, clean-photo/video exclusion, filter composition, and day rollover without changing the snapshot.
- Refreshed the local derived index. Live `/api/admin/curation?focus=today` returned HTTP 200 with 32 findings on 22 photos for October 8, across two albums. Every returned row was a photo matching `10-08`. No source XML or media was edited.

## Initial implementation

- Repository checks: lint and TypeScript passed; Vitest passed 744 tests in 112 files; production build passed. The existing libheif dynamic-require warning remains.
- The production preview was inspected at `/admin/curation`: all-gallery place search, exact-photo editor selection after loading, and return to the filtered inbox with row position restored. No owner-library XML was saved during preview checks.
- `npm run curation:verify`: 10,002 photos, 102 albums, two galleries; full scan 274 ms; result query 66 ms; 30-row response 25,860 bytes; peak process RSS 227 MiB; complete fixture workflow 1,192 ms. These are local synthetic measurements, not production performance guarantees.
- The fixture workflow stages a suggestion without writing, explicitly generates/saves XML, rejects a stale second save, keeps the finding open until verification, resolves only the edited occurrence, preserves media bytes, and resumes after a simulated interruption.
- Recovery tests cover corrupt snapshots/checkpoints, dead lock owners and recovery gates, live owners with old timestamps, source changes before publication, source/configuration/boundary invalidation, and failed coverage preserving the previous snapshot.
- API/worker tests cover disabled local mode, foreign origins, malformed queries/scopes, fixed detached process arguments, early boot failure, run identifiers, and reads that never start scans.
- Historical scheduler verification: the former LaunchAgent template passed `plutil -lint`; no agent was installed and live sleep/wake behavior was not tested. The owner subsequently replaced this approach with standalone Node.js scheduling; OS installation and sleep/wake acceptance are no longer part of task 6.3.
- Private derived data is under ignored `.history/curation/`; it is not a public asset or a prerendered findings payload. No classifier, geocoder, or network is used by the scanner.
