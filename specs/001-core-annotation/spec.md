# Feature Specification: Core Freeform Audio Annotation

**Feature ID:** AA-001  
**Status:** Active — implementation in progress  
**Version:** 0.3.0  
**Created:** 2026-11-29

## 1. Problem

Users need a local tool to inspect recordings and create precise, human-reviewed annotations for speech, speakers, transcripts, overlapping voices, and non-speech audio events. The tool must be useful before any ASR or diarization model exists. Manual annotation is the initial workflow; future models may assist without taking control away from the annotator.

## 2. Goals

- Create and manage local annotation projects and recordings.
- Display one shared waveform/time ruler with independently editable annotation lanes.
- Support arbitrary overlapping speech from one, two, three, or more speakers.
- Support unrestricted annotation order: time-first, speaker-first, unassigned-first, text-first, and later correction.
- Maintain stable speaker identities and optional voice-reference recordings.
- Permit unknown or unresolved speaker identity.
- Attach manually entered text to timed speech segments.
- Annotate non-speech audio events/noise independently from speaker tracks.
- Autosave edits, maintain an audit history, and provide undo/redo.
- Import/export portable, versioned project and annotation packages.
- Remain local-first with no automatic network transfer of audio or annotations.

## 3. Non-goals for V1

- Training ASR, diarization, speaker embedding, or sound-event models.
- Automatic transcription or automatic diarization as a required capability.
- Cloud-hosted collaboration or simultaneous multi-device editing.
- Automatic speaker identity merging.
- Automatic denoising, source separation, or audio enhancement.
- Word-level forced alignment as a required capability.
- Mobile-first editing; mobile responsiveness is desirable, but desktop is the primary target.

## 4. Users and primary journeys

### U1 — Annotator reviewing a lecture
Imports a recording, listens, creates speaker tracks, marks speech intervals, enters text, adds notes/bookmarks, and exports reviewed annotations.

### U2 — Annotator handling overlapping conversation
Selects a time range containing multiple voices, adds two or more speakers, creates independent speaker-specific utterance segments that may overlap, and transcribes each voice separately where intelligible.

### U3 — Annotator encountering a new/unknown voice
Creates a new speaker identity with no reference, or marks identity unresolved. Later adds a voice reference or links the identity to an established speaker without losing segment history.

### U4 — Annotator labeling environmental sound
Marks a time interval as fan noise, traffic, static, laughter, applause, or another event while speech may continue on other tracks.

### U5 — Research workflow exchanging data
Exports annotation JSONL/manifest and a portable project package, then imports compatible annotation data into a separate research/training workflow.

## 5. Functional requirements

### Project and recording management
- **FR-001:** The system MUST allow creating, opening, renaming, and closing local projects.
- **FR-002:** The system MUST import supported audio files without embedding audio bytes in SQLite.
- **FR-003:** The system MUST retain original file identity and metadata, including duration, sample rate, channel count, codec/container where available, and content hash.
- **FR-004:** The system MUST support project-level metadata such as title, course/subject, institution, date, and freeform notes; all fields are optional.
- **FR-005:** The system MUST detect missing or changed audio assets when opening/importing a project.

### Playback and timeline
- **FR-006:** The system MUST provide playback, pause, seeking, current-time display, and adjustable playback speed.
- **FR-007:** The system MUST display a shared waveform and time ruler with zoom and horizontal navigation.
- **FR-008:** The system MUST support accurate creation and adjustment of time intervals.
- **FR-009:** The system MUST allow selection of arbitrary ranges independently of speaker assignment.
- **FR-010:** The system MUST preserve millisecond or better timing precision in stored annotations, without rounding away source precision.

### Freeform annotation
- **FR-011:** The system MUST support creating speech segments by selecting a time range first and assigning speaker(s) later.
- **FR-012:** The system MUST support selecting a speaker first and drawing one or more segments on that speaker's lane.
- **FR-013:** The system MUST support creating a segment without a speaker assignment and assigning it later.
- **FR-014:** The system MUST allow text to be entered before or after speaker assignment.
- **FR-015:** The system MUST allow any segment's start/end, text, speaker links, type, and status to be edited independently.
- **FR-016:** The system MUST NOT impose a fixed maximum number of speakers in a recording.
- **FR-017:** The system MUST permit overlapping speaker-specific speech segments, including any number of simultaneous speakers.
- **FR-018:** The data model MUST allow a segment to have zero, one, or multiple speaker associations when needed. The ordinary representation for distinct simultaneous utterances MUST be separate speaker-specific segments, each with its own optional transcript text; a multi-speaker association may be used for a genuinely shared or unresolved vocal event, but MUST NOT force distinct words from different speakers into one transcript field.
- **FR-019:** The system MUST distinguish speech, uncertain speech, and non-speech vocalization where useful, without requiring every audio interval to be annotated.

