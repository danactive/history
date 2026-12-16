## Context

See proposal.md for the user-visible failure. `useMemory` receives the visible item array and supplies the detail panel; `useSelectionCoordinator` invokes its `setViewed` callback during photo selection. Both `2023-10-10-50.jpg` and `2021-10-10-23.jpg` in the reported Today results have XML ID `101000` despite belonging to different albums.

The previous detail-state equality check used only that ID. This design records the already implemented choice of comparison semantics for the shared hook.

## Goals / Non-Goals

**Goals:** Ensure detail-state deduplication never treats two different photo objects as the same selected photo solely because their album-local IDs match.

**Non-Goals:** Introduce a global ID format or change selection, viewed-history, map, URL, or XML contracts.

## Decisions

- Store the selected item directly with `setDetails(item)`. React can still skip updates for an identical object reference. Comparing only XML IDs is invalid across albums; introducing composite IDs throughout the app is unnecessary for this bounded fix.
- Track the last viewed item object for the initial-detail synchronization guard. A replacement object must refresh details even if its ID matches the previous item.
- When automatic initial view marking is disabled, use object membership in the visible array to decide whether the current detail item remains available; otherwise resolve the replacement through the gallery index and existing first-item fallback.
- Keep viewed-history keys unchanged. This change addresses the displayed details, not the broader identity model.

## Risks / Trade-offs

- [Recreated item objects trigger detail refreshes] → Accept the refresh so new metadata is displayed; the existing same-object guard avoids redundant updates for stable items.
- [Album-local IDs remain in other consumers] → Do not claim global identity collisions are solved. Regression coverage targets detail rendering through the existing coordinator and visible-list replacement.

## Migration Plan

No data migration is required. The fix is already in the shared hook. Rollback would restore the previous detail comparison logic and reintroduce the reported behavior.
