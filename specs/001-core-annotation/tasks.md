# Tasks: AA-001 Core Freeform Audio Annotation

**Status:** Proposed; tasks are not authorization to skip plan review.

## Phase 0 — Specification and architecture closure

- [ ] T001 Review constitution and AA-001 requirements with maintainer. (Constitution, all FRs)
- [ ] T002 Decide representation of multi-speaker shared utterances versus separate speaker-specific overlapping segments. (FR-017, FR-018)
- [ ] T003 Define stable IDs, unknown/unassigned attribution, and speaker merge/link semantics. (FR-020–FR-027)
- [ ] T004 Evaluate waveform/audio libraries, licenses, long-file performance, and region editing. (FR-007–FR-008, NFR-005)
- [ ] T005 Define supported audio formats and unsupported-format behavior. (FR-002–FR-006)
- [ ] T006 Define SQLite schema, migration policy, and audit/undo consistency model. (FR-039–FR-041, NFR-003, NFR-007)
- [ ] T007 Define versioned JSON/JSONL and ZIP package contracts with round-trip examples. (FR-046–FR-051)
- [ ] T008 Threat-model local server, imported projects, ZIP handling, and audio asset paths. (NFR-001–NFR-004)
- [ ] T009 Approve implementation plan and Slice 0 scope. (All)

## Phase 1 — Foundation (only after Phase 0 approval)

- [ ] T010 Initialize Node.js project and reproducible development scripts.
- [ ] T011 Add lint, format, unit-test, integration-test, and CI workflows.
- [ ] T012 Add domain types and validation for project, recording, speaker, segment, text, and audio event.
- [ ] T013 Add SQLite connection layer and versioned migrations.
- [ ] T014 Add loopback-only server bootstrap and safe project-root path handling.
- [ ] T015 Add synthetic fixtures and baseline architecture/ADR documentation.

## Phase 2 — Manual annotation vertical slice

- [ ] T016 Import one supported local audio recording and persist metadata/hash.
- [ ] T017 Play, pause, seek, and show current playback time.
- [ ] T018 Display shared waveform and time ruler with zoom/navigation.
- [ ] T019 Create/edit/delete speech intervals with millisecond precision.
- [ ] T020 Add/remove multiple speaker links on overlapping intervals.
- [ ] T021 Support unassigned and unknown speaker attribution.
- [ ] T022 Add manual text to a segment and persist text status.
- [ ] T023 Add audio event lanes and overlapping time-bounded events.

## Phase 3 — Integrity and productivity

- [ ] T024 Implement autosave and visible persistence status.
- [ ] T025 Implement audit history and undo/redo with consistency tests.
- [ ] T026 Add bookmarks, timestamped notes, review filters, and shortcuts.
- [ ] T027 Add voice-reference attachment and provenance metadata.
- [ ] T028 Add validated JSON/JSONL export and import.
- [ ] T029 Add safe ZIP package export/import, path validation, hash checks, and conflict detection.
- [ ] T030 Add compatibility fixtures for the syrian-asr-rnd interchange contract.

## Phase 4 — Acceptance and release readiness

- [ ] T031 Automate AS-001 through AS-013 where practical.
- [ ] T032 Perform accessibility and keyboard-only review.
- [ ] T033 Perform privacy/network behavior verification.
- [ ] T034 Perform long-recording performance tests with synthetic or distributable audio.
- [ ] T035 Produce user documentation, known limitations, and release checklist.

## Definition of done

A task is done only when:
- its linked requirements are satisfied;
- code and tests are committed on a feature branch;
- tests are actually run and results recorded;
- docs/schema/export contracts are updated where applicable;
- privacy and data integrity implications are reviewed;
- no unapproved scope has been introduced.