### Speaker identities and references
- **FR-020:** Every speaker identity MUST have a stable internal ID independent of display label/name.
- **FR-021:** The user MUST be able to set/change display labels (e.g. Speaker 1, A, Lecturer) without changing the stable identity ID.
- **FR-022:** The system MUST support newly encountered speakers with no voice reference.
- **FR-023:** The system MUST support unresolved/unknown speaker attribution without forcing creation of a known identity.
- **FR-024:** The system MUST allow one or more audio excerpts to be attached as voice references to a speaker identity.
- **FR-025:** Voice references MUST retain provenance and must not be treated as verified biometric embeddings unless an explicit model later computes them.
- **FR-026:** The system MUST support later linking/merging speaker identities through an explicit, reversible or auditable operation; automatic silent merging is prohibited.
- **FR-027:** Speaker profiles MAY include optional notes and descriptive metadata, but the application MUST NOT infer real-world identity from voice.

### Transcript text
- **FR-028:** The system MUST allow manually entered text on speech segments from V1.
- **FR-029:** Text MUST be independently editable and linked to segment timing and speaker attribution.
- **FR-030:** The system MUST support text status values such as draft, uncertain, reviewed, and unintelligible.
- **FR-031:** The system SHOULD support language/script metadata per segment and mixed-language text.
- **FR-032:** The schema SHOULD allow later word-level text/timing without breaking segment-level annotations.
- **FR-033:** Automatic ASR is explicitly deferred; no ASR model or external transcription API is required in V1.

### Audio events and noise
- **FR-034:** The system MUST provide event lanes separate from speaker lanes.
- **FR-035:** The system MUST support time-bounded non-speech audio events that can overlap speech and other events.
- **FR-036:** The system MUST include configurable event categories with initial examples: environmental noise, mechanical noise, traffic, wind, static/interference, music, laughter, cough, applause, impact/knock, alarm/ring, and other/unknown.
- **FR-037:** The user MUST be able to add a custom event category and optional freeform description.
- **FR-038:** The system MUST distinguish event category from annotation confidence/review status.

### Review, quality, and productivity
- **FR-039:** The system MUST autosave accepted edits and provide visible save/error state.
- **FR-040:** The system MUST maintain an audit log for meaningful annotation edits.
- **FR-041:** The system MUST provide undo/redo for supported editing operations.
- **FR-042:** The system SHOULD provide bookmarks and timestamped notes.
- **FR-043:** The system SHOULD provide review filters for unassigned speakers, unknown identities, uncertain text, overlap, low confidence, and incomplete annotations.
- **FR-044:** The system SHOULD support keyboard shortcuts that do not trigger while focus is in text-entry controls.
- **FR-045:** The system SHOULD support batch operations with explicit preview/confirmation where they affect multiple annotations.

### Import/export and interoperability
- **FR-046:** The system MUST provide documented, versioned JSON/JSONL export for projects, recordings, speakers, segments, events, and transcript text.
- **FR-047:** The system MUST provide a portable ZIP project package containing database backup, manifest, and referenced audio assets when selected by the user.
- **FR-048:** The system MUST validate package paths, file hashes, schema version, and required fields before import.
- **FR-049:** The system MUST detect import conflicts and MUST NOT silently overwrite an existing project or newer annotation.
- **FR-050:** The system MUST preserve stable IDs and unknown fields where forward-compatible import is possible.
- **FR-051:** The system MUST document an interchange contract suitable for the separate `syrian-asr-rnd` research repository.

## 6. Non-functional requirements

- **NFR-001 Privacy:** V1 performs no automatic upload, telemetry, analytics, or remote audio processing.
- **NFR-002 Local-first:** The app runs on localhost and works without a cloud account.
- **NFR-003 Data integrity:** Writes must be transactional; project backup/import must use safe SQLite backup or equivalent consistent snapshots.
- **NFR-004 Portability:** Project packages must be movable between desktop devices without sharing a live SQLite database.
- **NFR-005 Performance:** The UI must remain responsive for long recordings and large annotation sets; waveform generation/caching strategy must be evaluated during planning.
- **NFR-006 Accessibility:** Core controls must be keyboard-operable and have clear labels/focus states.
- **NFR-007 Maintainability:** Schema migrations, API contracts, and exported formats must be versioned and tested.
- **NFR-008 Compatibility:** V1 must not require an ASR model, GPU, Python, or network access for core manual annotation.

