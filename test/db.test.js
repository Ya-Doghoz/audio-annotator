import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase, readState, runInTransaction } from '../src/db.js';

test('SQLite model preserves overlapping segments, multiple speakers, and unassigned speech', t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'audio-annotator-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const db=openDatabase(dir);t.after(()=>db.close());
  assert.equal(db.prepare('SELECT MAX(version) AS version FROM schema_migrations').get().version,1);
  db.prepare('INSERT INTO recordings (id,original_name,stored_name,mime_type,size_bytes,sha256) VALUES (?,?,?,?,?,?)')
    .run('rec-1','lecture.wav','lecture.wav','audio/wav',100,'a'.repeat(64));
  db.prepare('INSERT INTO speakers (id,label) VALUES (?,?)').run('sp-1','Speaker A');
  db.prepare('INSERT INTO speakers (id,label) VALUES (?,?)').run('sp-2','Speaker B');
  const insert=db.prepare('INSERT INTO segments (id,recording_id,start_time,end_time,text) VALUES (?,?,?,?,?)');
  insert.run('seg-1','rec-1',1.125,4.5,'first voice');
  insert.run('seg-2','rec-1',2,5.25,'second voice');
  insert.run('seg-3','rec-1',6,7,'');
  const link=db.prepare('INSERT INTO segment_speakers (segment_id,speaker_id) VALUES (?,?)');
  link.run('seg-1','sp-1');link.run('seg-2','sp-2');link.run('seg-2','sp-1');
  const state=readState(db);
  assert.equal(state.segments.length,3);
  assert.deepEqual(state.segments.find(s=>s.id==='seg-1').speakerIds,['sp-1']);
  assert.deepEqual(new Set(state.segments.find(s=>s.id==='seg-2').speakerIds),new Set(['sp-1','sp-2']));
  assert.deepEqual(state.segments.find(s=>s.id==='seg-3').speakerIds,[]);
  assert.equal(state.segments.find(s=>s.id==='seg-1').start,1.125);
  assert.equal(state.segments.find(s=>s.id==='seg-2').start,2);
});

test('database rejects zero-length and negative-time segments', t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'audio-annotator-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const db=openDatabase(dir);t.after(()=>db.close());
  db.prepare('INSERT INTO recordings (id,original_name,stored_name,mime_type,size_bytes,sha256) VALUES (?,?,?,?,?,?)')
    .run('r','a.wav','a.wav','audio/wav',1,'b'.repeat(64));
  const insert=db.prepare('INSERT INTO segments (id,recording_id,start_time,end_time) VALUES (?,?,?,?)');
  assert.throws(()=>insert.run('bad-1','r',2,2));
  assert.throws(()=>insert.run('bad-2','r',-1,2));
});

test('explicit SQLite transactions roll back all writes on failure', t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'audio-annotator-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const db=openDatabase(dir);t.after(()=>db.close());
  assert.throws(()=>runInTransaction(db,()=>{
    db.prepare('UPDATE project SET name = ? WHERE id = 1').run('temporary name');
    throw new Error('force rollback');
  }),/force rollback/);
  assert.equal(db.prepare('SELECT name FROM project WHERE id = 1').get().name,'My annotation project');
});
