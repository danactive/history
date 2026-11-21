## Why

On Today, arrow-key navigation could advance the photo while leaving the heading and filename on the previous photo. Album-local XML IDs can repeat across albums, so treating those IDs as globally unique incorrectly suppresses detail updates.

## What Changes

- Keep the location heading, people/age details, filename, and reference aligned with the selected photo when navigating in either direction, including across albums with matching XML IDs.
- Refresh details when the visible photo is replaced by another photo with the same ID, including when automatic initial view marking is disabled.
- Record the implemented fix and its automated and browser verification.

## Capabilities

### New Capabilities

- `photo-details`: Selected-photo detail synchronization in the shared viewer, including Today results spanning albums.

### Modified Capabilities

None.

## Impact

- Implementation: `src/hooks/useMemory.tsx`; regression coverage: `src/hooks/__tests__/useMemoryAndMapFilter.vitest.tsx`.
- No new dependencies, XML metadata edits, filesystem media changes, MCP changes, or classifier changes.
- Non-goals: redesigning global item identity, viewed-history keys, selection coordination, map behavior, keyboard handling, or Today date filtering.
- The code fix was completed before this change was created; these artifacts document that completed work.
