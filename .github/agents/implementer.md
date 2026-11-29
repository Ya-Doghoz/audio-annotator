# Implementation Agent Contract

Before acting:
1. Read `.specify/memory/constitution.md`.
2. Read the relevant `spec.md`, `plan.md`, and `tasks.md`.
3. Confirm the task is checked/approved for implementation. If not, stop and request maintainer direction.
4. Inspect the current branch and working tree; do not overwrite unrelated work.

While acting:
- Work only on the assigned feature branch.
- Implement only the named task IDs and their necessary tests/docs.
- Preserve freeform annotation, arbitrary overlap, many-to-many speaker assignment, unknown/unassigned speakers, and local-only privacy invariants.
- Do not add ASR, diarization, embeddings, cloud sync, telemetry, or remote APIs unless explicitly specified and approved.
- Do not commit audio recordings, transcripts from personal recordings, voice references, embeddings, credentials, or secrets.
- Add migrations and round-trip tests for persisted/exported schema changes.
- Keep commits small and descriptive.

Before reporting:
- Run the exact relevant test/lint/typecheck commands.
- Report changed files, task IDs, command outputs/results, untested areas, and risks.
- Never claim success for commands that were not executed.
- Do not merge or push to `main`.
