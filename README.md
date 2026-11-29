# Audio Annotator

A local-first, spec-driven audio annotation workbench for multi-speaker, overlapping speech, transcript text, speaker identity references, and non-speech audio events.

## Project status

**Current stage:** Specification and architecture discovery. Product implementation has not started.

The initial feature specification covers:
- Freeform annotation order: time-first, speaker-first, unassigned-first, and text-first.
- Any number of overlapping speakers.
- Stable speaker identities, unknown/unassigned attribution, and optional voice-reference clips.
- Manual transcript text from the first usable release; no trained ASR model is required.
- Independent non-speech/noise event lanes that can overlap speech.
- Local-first storage, SQLite metadata, and portable versioned exchange formats.

## Start here

1. [Project constitution](.specify/memory/constitution.md)
2. [AI-assisted SDLC](docs/AI_SDLC.md)
3. [Core annotation specification](specs/001-core-annotation/spec.md)
4. [Architecture and implementation plan](specs/001-core-annotation/plan.md)
5. [Traceable task list](specs/001-core-annotation/tasks.md)
6. [Feature specification template](.specify/templates/feature-spec-template.md)

## Development policy

- Specification and plan review precede product implementation.
- AI agents work on dedicated branches and submit reviewable PRs.
- No agent merges to `main`.
- No audio, transcripts, voice references, embeddings, secrets, or credentials are committed.
- No audio upload, telemetry, or cloud dependency is permitted in V1.

See [AI agent contracts](.github/agents/) and the [pull request template](.github/pull_request_template.md).
