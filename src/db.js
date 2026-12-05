import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { effectiveSpeakerAttribution } from './domain.js';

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
  // v2: explicit segment-level review state for speaker attribution.
  // 'unassigned' = no attribution made yet; 'unknown' = the annotator
  // reviewed the attribution and could not identify the speaker. Speaker
  // links stay in segment_speakers; linking a speaker supersedes (resets)
  // an 'unknown' declaration. The column is additive with a safe default,
  // so v1 rows and all existing annotations are preserved unchanged.
  version: 2,
  sql: `
    ALTER TABLE segments ADD COLUMN speaker_attribution TEXT NOT NULL DEFAULT 'unassigned'
      CHECK (speaker_attribution IN ('unassigned','unknown'));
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
           s.speaker_attribution AS speakerAttribution,
           COALESCE(json_group_array(ss.speaker_id) FILTER (WHERE ss.speaker_id IS NOT NULL), '[]') AS speakerIds
    FROM segments s LEFT JOIN segment_speakers ss ON ss.segment_id = s.id
    GROUP BY s.id ORDER BY s.start_time, s.created_at
  `).all().map(row => {
    const speakerIds = JSON.parse(row.speakerIds);
    return { ...row, speakerIds, speakerAttribution: effectiveSpeakerAttribution(speakerIds, row.speakerAttribution) };
  });
  return { project, recordings, speakers, segments };
}