## 7. Data model invariants

- Speaker IDs are stable and never derived from mutable labels.
- A segment has a start and end time with start < end.
- Segment-to-speaker assignment is many-to-many, not a single speaker column.
- Ordinary overlapping speech is represented by separate utterance segments per speaker; each can carry its own transcript.
- Multi-speaker segment association is available for shared/ambiguous vocal events without merging distinct speaker transcripts.
- Speaker attribution has three effective states: `assigned` (one or more linked speakers), `unassigned` (no links; attribution still pending), and `unknown` (no links; the annotator explicitly reviewed the attribution and recorded that the speaker identity cannot be determined).
- Unknown attribution is a segment-level review state, never a synthetic speaker identity or sentinel UUID; it requires zero speaker links, and linking a speaker supersedes (resets) a previous unknown declaration.
- Segments created before this distinction existed (schema v1) migrate as unassigned; migration never fabricates unknown attributions.
- Segment-to-event association is not required; events are separate time-bounded annotations.
- Speech text is optional and may be empty, uncertain, or unintelligible.
- Multiple segments/events may overlap arbitrarily.
- Audio assets are external files referenced by relative, validated project paths and content hashes.
- Voice references are audio assets with explicit speaker linkage and provenance.
- Annotation review state is separate from speaker identity certainty and text certainty.

## 8. Acceptance scenarios

### AS-001 — Manual transcription without ASR
Given a local recording is open, when the annotator creates a speech segment and types text, then the text is saved with the segment timing even though no ASR model is installed.

### AS-002 — Two-speaker overlap
Given two speakers exist, when the annotator creates independent speech segments for both covering overlapping times, then both segments and their separate text remain independently visible, editable, and exportable.

### AS-003 — Three-speaker overlap
Given a selected range contains three voices, when the annotator creates separate speaker-specific utterance segments for each voice, then all three may overlap without a speaker-count restriction.

### AS-004 — Free annotation order
Given a recording is open, when the annotator creates a range before choosing a speaker, or chooses a speaker before drawing a range, then both workflows produce equivalent valid data.

### AS-005 — Unassigned segment
Given a segment is created without a speaker, when the project is saved and reopened, then the segment remains intact and appears in an unassigned review filter.

### AS-006 — New speaker without reference
Given a voice is encountered for the first time, when the annotator creates a new speaker identity without attaching a reference clip, then the identity can be used immediately.

### AS-007 — Unknown attribution
Given a voice is audible but cannot be attributed, when the annotator marks it unknown/unresolved, then the system does not force a known speaker assignment.

### AS-008 — Add reference later
Given a speaker identity exists, when the annotator attaches a voice reference later, then existing segments remain linked to the same stable identity.

### AS-009 — Noise under speech
Given a speaker is talking while a fan is audible, when the annotator creates a fan-noise event overlapping the speech segment, then both annotations are retained independently.

### AS-010 — Multiple speakers and event overlap
Given three speakers and an applause event overlap, when all are annotated, then export preserves all intervals and relationships.

### AS-011 — Editing and undo
Given a saved segment, when the annotator changes its boundaries and then undoes the change, then the original boundaries are restored and the audit history remains coherent.

### AS-012 — Portable export/import
Given a project contains audio, speakers, overlapping segments, text, and events, when it is exported and imported on another device, then IDs, timing, links, and files are preserved or a clear conflict/error is reported.

### AS-013 — Privacy
Given the app is used offline, when the user imports and annotates audio, then no audio or annotation is transmitted to any remote service.

## 9. Open decisions for planning

The plan must evaluate and document:
- Exact waveform library and license/maintenance status.
- Browser audio playback and waveform strategy for large files.
- Whether SQLite is accessed directly or through a repository/data-access layer.
- Project package layout and safe backup implementation.
- Audio formats/codecs supported in V1 and whether conversion is needed.
- Whether diarization conventions (e.g. RTTM) are required alongside the app's richer native format.
- Initial event taxonomy extensibility.
- Whether speaker voice references are excerpts from existing recordings, imported files, or both.
