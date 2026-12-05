import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openDatabase, readState, runInTransaction } from './db.js';
import { isValidTimeRange, normalizeSpeakerIds, normalizeTranscript, isValidTextStatus,
  isValidAudioEventCategory, isValidAudioEventReviewStatus, isValidAudioEventConfidence,
  normalizeAudioEventDescription } from './domain.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(process.env.ANNOTATOR_DATA_DIR || path.join(ROOT, '..', 'data'));
const AUDIO_DIR = path.join(DATA_DIR, 'audio');
fs.mkdirSync(AUDIO_DIR, { recursive: true });
const db = openDatabase(DATA_DIR);
const port = Number(process.env.PORT || 4173);
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
app.use((req, res, next) => {
  if (!allowedHosts.has(String(req.headers.host || '').toLowerCase())) return fail(res, 403, 'Untrusted Host header');
  const origin = req.headers.origin;
  if (origin) {
    try {
      const parsed = new URL(origin);
      if (!['127.0.0.1', 'localhost'].includes(parsed.hostname) || parsed.port !== String(port)) return fail(res, 403, 'Untrusted Origin');
    } catch { return fail(res, 403, 'Invalid Origin'); }
  }
  next();
});

const allowedExtensions = new Set(['.wav','.mp3','.m4a','.aac','.ogg','.oga','.flac','.webm','.opus']);
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, AUDIO_DIR),
  filename: (_req, file, cb) => cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase())
});
const upload = multer({
  storage,
  limits: { fileSize: 512 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(allowedExtensions.has(ext) ? null : new Error('Unsupported audio extension'), allowedExtensions.has(ext));
  }
});

const fail = (res, status, message) => res.status(status).json({ error: message });

app.get('/api/health', (_req, res) => res.json({ ok: true, storage: 'local' }));
app.get('/api/state', (_req, res) => res.json(readState(db)));

app.patch('/api/project', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : '';
  if (!name) return fail(res, 400, 'Project name is required');
  db.prepare('UPDATE project SET name = ? WHERE id = 1').run(name);
  res.json({ ok: true });
});

