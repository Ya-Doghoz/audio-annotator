# Audio Annotator Constitution

Version: 1.0.1
Status: Active
Last updated: 2026-11-29

## 1. Product principles
1. Human-controlled annotation: automation may propose annotations but must not silently commit uncertain predictions as verified ground truth.
2. Free annotation workflow: no single order is mandatory; time-first, speaker-first, unassigned-first, and text-first workflows are valid.
3. Overlap is first-class data: any number of speakers and audio events may overlap without flattening.
4. Identity is separate from display label; unknown identity is valid data.
5. Local-first privacy: no audio, transcript, embedding, or speaker reference leaves the machine without a future explicit feature and user opt-in.
6. Interoperability: data must be exportable in documented, versioned formats.
7. Recoverability: edits should be autosaved, auditable, undoable where feasible, and recoverable.
8. Evidence over assumptions: automated suggestions retain provenance and uncertainty where available.

## 2. Specification-first development
- Product behavior MUST be described in a versioned specification before implementation.
- Changes MUST trace to requirements and tasks; specs and plans are updated alongside implementation.
- Plans identify architecture, risks, migrations, tests, and privacy implications.
- Tasks are small, ordered, testable, and traceable.
- Specifications, plans, and task lists are living engineering artifacts, not approval forms or release blockers.

## 3. AI-assisted SDLC rules
- The maintainer sets product direction and delegates routine engineering decisions to the workflow.
- AI contributors SHOULD make reversible, evidence-based decisions without asking at every specification, planning, or task boundary.
- Ask the maintainer only for material product-direction changes, financial commitments, external transfer of private data, irreversible data-loss risks, or decisions that cannot be resolved safely.
- Contributors inspect requirements and repository state before editing.
- Work on dedicated branches; never commit directly to main.
- Never add secrets, upload user audio/data, or introduce telemetry, cloud sync, or remote processing into V1.
- Never claim tests were run unless actually executed; include exact commands and results.
- Independent review SHOULD be used for meaningful changes where available, but must not bottleneck trivial changes.
- Use synthetic or legally distributable assets in CI, never personal recordings.
- AI-generated annotations remain suggestions until accepted by a human.

## 4. Architecture constraints
- V1 is a desktop-first local web application served on localhost.
- Initial stack: Node.js backend, browser UI, and SQLite for structured metadata/annotations.
- Audio files remain outside SQLite.
- Do not share a live SQLite database through cloud-sync folders; use validated project packages.
- The model supports many-to-many segment/speaker relations and overlapping events.
- No runtime dependency on the Syrian ASR research repository; integrate through documented interchange formats.

## 5. Quality and safety gates
A change is not ready if it violates product principles, lacks or fails relevant acceptance tests, has undocumented schema/export changes, permits unconsented uploads, loses overlap, conflates identity and display label, risks silent data loss, or makes unreproducible test claims.
These are engineering safeguards, not repeated maintainer sign-off requirements.

## 6. Amendment process
Update this constitution when principles or safeguards genuinely change. Record rationale and compatibility impact in the same branch/PR. Routine clarifications and implementation decisions require no separate ratification. Use semantic versioning: MAJOR for principle changes, MINOR for new principles/sections, PATCH for clarifications.
