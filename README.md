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
- Speaker identities use stable UUIDs; display labels can be changed independently.
- Speaker attribution distinguishes unassigned (attribution still pending) from unknown (reviewed; identity cannot be identified); unknown is an explicit segment-level state and never creates a fake speaker.
- No ASR model, cloud upload, telemetry, or remote processing.

This is an early development slice, not a release-ready application. Audio-event lanes, robust long-file waveform generation, audit/undo, import/export, and project packaging are not implemented yet.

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

## Product and engineering documents

- [Project constitution](.specify/memory/constitution.md)
- [AI-assisted SDLC](docs/AI_SDLC.md)
- [Core annotation specification](specs/001-core-annotation/spec.md)
- [Architecture and implementation plan](specs/001-core-annotation/plan.md)
- [Traceable task list](specs/001-core-annotation/tasks.md)
