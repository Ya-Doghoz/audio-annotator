# Implementation Plan: AA-001 Core Freeform Audio Annotation

**Status:** Draft — architecture decisions require review before product implementation.

## 1. Proposed V1 architecture

- **Runtime:** Node.js local server bound to loopback only (`127.0.0.1`).
- **Frontend:** Desktop-first browser UI; responsive layout for limited mobile use.
- **Persistence:** SQLite through a repository/data-access layer and explicit schema migrations.
- **Audio storage:** Files on local disk under a managed project directory; never store full audio blobs in SQLite.
- **Playback:** Browser audio element with local range-capable serving; playback speed controls.
- **Waveform:** Evaluate WaveSurfer.js and at least one alternative against license, long-file memory use, multi-channel behavior, zoom, and region editing before selection.
- **Exchange:** Versioned JSON/JSONL plus ZIP package. Native database is an implementation detail, not the only export format.
- **Testing:** Unit tests for domain invariants, integration tests for persistence/import/export, and browser-level acceptance tests for timeline interactions.

No product framework or waveform dependency is selected by this plan yet. A decision record must justify each major dependency before it is added.

## 2. Domain model proposal

Core entities:
- Project
- Recording
- AudioAsset
- SpeakerIdentity
- SpeakerVoiceReference
- AnnotationSegment
- SegmentSpeaker (many-to-many)
- TranscriptText (segment-linked, extensible to word-level)
- AudioEvent
- EventCategory
- Bookmark
- TimestampedNote
- AnnotationRevision/AuditEntry
- SchemaMigration

Important distinction:
- A speech segment is a timed utterance annotation; speaker assignment is a separate relation.
- Ordinary simultaneous utterances should be represented as separate speaker-specific segments, each with independent optional text.
- A segment may be unassigned while being annotated.
- A segment may link to more than one speaker for genuinely shared/ambiguous vocal events, without combining distinct utterance text.
- Multiple segments can overlap arbitrarily.
- An audio event is a separate timed annotation lane and may overlap any speech segment.
- Speaker identity, display label, and optional voice reference are separate concepts.
- Unknown attribution is represented explicitly, not by inventing a real identity.

The schema and UI must preserve both independent overlapping speech and the optional multi-speaker association without forcing the annotator into either representation.

## 3. Suggested package layout

```text
audio-annotator/
  .github/
    agents/
    workflows/
    pull_request_template.md
  .specify/
    memory/constitution.md
    templates/
  docs/
    AI_SDLC.md
    architecture/
    decisions/
    data-contracts/
  specs/
    001-core-annotation/
      spec.md
      plan.md
      tasks.md
  src/
    server/
    client/
    domain/
    persistence/
    audio/
  tests/
    unit/
    integration/
    e2e/
  scripts/
```

This is a proposed layout, not a requirement to create every directory immediately.

## 4. Privacy and security

- Bind the server to loopback; reject non-loopback host binding by default.
- Do not include telemetry or remote requests in the first release.
- Treat imported ZIP files and audio metadata as untrusted input.
- Prevent ZIP path traversal, symlink escape, oversized decompression, duplicate path, and hash mismatch.
- Use project-relative paths and validate every resolved asset path stays within the project root.
- Never execute imported scripts or project-provided code.
- Do not place audio in Git or CI artifacts.
- Avoid logging transcript contents or sensitive file paths by default.
- Make export inclusion of audio explicit and visible.

## 5. Verification strategy

### Domain/unit
- Segment interval validity.
- Arbitrary overlap.
- Many-to-many speaker assignment.
- Unknown/unassigned states.
- Stable IDs independent of display names.
- Optional text and independent text review state.
- Event overlap with speech and other events.

### Persistence/integration
- Save/reopen project.
- Transaction rollback on failed writes.
- Migration from previous schema versions.
- Voice-reference asset linkage and hash verification.
- Export/import round trip preserving IDs, timing, text, speaker links, events, and unknown fields where supported.
- Conflict detection without silent overwrite.

### UI/e2e
- Time-first and speaker-first annotation flows.
- Unassigned segment creation.
- Two- and three-speaker overlapping lanes.
- Event lane overlapping speech.
- Keyboard controls do not hijack text entry.
- Undo/redo after multi-step edits.
- Large recording remains usable with waveform caching/lazy rendering.

### Security
- ZIP traversal and decompression bomb tests.
- Malformed metadata and unsupported codec handling.
- Localhost binding and no outbound network behavior.
- Project path traversal tests.

## 6. Delivery slices

1. **Slice 0 — Foundation:** repository governance, CI, app skeleton, test harness, schema/migration framework.
2. **Slice 1 — Projects and playback:** project/recording import, metadata, local playback, safe asset paths.
3. **Slice 2 — Timeline and segments:** waveform, time ruler, selection, create/edit intervals, arbitrary overlap.
4. **Slice 3 — Speakers and text:** stable identities, unknown/unassigned, references, manual transcript.
5. **Slice 4 — Audio events:** event categories and independent overlapping event lanes.
6. **Slice 5 — Quality/review:** autosave, audit, undo/redo, bookmarks, notes, review filters, shortcuts.
7. **Slice 6 — Interchange:** versioned JSONL and portable ZIP, validation, conflict detection, research-repo contract.

Each slice must have its own task list, tests, and acceptance evidence. Do not start a later slice while its data contracts depend on unresolved decisions from an earlier slice.

## 7. Risks

- Browser waveform rendering may consume substantial memory on long recordings.
- Audio codec support varies by browser and OS.
- Overlap semantics can be lost if the model uses one speaker per segment.
- Undo/redo can diverge from audit history unless operations are modeled consistently.
- Portable project transfer can create conflicts if two copies are edited independently.
- Voice references and embeddings are sensitive biometric-adjacent data and need explicit local handling.
- A too-large first release risks delaying a usable manual annotation workflow.

## 8. Plan exit criteria

Before implementation beyond the foundation slice:
- All open decisions affecting schema are resolved or explicitly represented as extensible design choices.
- The chosen waveform/audio dependencies have license and performance evidence.
- Schema diagram and JSON interchange examples are reviewed.
- Slice 0 tasks and acceptance tests are agreed.


## 9. Foundation implementation decisions

The first runtime slice uses:
- **Node.js 22+ and Express 5** for a small loopback-only local HTTP server.
- **better-sqlite3** for transactional local metadata operations. Schema changes are tracked in `schema_migrations`.
- **Vanilla browser JavaScript and CSS** rather than a frontend framework, keeping the first release dependency-light.
- **Native HTML audio playback** and a Canvas waveform generated with the Web Audio API. The initial browser decoder skips waveform decoding above 150 MB to avoid excessive memory use; playback remains available.
- **Multer** for bounded local audio import (512 MB maximum), with extension allowlisting, random stored filenames, and SHA-256 integrity hashes.
- **Node's built-in test runner** for domain and SQLite invariants.

These choices are pragmatic for the first usable slice. The waveform strategy must be replaced or augmented with streaming/precomputed peak data before claiming support for very long recordings. Audio-event lanes, project packaging, import/export, and full audit/undo remain subsequent slices.
