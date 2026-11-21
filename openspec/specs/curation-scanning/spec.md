# curation-scanning Specification

## Purpose

Analyze local library metadata independently of page rendering and provide durable, trustworthy curation results through scheduled and manual scans in a standalone local Node.js process.

## Requirements

### Requirement: Standalone local scans

The scanner SHALL support full and incremental analysis of configured local metadata without a running browser, Next.js server, internet connection, or classifier. It SHALL write derived scan state only and MUST NOT repair XML, regenerate media, or alter originals. Inbox rendering SHALL read stored findings without starting a library-wide scan.

#### Scenario: Offline full analysis
- **WHEN** a full scan runs with the app and classifier stopped and internet unavailable
- **THEN** metadata analysis completes using local sources and available boundary data
- **AND** XML and original/generated media remain byte-for-byte unchanged

#### Scenario: Open a large inbox
- **WHEN** the owner opens or filters stored findings
- **THEN** the page receives a bounded result page and no full-library analysis starts

### Requirement: Opt-in Node.js scheduling

Scheduling SHALL use an explicitly started standalone Node.js process without requiring an OS scheduler, browser, or Next.js server. It SHALL validate configuration and source access before scanning, run once on startup, then request hourly scans at a configurable minute (default 15). Each invocation SHALL choose full analysis when the last successful full scan is at least seven days old or absent, and incremental analysis otherwise. Only a successful full scan SHALL reset that due date.

Delayed timer callbacks SHALL trigger one invocation rather than replay all missed intervals. The scheduler SHALL wait for its scan invocation to finish before scheduling the next future hourly slot. It SHALL NOT wake the computer or prevent sleep. No scheduled work SHALL occur while the process is stopped. Documentation SHALL explain starting, stopping, terminal logs, restart behavior, and persistent status inspection.

#### Scenario: Delayed process resumes
- **WHEN** several hourly slots pass while the Node.js process is suspended or its scan is still running
- **THEN** the scheduler does not replay a backlog or overlap its scan invocations
- **AND** after the invocation completes it schedules the next future hourly slot

#### Scenario: Full scan overdue
- **WHEN** the next scheduled invocation finds no successful full scan within seven days
- **THEN** it chooses full analysis instead of incremental analysis
- **AND** only a successful full scan resets that due date

#### Scenario: Explicit start and restart
- **WHEN** the owner starts or restarts the scheduler command
- **THEN** it validates setup and requests one immediate scan before entering the hourly schedule
- **AND** building the app or opening the inbox does not install or start a scheduled job

#### Scenario: Stop the scheduler
- **WHEN** the scheduler receives SIGINT or SIGTERM
- **THEN** any pending timer is canceled and no further scheduled scans begin
- **AND** any active scan is allowed to finish before the process exits

#### Scenario: Scan failure
- **WHEN** a scheduled scan fails
- **THEN** the failure is reported and the existing last-good snapshot remains available
- **AND** the scheduler attempts another scan at the next hourly slot

### Requirement: Manual requests and exclusive workers

Scan now SHALL offer incremental and full modes; Recheck SHALL target affected sources and their dependent results. Manual requests SHALL return promptly with run status rather than wait for analysis. Only one worker per library SHALL publish results at a time. Overlapping requests SHALL coalesce into a bounded follow-up request, preserving requested full coverage. Sleep alone SHALL NOT cause an active worker to lose ownership.

#### Scenario: Manual request during a scheduled run
- **WHEN** the owner requests a full scan while an incremental scan is active
- **THEN** the existing run remains visible and one follow-up full request is retained without launching a competing writer

#### Scenario: Worker cannot start
- **WHEN** local runtime or source configuration prevents startup
- **THEN** the owner sees the failure and existing results remain available

### Requirement: Resumable and dependency-aware analysis

Incremental analysis SHALL detect source additions, changes, removals, detector/configuration changes, and boundary changes. It SHALL recompute affected shared place interpretation and aggregate tag coverage so its resulting findings equal full analysis for the same inputs. Interrupted runs SHALL reuse valid completed checkpoints and invalidate changed ones. Sources changed during analysis SHALL NOT be published as freshly checked against their new contents.

#### Scenario: Change affects other albums
- **WHEN** a tag configuration or album update changes the coverage median or shared place interpretation
- **THEN** incremental analysis updates findings for every dependent album even if its XML is unchanged

#### Scenario: Resume after interruption
- **WHEN** a worker terminates after completing part of the library and a later invocation resumes
- **THEN** unchanged completed work is reused, changed work is recomputed, and ownership is recovered only after the previous worker is verified to have exited

#### Scenario: Source changes during scanning
- **WHEN** album content changes after analysis but before publication
- **THEN** the scanner retries affected work or reports incomplete coverage instead of publishing stale findings as current

### Requirement: Reliable snapshots and visible coverage

The inbox SHALL distinguish not scanned, running, complete, incomplete, and failed states, displaying progress, last successful scan time, mode, and coverage failures. Results SHALL publish atomically. An incomplete or failed scan SHALL retain the last complete snapshot with a visible warning; absence of a complete snapshot SHALL NOT be displayed as a clean library. Source unavailability SHALL NOT be treated as deletion.

#### Scenario: One gallery becomes unreadable
- **WHEN** a previously scanned gallery cannot be read during a run
- **THEN** its prior findings remain in the last complete results with a coverage warning
- **AND** the run does not claim that gallery is clean or remove it as deleted

#### Scenario: First scan fails
- **WHEN** the first scan fails before complete results exist
- **THEN** the inbox explains the failure/incomplete coverage rather than showing zero issues found

#### Scenario: Confirmed removal
- **WHEN** a successful source inventory confirms an album was removed
- **THEN** the next complete results remove its findings

### Requirement: Private derived state and protected local controls

Scan results, checkpoints, and operational state SHALL remain in ignored local application storage outside publicly served/build-generated data. Local scan mutation requests SHALL validate allowed operations and source identifiers and reject cross-origin requests. Unsupported hosted operation SHALL not expose the index or execute local jobs. Removing derived state SHALL permit rebuilding findings without an XML migration.

#### Scenario: Rebuild and privacy
- **WHEN** derived state is removed and a full scan is requested locally
- **THEN** findings are reconstructed from authoritative metadata
- **AND** private results are not published as static assets or MCP resources

#### Scenario: Cross-origin trigger
- **WHEN** another origin attempts to trigger a local scan endpoint
- **THEN** the request is rejected and no worker is started
