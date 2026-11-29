# Audio Annotator Constitution

Version: 1.0.0  
Status: Draft — pending maintainer ratification  
Last updated: 2026-11-29

## 1. Product principles

1. **Human-controlled annotation:** The annotator is the authority. Automation may propose labels, boundaries, transcripts, identities, or event classes, but must never silently commit uncertain predictions as verified ground truth.
2. **Free annotation workflow:** No single annotation order is mandatory. A user may create a time range first, choose a speaker first, create an unassigned segment, add text before or after speaker assignment, or revise any of these later.
3. **Overlap is first-class data:** Multiple speakers and multiple audio events may be active at the same time. The data model and UI must represent overlap without flattening, splitting away, or arbitrarily assigning it to one speaker.
4. **Identity is separate from display label:** Stable speaker identity IDs are distinct from editable labels such as Speaker 1, A, or Lecturer. Unknown identity is valid data, not an error.
5. **Local-first and privacy-preserving:** Audio is processed and stored locally by default. No audio, transcript, embedding, or speaker reference may be sent to a remote service unless a future explicit feature, documented data flow, and user opt-in authorize it.
6. **Interoperability:** Annotation data must be exportable in documented, versioned formats and must not be trapped in the application database.
7. **Recoverability:** Edits must be autosaved safely, auditable, undoable where feasible, and recoverable after application restart.
8. **Evidence over assumptions:** Every automated suggestion must preserve provenance, model/version information where relevant, and confidence or uncertainty when available.

## 2. Specification-first development

- Product behavior MUST be described in a versioned specification before implementation.
- Every implementation change MUST trace to one or more accepted requirements and tasks.
- Changes to scope, behavior, data contracts, or acceptance criteria MUST update the specification before or alongside code.
- Plans MUST identify architecture, risks, migration impact, test strategy, and privacy implications.
- Tasks MUST be small, ordered, testable, and traceable to requirements.
- No feature is considered complete solely because it compiles; its acceptance scenarios and regression tests must pass.

## 3. AI-assisted SDLC rules

- AI agents are contributors, not authorities. A human maintainer owns scope, approvals, merges, releases, and data-policy decisions.
- Agents MUST read the constitution, relevant specification, plan, and tasks before editing.
- Agents MUST state assumptions and identify unresolved questions instead of inventing product decisions.
- Agents MUST work on dedicated branches and submit reviewable pull requests; never push directly to `main`.
- Agents MUST NOT merge pull requests, change repository security settings, add secrets, or upload user audio/data.
- Agents MUST NOT claim tests were run unless they actually ran them; include exact commands and results.
- Review must be independent of implementation where practical. Reviewers should inspect requirements traceability, data integrity, security/privacy, tests, and maintainability.
- Generated code, schemas, tests, docs, and dependency changes are all subject to review.
- Do not use real or personal recordings in CI. Use synthetic fixtures or legally distributable test assets.
- AI-generated annotations are suggestions until explicitly accepted by a human.

## 4. Architecture constraints

- V1 is a desktop-first local web application served on localhost.
- Initial stack target: Node.js backend, browser UI using standard web technologies, and SQLite for structured project metadata/annotations. Final library choices require a plan-level evaluation.
- Audio files remain outside SQLite; the database stores stable references and metadata.
- SQLite is not to be concurrently shared over cloud-sync folders between devices. Device transfer uses validated project packages and conflict-aware import/export.
- The core annotation model must support many-to-many segment/speaker relationships and overlapping audio events.
- Application code must not depend on the Syrian ASR research repository at runtime. Integration occurs through documented import/export contracts.

## 5. Quality gates

A change is not ready when:
- it violates any principle above;
- acceptance scenarios are missing or failing;
- schema or export changes are undocumented/versionless;
- audio can be uploaded without an explicit user action and clear consent;
- overlapping speakers/events cannot be represented losslessly;
- speaker identity is conflated with a display name;
- undo/redo or autosave can silently lose accepted edits;
- test claims cannot be reproduced.

## 6. Amendment process

Propose constitution changes in a pull request with rationale, compatibility impact, and migration notes. Material changes require explicit maintainer approval. Update the version using semantic versioning: MAJOR for principle changes, MINOR for new principles/sections, PATCH for clarifications.
