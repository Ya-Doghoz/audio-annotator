# Audio Annotator

A local-first audio annotation workbench for manual transcription, speaker attribution, overlapping speech, and audio-event labeling.

## Current implementation

The first runtime foundation is now in place:
- Local Node.js server bound to `127.0.0.1`.
- SQLite metadata store; audio assets remain as local files outside the database.
- Audio import with file-size/type-extension checks and SHA-256 integrity hash.
- Recording playback and a browser-generated waveform with zoom (1×–64×), horizontal navigation, and precise range selection for files the browser can decode within the memory guard.
- Freeform speech intervals with millisecond timing, editable transcript/status, and zero or more speaker links.
- Overlap is preserved: segments are independent records and may cover the same time range.
- Time-bounded audio events (non-speech) with a fixed initial category taxonomy, optional freeform description, optional confidence in [0, 1], and a review status; events may overlap speech segments and each other and never modify speech data (see the event API contract below).
- Speaker identities use stable UUIDs; display labels can be changed independently.
- No ASR model, cloud upload, telemetry, or remote processing.

This is an early development slice, not a release-ready application. The event timeline lane UI, user-defined event categories, robust long-file waveform generation, audit/undo, import/export, and project packaging are not implemented yet.

## Requirements

- Node.js 22.13.0 or newer (Node.js 24 LTS is recommended)
- npm
- No native npm add-ons are required; SQLite is provided by Node.js

## Run locally

```bash
npm install
npm start
```

Open http://127.0.0.1:4173.

The default data directory is `./data` in the repository. Set `ANNOTATOR_DATA_DIR` to use another local folder. The server listens only on loopback; do not expose it to a network.

## Run on Android with Termux

Install Node.js, npm, and Git from the Termux package repository:

```bash
pkg update
pkg install nodejs-lts npm git
```

Clone and start the project:

```bash
cd ~
git clone https://github.com/Ya-Doghoz/audio-annotator.git
cd audio-annotator
bash scripts/check-termux.sh
npm install --no-audit --no-fund
npm run check
npm test
npm start
```

Open `http://127.0.0.1:4173` in the Android browser. Keep the app running in the Termux session. Imported audio and the SQLite database are stored under the repository's `data/` directory in Termux's private app storage, not in shared storage. Back up `data/` before reinstalling Termux or deleting the project. Do not bind the server to `0.0.0.0` or expose it to the network.

The runtime uses Node's built-in `node:sqlite`, so Termux does not need to compile `better-sqlite3` or install a C/C++ toolchain for this project.

## Development

```bash
npm run check
npm test
npm run dev
```

Imported recordings are stored under the data directory and are not committed to Git. Back up the data directory before experimenting with important recordings.

## Event API contract

Audio events are time-bounded, non-speech annotations. Each event belongs to one recording and is stored independently of speech segments: events may overlap speech segments and each other, and event writes never merge, flatten, or rewrite speech data. The `audio_events` table ships as schema migration v3; version 2 is reserved for the in-review speaker-attribution change (PR #10).

Endpoints (loopback only, JSON bodies):
- `POST /api/events` — create an event; returns `201 {"id": "<uuid>"}`.
- `PATCH /api/events/:id` — partially update an event; returns `200 {"ok": true}`.
- `DELETE /api/events/:id` — delete an event; returns `200 {"ok": true}`.
- Reads go through `GET /api/state` (same pattern as segments); there is no per-event GET endpoint.

Serialized event object (in `/api/state` under `events`, ordered by `start` then `createdAt`):

```json
{
  "id": "uuid",
  "recordingId": "uuid",
  "start": 2,
  "end": 3.5,
  "category": "laughter",
  "description": "audience laughter",
  "confidence": 0.8,
  "reviewStatus": "unreviewed",
  "createdAt": "YYYY-MM-DD HH:MM:SS",
  "updatedAt": "YYYY-MM-DD HH:MM:SS"
}
```

Validation rules (strict; invalid input returns `400` and persists nothing):
- `recordingId` must reference an existing recording (`404` otherwise).
- `start`/`end` must be finite numbers with `0 <= start < end`.
- `category` must be one of the fixed initial taxonomy (FR-036): `environmental-noise`, `mechanical-noise`, `traffic`, `wind`, `static-interference`, `music`, `laughter`, `cough`, `applause`, `impact-knock`, `alarm-ring`, `other`.
- `description` is optional, defaults to `""`, and must be a string of at most 2000 characters.
- `confidence` is optional, defaults to `null`; when present it must be `null` or a finite number in `[0, 1]`. Send `null` on `PATCH` to clear it.
- `reviewStatus` is optional, defaults to `unreviewed`, and must be one of `unreviewed`, `confirmed`, `rejected`. It is independent of the category and of any confidence value (FR-038).
- On `PATCH`, omitted fields keep their current values; a failed validation leaves the stored event unchanged.
- Events have stable UUID ids and `createdAt`/`updatedAt` timestamps, and are deleted with their recording (cascade).

User-defined event categories (FR-037) are not implemented yet; the taxonomy above is fixed at the schema level until a later migration adds configurable categories.

## Product and engineering documents

- [Project constitution](.specify/memory/constitution.md)
- [AI-assisted SDLC](docs/AI_SDLC.md)
- [Core annotation specification](specs/001-core-annotation/spec.md)
- [Architecture and implementation plan](specs/001-core-annotation/plan.md)
- [Traceable task list](specs/001-core-annotation/tasks.md)
