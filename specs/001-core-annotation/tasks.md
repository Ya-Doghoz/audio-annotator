# Tasks: AA-001 Core Freeform Audio Annotation

Status: Active — execution proceeds incrementally; no maintainer approval phase.

Legend: [x] implemented and verified by current automated checks; [ ] not complete.

Tasks may be refined as implementation reveals details. Maintain requirement traceability without routine sign-off.

## Phase 0 — Engineering discovery
- [ ] T001 Confirm product invariants from the constitution and AA-001 requirements. (All FRs)
- [ ] T002 Preserve separate speaker-specific segments for ordinary overlap; allow multi-speaker links only for shared/ambiguous vocal events. (FR-017, FR-018)
- [ ] T003 Define stable IDs, unknown/unassigned attribution, and auditable speaker linking. (FR-020–FR-027)
- [ ] T004 Select a maintained waveform/audio approach for local files and region editing; record material trade-offs. (FR-007–FR-008, NFR-005)
- [ ] T005 Select a conservative initial audio format policy and unsupported-format behavior. (FR-002–FR-006)
- [ ] T006 Define SQLite schema, migrations, and transaction boundaries. (FR-039–FR-041, NFR-003, NFR-007)
- [ ] T007 Define versioned native data contracts and round-trip fixtures incrementally. (FR-046–FR-051)
- [ ] T008 Threat-model local server, imported projects, archives, and audio paths. (NFR-001–NFR-004)

## Phase 1 — Foundation
- [x] T010 Initialize Node.js project and reproducible scripts.
- [x] T011 Add reproducible syntax checks, unit tests, and CI workflow.
- [x] T012 Add domain validation for time ranges, speaker links, transcript text, and review status.
- [x] T013 Add SQLite connection layer and versioned migrations.
- [x] T014 Add loopback-only server bootstrap and safe project-root path handling.
- [x] T015 Add synthetic database fixtures and baseline architecture decision documentation.

## Phase 2 — Manual annotation vertical slice
- [x] T016 Import one supported local audio recording and persist metadata/hash.
- [x] T017 Play, pause, seek, and show current playback time.
- [ ] T018 Display shared waveform and time ruler with zoom/navigation.
- [x] T019 Create/edit/delete speech intervals with millisecond precision.
- [x] T020 Add/remove multiple speaker links on overlapping intervals.
- [ ] T021 Support unassigned and unknown speaker attribution.
- [x] T022 Add manual text to a segment and persist text status.
- [ ] T023 Add audio event lanes and overlapping time-bounded events.
  - [x] T023a Persist time-bounded audio events with the initial category taxonomy, optional description/confidence, review status, and a CRUD API. (FR-035, FR-036, FR-038; backend — Issue #3)
  - [ ] T023b Display event lanes on the timeline. (FR-034; frontend — Issue #9)

## Phase 3 — Integrity and productivity
- [x] T024 Implement debounced autosave and visible persistence status for speech segments.
- [ ] T025 Implement audit history and undo/redo with consistency tests.
- [ ] T026 Add bookmarks, timestamped notes, review filters, and shortcuts.
- [ ] T027 Add voice-reference attachment and provenance metadata.
- [ ] T028 Add validated JSON/JSONL export and import.
- [ ] T029 Add safe ZIP export/import, path validation, hash checks, and conflict detection.
- [ ] T030 Add compatibility fixtures for the syrian-asr-rnd interchange contract.

## Phase 4 — Acceptance and release readiness
- [ ] T031 Automate AS-001 through AS-013 where practical.
- [ ] T032 Perform accessibility and keyboard-only review.
- [ ] T033 Verify privacy and network behavior.
- [ ] T034 Perform long-recording performance tests with synthetic/distributable audio.
- [ ] T035 Produce user documentation, known limitations, and release checklist.

## Definition of done
A task is done only when linked requirements are satisfied, code/tests are committed on a feature branch, tests are actually run and recorded, docs/contracts are updated, privacy/data integrity are reviewed, and no unapproved scope is introduced.

Execution rule: once a task is sufficiently understood, implement it. A draft label, non-blocking open question, or unchecked prior task is not a reason to stop.

- [x] Add waveform zoom controls (1×–64×), horizontal navigation, and viewport-aware range selection.
- [x] Preserve segment overlays and playback position while zooming and navigating the waveform.
- [x] Add unit tests for waveform viewport math and pointer-to-time mapping.
