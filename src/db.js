import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export function openDatabase(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new Database(path.join(dataDir, 'audio-annotator.sqlite'));
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS project (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS recordings (
      id TEXT PRIMARY KEY,
      original_name TEXT NOT NULL,
      stored_name TEXT NOT NULL UNIQUE,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS speakers (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS segments (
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
    CREATE TABLE IF NOT EXISTS segment_speakers (
      segment_id TEXT NOT NULL REFERENCES segments(id) ON DELETE CASCADE,
      speaker_id TEXT NOT NULL REFERENCES speakers(id) ON DELETE CASCADE,
      PRIMARY KEY (segment_id, speaker_id)
    );
    CREATE INDEX IF NOT EXISTS idx_segments_recording_time
      ON segments(recording_id, start_time, end_time);
  `);
  const project = db.prepare('SELECT id FROM project WHERE id = 1').get();
  if (!project) db.prepare('INSERT INTO project (id, name) VALUES (1, ?)').run('My annotation project');
  return db;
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
  return { project, recordings, speakers, segments };
}
