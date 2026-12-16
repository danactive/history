# Album Editor

## Purpose

Define the local Album Editor's reviewed classification metadata action and accessible editing layout.

## Requirements

### Requirement: Explicit classifier reference action

The Album Editor SHALL label each available classification suggestion action **Ref**. Activating it SHALL append the suggestion's description value to the pending photo description without duplicating an existing value, set `ref.name` to the selected suggestion's name, and set `ref.source` to `wikipedia`, replacing any previous reference. Classification alone MUST NOT change metadata. Pending edits SHALL be persisted only through an explicit Save XML action.

#### Scenario: Apply a reviewed classification

- **GIVEN** a successful classification displays a suggestion
- **WHEN** the user activates its Ref button
- **THEN** the pending description includes that suggestion's description value
- **AND** the reference name is the suggestion's name and its source is Wikipedia
- **AND** the album XML remains unchanged until the user saves it

#### Scenario: Apply the same suggestion again

- **WHEN** the user activates Ref for a suggestion already present in the description
- **THEN** the description is not duplicated and the Wikipedia reference is set to that suggestion

#### Scenario: Review without applying

- **WHEN** classification results appear without the user activating Ref
- **THEN** description and reference metadata remain unchanged

### Requirement: Reachable editor panel controls

The Album Editor SHALL constrain its two-column editing area to the viewport space remaining below its toolbar. The thumbnail list and right editing panel SHALL scroll independently when their content exceeds that space. The bottom of the right panel MUST remain reachable, including classification results and generated XML, without being clipped below the viewport.

#### Scenario: Scroll a long editing panel

- **GIVEN** the selected photo's editing panel is taller than the available viewport space
- **WHEN** the user scrolls the right panel to its bottom
- **THEN** its final control or generated XML output is visible and reachable
- **AND** the toolbar remains visible

#### Scenario: Resize the viewport

- **WHEN** the viewport height changes
- **THEN** the editing area fits the remaining space below the toolbar and both columns retain access to their full content

### Requirement: Direct XML saving

The Album Editor SHALL always display the green Save XML button when a photo is selected. Save XML SHALL generate XML from the current pending album edits and save it without requiring Generate XML first. Generate XML SHALL remain an optional preview action that does not save. Existing revision checks and save error reporting SHALL remain in effect.

#### Scenario: Save without preview

- **GIVEN** the user has edited photo metadata without generating XML
- **WHEN** the user activates Save XML
- **THEN** the current pending edits are serialized and saved and the save outcome is displayed

#### Scenario: Save after editing a previewed album

- **GIVEN** the user generated an XML preview and then changed metadata
- **WHEN** the user activates Save XML
- **THEN** the saved XML contains the latest edits rather than the earlier preview

