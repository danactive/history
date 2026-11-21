## 1. Detail synchronization

- [x] 1.1 Update `useMemory` to set details from the selected item and guard initial synchronization by item reference; verify navigation through the selection coordinator updates the heading and filename in both directions for photos from different albums sharing an XML ID.
- [x] 1.2 Refresh details when the current item object is replaced in visible results; verify matching-ID replacements with automatic initial view marking both enabled and disabled in `useMemoryAndMapFilter.vitest.tsx`.

## 2. Integration verification

- [x] 2.1 Run `rtk npx vitest run src/hooks/__tests__/useMemoryAndMapFilter.vitest.tsx src/components/SplitViewer/__tests__/SplitViewer.color.vitest.tsx src/hooks/__tests__/useSelectionCoordinator.vitest.tsx` and confirm all targeted tests pass.
- [x] 2.2 Run `rtk npx tsc --noEmit` and `rtk git diff --check`; confirm no type errors or whitespace errors.
- [x] 2.3 Verify left/right navigation on `/dan/today` across the matching-ID photos and confirm the location heading, filename, and presence or absence of people details follow the displayed photo.

## Verification record

These tasks were completed during the bug-fix work preceding this OpenSpec change. The targeted run passed 26 tests across three files; TypeScript and diff checks passed. No full production build or full test-suite run is claimed.

Browser verification on the October 10 Today results reproduced the stale heading before the fix. After the fix, right-arrow navigation from `2023-10-10-50.jpg` to `2021-10-10-23.jpg` updated the heading from Lyme Grove to L'Opera Rooms & Suite and removed the previous people details. Left-arrow navigation restored the first photo's heading, filename, and people details. Both source items carry XML ID `101000`. Wraparound from the last photo to the first also updated the details.
