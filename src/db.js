import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const MIGRATIONS = [{
  version: 1,
  sql: `
    CREATE TABLE project (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE recordings (
      id TEXT PRIMARY KEY,
      original_name TEXT NOT NULL,
      stored_name TEXT NOT NULL UNIQUE,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE speakers (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE segments (
      id TEXT PRIMARY KEY,
      recording_id TEXT NOT NULL REFERENCES recordings(id) ON DELETE CASCADE,
      start_time REAL NOT NULL CHECK (start_time >= 0),
      end_time REAL NOT NULL CHECK (end_time > start_time),
      text TEXT NOT NULL DEFAULT '',
      text_status TEXT NOT NULL DEFAULT 'draft'
        CHECK (text_status IN ('draft','uncertain','reviewed','unintelligible')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE segment_speakers (
      segment_id TEXT NOT NULL REFERENCES segments(id) ON DELETE CASCADE,
      speaker_id TEXT NOT NULL REFERENCES speakers(id) ON DELETE CASCADE,
      PRIMARY KEY (segment_id, speaker_id)
    );
    CREATE INDEX idx_segments_recording_time
      ON segments(recording_id, start_time, end_time);
    INSERT INTO project (id, name) VALUES (1, 'My annotation project');
  `
}, {
  // v3: time-bounded non-speech audio events (Issue #3, backend only).
  // Version 2 is intentionally reserved for the in-review speaker-attribution
  // migration of PR #10 so that PR keeps its number if it merges first;
  // openDatabase simply applies every migration with a version above the
  // recorded one, so the gap at v2 is harmless on a fresh or v1 database.
  // Events are independent annotations: they may overlap speech segments and
  // each other and are never merged, flattened, or written into segments.
  // The category list is the fixed initial taxonomy from FR-036; user-defined
  // categories (FR-037) stay deferred and would need a later migration, so no
  // category table is required for this slice.
  version: 3,
  sql: `
    CREATE TABLE audio_events (
      id TEXT PRIMARY KEY,
      recording_id TEXT NOT NULL REFERENCES recordings(id) ON DELETE CASCADE,
      start_time REAL NOT NULL CHECK (start_time >= 0),
      end_time REAL NOT NULL CHECK (end_time > start_time),
      category TEXT NOT NULL CHECK (category IN
        ('environmental-noise','mechanical-noise','traffic','wind','static-interference',
         'music','laughter','cough','applause','impact-knock','alarm-ring','other')),
      description TEXT NOT NULL DEFAULT '',
      confidence REAL CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
      review_status TEXT NOT NULL DEFAULT 'unreviewed'
        CHECK (review_status IN ('unreviewed','confirmed','rejected')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX idx_audio_events_recording_time
      ON audio_events(recording_id, start_time, end_time);
  `
}];

export function openDatabase(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, 'audio-annotator.sqlite'));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  const currentVersion = db.prepare('SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations').get().version;
  for (const migration of MIGRATIONS) {
    if (migration.version <= currentVersion) continue;
    runInTransaction(db, () => {
      db.exec(migration.sql);
      db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(migration.version);
    });
  }
  return db;
}

export function runInTransaction(db, operation) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = operation();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch {}
    throw error;
  }
}

export function readState(db) {
  const project = db.prepare('SELECT id, name, created_at AS createdAt FROM project WHERE id = 1').get();
  const recordings = db.prepare(`
    SELECT id, original_name AS originalName, mime_type AS mimeType,
           size_bytes AS sizeBytes, sha256, created_at AS createdAt
    FROM recordings ORDER BY created_at, original_name
  `).all();
  const speakers = db.prepare('SELECT id, label, notes FROM speakers ORDER BY created_at, id').all();
  const segments = db.prepare(`
    SELECT s.id, s.recording_id AS recordingId, s.start_time AS start,
           s.end_time AS end, s.text, s.text_status AS textStatus,
           COALESCE(json_group_array(ss.speaker_id) FILTER (WHERE ss.speaker_id IS NOT NULL), '[]') AS speakerIds
    FROM segments s LEFT JOIN segment_speakers ss ON ss.segment_id = s.id
    GROUP BY s.id ORDER BY s.start_time, s.created_at
  `).all().map(row => ({ ...row, speakerIds: JSON.parse(row.speakerIds) }));
  const events = db.prepare(`
    SELECT id, recording_id AS recordingId, start_time AS start, end_time AS end,
           category, description, confidence, review_status AS reviewStatus,
           created_at AS createdAt, updated_at AS updatedAt
    FROM audio_events ORDER BY start_time, created_at
  `).all();
  return { project, recordings, speakers, segments, events };
}
