# photo-details Specification

## Purpose

Keep the shared photo viewer's descriptive details aligned with the selected photo, including Today results assembled from multiple albums.

## Requirements

### Requirement: Details follow photo navigation across albums

The viewer SHALL render the selected photo's location heading and filename, along with its people/age details and reference when available. Moving between different photos SHALL update these details even when the photos share an album-local XML ID. Details absent from the selected photo SHALL NOT remain from the previous photo.

#### Scenario: Next photo shares the previous photo's XML ID
- **WHEN** the user presses the right arrow on Today and advances to a photo from another album with the same XML ID
- **THEN** the heading and filename describe the newly displayed photo
- **AND** optional people and reference details reflect that photo

#### Scenario: Return to a photo sharing the current photo's XML ID
- **WHEN** the user presses the left arrow to return to the preceding photo with the same XML ID
- **THEN** the details return to that preceding photo's values
- **AND** repeating navigation in either direction continues to update the details

### Requirement: Details refresh when the visible photo is replaced

When the current photo is removed from the visible results, the detail panel SHALL reflect the replacement at the gallery's valid current index, falling back to the first visible photo when the index is invalid. Sharing an XML ID with the removed photo SHALL NOT suppress this update. This behavior SHALL also apply when automatic initial view marking is disabled.

#### Scenario: Replacement with a matching ID
- **WHEN** the visible results replace the current photo with a different photo carrying the same XML ID
- **THEN** the heading and filename reflect the replacement photo
- **AND** the update occurs with automatic initial view marking either enabled or disabled