app.post('/api/recordings', upload.single('audio'), async (req, res, next) => {
  if (!req.file) return fail(res, 400, 'Choose an audio file');
  try {
    const hash = crypto.createHash('sha256');
    for await (const chunk of createReadStream(req.file.path)) hash.update(chunk);
    const id = crypto.randomUUID();
    db.prepare(`
      INSERT INTO recordings (id, original_name, stored_name, mime_type, size_bytes, sha256)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, path.basename(req.file.originalname), req.file.filename,
      req.file.mimetype || 'application/octet-stream', req.file.size, hash.digest('hex'));
    res.status(201).json({ id });
  } catch (error) {
    fs.rmSync(req.file.path, { force: true });
    next(error);
  }
});

app.get('/media/:id', (req, res) => {
  const row = db.prepare('SELECT stored_name, mime_type FROM recordings WHERE id = ?').get(req.params.id);
  if (!row) return fail(res, 404, 'Recording not found');
  const target = path.resolve(AUDIO_DIR, row.stored_name);
  if (!target.startsWith(AUDIO_DIR + path.sep) || !fs.existsSync(target)) return fail(res, 404, 'Audio asset missing');
  res.type(row.mime_type);
  res.sendFile(target);
});

app.post('/api/speakers', (req, res) => {
  const label = typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 80) : '';
  if (!label) return fail(res, 400, 'Speaker label is required');
  const id = crypto.randomUUID();
  db.prepare('INSERT INTO speakers (id, label) VALUES (?, ?)').run(id, label);
  res.status(201).json({ id, label });
});

app.patch('/api/speakers/:id', (req, res) => {
  const label = typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 80) : '';
  if (!label) return fail(res, 400, 'Speaker label is required');
  const result = db.prepare('UPDATE speakers SET label = ? WHERE id = ?').run(label, req.params.id);
  if (!result.changes) return fail(res, 404, 'Speaker not found');
  res.json({ ok: true });
});

app.post('/api/segments', (req, res) => {
  const { recordingId, start, end, text = '', textStatus = 'draft', speakerIds = [] } = req.body || {};
  if (!recordingId || !db.prepare('SELECT id FROM recordings WHERE id = ?').get(recordingId)) return fail(res, 404, 'Recording not found');
  if (!isValidTimeRange(start, end)) return fail(res, 400, 'Invalid time interval');
  let normalizedSpeakers;
  try { normalizedSpeakers = normalizeSpeakerIds(speakerIds); } catch { return fail(res, 400, 'Invalid speaker list'); }
  if (!isValidTextStatus(textStatus)) return fail(res, 400, 'Invalid text status');
  try {
    const id = runInTransaction(db, () => {
      const id = crypto.randomUUID();
      db.prepare('INSERT INTO segments (id, recording_id, start_time, end_time, text, text_status) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, recordingId, start, end, normalizeTranscript(String(text)), textStatus);
      const link = db.prepare('INSERT INTO segment_speakers (segment_id, speaker_id) VALUES (?, ?)');
      for (const speakerId of normalizedSpeakers) {
        if (!db.prepare('SELECT id FROM speakers WHERE id = ?').get(speakerId)) throw new Error('Unknown speaker');
        link.run(id, speakerId);
      }
      return id;
    });
    res.status(201).json({ id });
  } catch (error) { fail(res, 400, error.message === 'Unknown speaker' ? error.message : 'Could not create segment'); }
});

app.patch('/api/segments/:id', (req, res) => {
  const current = db.prepare('SELECT * FROM segments WHERE id = ?').get(req.params.id);
  if (!current) return fail(res, 404, 'Segment not found');
  const start = req.body.start ?? current.start_time;
  const end = req.body.end ?? current.end_time;
  const text = req.body.text ?? current.text;
  const textStatus = req.body.textStatus ?? current.text_status;
  const speakerIds = req.body.speakerIds;
  if (!isValidTimeRange(start, end)) return fail(res, 400, 'Invalid time interval');
  if (!isValidTextStatus(textStatus)) return fail(res, 400, 'Invalid text status');
  let normalizedSpeakers;
  if (speakerIds !== undefined) { try { normalizedSpeakers = normalizeSpeakerIds(speakerIds); } catch { return fail(res, 400, 'Invalid speaker list'); } }
  try {
    runInTransaction(db, () => {
      db.prepare('UPDATE segments SET start_time=?, end_time=?, text=?, text_status=?, updated_at=CURRENT_TIMESTAMP WHERE id=?')
        .run(start, end, normalizeTranscript(String(text)), textStatus, req.params.id);
      if (speakerIds !== undefined) {
        const link = db.prepare('INSERT INTO segment_speakers (segment_id, speaker_id) VALUES (?, ?)');
        db.prepare('DELETE FROM segment_speakers WHERE segment_id = ?').run(req.params.id);
        for (const speakerId of normalizedSpeakers) {
          if (!db.prepare('SELECT id FROM speakers WHERE id = ?').get(speakerId)) throw new Error('Unknown speaker');
          link.run(req.params.id, speakerId);
        }
      }
    });
    res.json({ ok: true });
  } catch (error) { fail(res, 400, error.message === 'Unknown speaker' ? error.message : 'Could not update segment'); }
});

app.delete('/api/segments/:id', (req, res) => {
  const result = db.prepare('DELETE FROM segments WHERE id = ?').run(req.params.id);
  if (!result.changes) return fail(res, 404, 'Segment not found');
  res.json({ ok: true });
});

app.post('/api/events', (req, res) => {
  const { recordingId, start, end, category, description = '', confidence = null, reviewStatus = 'unreviewed' } = req.body || {};
  if (!recordingId || !db.prepare('SELECT id FROM recordings WHERE id = ?').get(recordingId)) return fail(res, 404, 'Recording not found');
  if (!isValidTimeRange(start, end)) return fail(res, 400, 'Invalid time interval');
  if (!isValidAudioEventCategory(category)) return fail(res, 400, 'Invalid event category');
  if (!isValidAudioEventReviewStatus(reviewStatus)) return fail(res, 400, 'Invalid review status');
  if (!isValidAudioEventConfidence(confidence)) return fail(res, 400, 'Invalid confidence');
  let normalizedDescription;
  try { normalizedDescription = normalizeAudioEventDescription(description); } catch { return fail(res, 400, 'Invalid event description'); }
  try {
    const id = runInTransaction(db, () => {
      const id = crypto.randomUUID();
      db.prepare('INSERT INTO audio_events (id, recording_id, start_time, end_time, category, description, confidence, review_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, recordingId, start, end, category, normalizedDescription, confidence, reviewStatus);
      return id;
    });
    res.status(201).json({ id });
  } catch { return fail(res, 400, 'Could not create event'); }
});

app.patch('/api/events/:id', (req, res) => {
  const current = db.prepare('SELECT * FROM audio_events WHERE id = ?').get(req.params.id);
  if (!current) return fail(res, 404, 'Event not found');
  const start = req.body.start ?? current.start_time;
  const end = req.body.end ?? current.end_time;
  const category = req.body.category ?? current.category;
  const reviewStatus = req.body.reviewStatus ?? current.review_status;
  let description = current.description;
  if (req.body.description !== undefined) {
    try { description = normalizeAudioEventDescription(req.body.description); }
    catch { return fail(res, 400, 'Invalid event description'); }
  }
  let confidence = current.confidence;
  if (req.body.confidence !== undefined) {
    confidence = req.body.confidence;
    if (!isValidAudioEventConfidence(confidence)) return fail(res, 400, 'Invalid confidence');
  }
  if (!isValidTimeRange(start, end)) return fail(res, 400, 'Invalid time interval');
  if (!isValidAudioEventCategory(category)) return fail(res, 400, 'Invalid event category');
  if (!isValidAudioEventReviewStatus(reviewStatus)) return fail(res, 400, 'Invalid review status');
  try {
    runInTransaction(db, () => {
      db.prepare('UPDATE audio_events SET start_time=?, end_time=?, category=?, description=?, confidence=?, review_status=?, updated_at=CURRENT_TIMESTAMP WHERE id=?')
        .run(start, end, category, description, confidence, reviewStatus, req.params.id);
    });
    res.json({ ok: true });
  } catch { return fail(res, 400, 'Could not update event'); }
});

app.delete('/api/events/:id', (req, res) => {
  const result = db.prepare('DELETE FROM audio_events WHERE id = ?').run(req.params.id);
  if (!result.changes) return fail(res, 404, 'Event not found');
  res.json({ ok: true });
});

app.use(express.static(path.join(ROOT, '..', 'public')));
app.use((error, _req, res, _next) => {
  const message = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE'
    ? 'Audio file exceeds the 512 MB limit'
    : error.message === 'Unsupported audio extension' ? error.message : 'Request failed';
  res.status(400).json({ error: message });
});

const host = '127.0.0.1';
app.listen(port, host, () => {
  console.log(`Audio Annotator running at http://${host}:${port}`);
});
