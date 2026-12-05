import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase, readState, runInTransaction } from '../src/db.js';

const V1_SCHEMA = `
  CREATE TABLE schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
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
`;

function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('audio-events migration upgrades a schema-v1 database without touching existing annotations', t => {
  const dir=tempDir('audio-annotator-events-');
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const raw=new DatabaseSync(path.join(dir,'audio-annotator.sqlite'));
  raw.exec(V1_SCHEMA);
  raw.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(1);
  raw.prepare('INSERT INTO recordings (id,original_name,stored_name,mime_type,size_bytes,sha256) VALUES (?,?,?,?,?,?)')
    .run('rec-1','old.wav','old.wav','audio/wav',10,'c'.repeat(64));
  raw.prepare('INSERT INTO segments (id,recording_id,start_time,end_time,text) VALUES (?,?,?,?,?)')
    .run('seg-1','rec-1',1,4,'pre-migration speech');
  raw.close();
  const db=openDatabase(dir);t.after(()=>db.close());
  const versions=db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map(row=>row.version);
  // Version 2 is reserved for the in-review speaker-attribution migration (PR #10).
  assert.deepEqual(versions,[1,3]);
  assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='audio_events'").get());
  const state=readState(db);
  assert.equal(state.segments.length,1);
  assert.equal(state.segments[0].text,'pre-migration speech');
  assert.equal(state.segments[0].start,1);
  assert.deepEqual(state.segments[0].speakerIds,[]);
  assert.deepEqual(state.events,[]);
});

test('audio events overlap speech segments and each other without merging, and cascade with recordings', t => {
  const dir=tempDir('audio-annotator-events-');
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const db=openDatabase(dir);t.after(()=>db.close());
  db.prepare('INSERT INTO recordings (id,original_name,stored_name,mime_type,size_bytes,sha256) VALUES (?,?,?,?,?,?)')
    .run('rec-1','lecture.wav','lecture.wav','audio/wav',100,'a'.repeat(64));
  db.prepare('INSERT INTO segments (id,recording_id,start_time,end_time,text) VALUES (?,?,?,?,?)')
    .run('seg-1','rec-1',1,4,'speech under noise');
  const insertEvent=db.prepare('INSERT INTO audio_events (id,recording_id,start_time,end_time,category,description,confidence) VALUES (?,?,?,?,?,?,?)');
  insertEvent.run('ev-1','rec-1',2,3,'laughter','audience laughter',0.8);
  insertEvent.run('ev-2','rec-1',2.5,5,'music','',null);
  const state=readState(db);
  assert.equal(state.segments.length,1);
  assert.equal(state.segments[0].start,1);
  assert.equal(state.segments[0].end,4);
  assert.equal(state.segments[0].text,'speech under noise');
  assert.equal(state.events.length,2);
  const first=state.events.find(event=>event.id==='ev-1');
  const second=state.events.find(event=>event.id==='ev-2');
  assert.equal(first.start,2);assert.equal(first.end,3);
  assert.equal(second.start,2.5);assert.equal(second.end,5);
  assert.equal(first.category,'laughter');
  assert.equal(first.confidence,0.8);
  assert.equal(second.confidence,null);
  assert.ok(first.createdAt&&first.updatedAt&&second.createdAt&&second.updatedAt);
  db.prepare('DELETE FROM recordings WHERE id = ?').run('rec-1');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM segments').get().n,0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM audio_events').get().n,0);
});

test('audio-event constraints reject invalid category, review status, confidence, and time ranges', t => {
  const dir=tempDir('audio-annotator-events-');
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const db=openDatabase(dir);t.after(()=>db.close());
  db.prepare('INSERT INTO recordings (id,original_name,stored_name,mime_type,size_bytes,sha256) VALUES (?,?,?,?,?,?)')
    .run('rec-1','a.wav','a.wav','audio/wav',1,'b'.repeat(64));
  const insert=db.prepare('INSERT INTO audio_events (id,recording_id,start_time,end_time,category) VALUES (?,?,?,?,?)');
  insert.run('ok-1','rec-1',1,2,'laughter');
  assert.throws(()=>insert.run('bad-cat','rec-1',1,2,'explosion'));
  assert.throws(()=>insert.run('bad-time-1','rec-1',2,2,'laughter'));
  assert.throws(()=>insert.run('bad-time-2','rec-1',-1,2,'laughter'));
  const withStatus=db.prepare('INSERT INTO audio_events (id,recording_id,start_time,end_time,category,review_status) VALUES (?,?,?,?,?,?)');
  assert.throws(()=>withStatus.run('bad-status','rec-1',1,2,'laughter','maybe'));
  const withConfidence=db.prepare('INSERT INTO audio_events (id,recording_id,start_time,end_time,category,confidence) VALUES (?,?,?,?,?,?)');
  assert.throws(()=>withConfidence.run('bad-conf-1','rec-1',1,2,'laughter',1.5));
  assert.throws(()=>withConfidence.run('bad-conf-2','rec-1',1,2,'laughter',-0.1));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM audio_events').get().n,1);
});

test('failed event transaction rolls back completely', t => {
  const dir=tempDir('audio-annotator-events-');
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const db=openDatabase(dir);t.after(()=>db.close());
  db.prepare('INSERT INTO recordings (id,original_name,stored_name,mime_type,size_bytes,sha256) VALUES (?,?,?,?,?,?)')
    .run('rec-1','a.wav','a.wav','audio/wav',1,'b'.repeat(64));
  assert.throws(()=>runInTransaction(db,()=>{
    db.prepare("INSERT INTO audio_events (id,recording_id,start_time,end_time,category) VALUES ('tmp','rec-1',1,2,'music')").run();
    throw new Error('force rollback');
  }),/force rollback/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM audio_events').get().n,0);
});

async function freePort() {
  const server=net.createServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const port=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  return port;
}

async function startServer(t) {
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'audio-annotator-events-api-'));
  const port=await freePort();
  const child=spawn(process.execPath,['src/server.js'],{
    cwd:process.cwd(),
    env:{...process.env,PORT:String(port),ANNOTATOR_DATA_DIR:dataDir},
    stdio:'ignore'
  });
  t.after(async()=>{
    if(child.exitCode===null){child.kill('SIGTERM');await once(child,'exit');}
    fs.rmSync(dataDir,{recursive:true,force:true});
  });
  const base=`http://127.0.0.1:${port}`;
  for(let i=0;i<60;i++){
    try{const response=await fetch(base+'/api/health');if(response.ok)break;}
    catch{}
    if(i===59)assert.fail('server should start on loopback');
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  return base;
}

async function importRecording(base) {
  const form=new FormData();
  form.append('audio',new Blob([Buffer.from('synthetic audio fixture')],{type:'audio/wav'}),'fixture.wav');
  const response=await fetch(base+'/api/recordings',{method:'POST',body:form});
  assert.equal(response.status,201);
  return (await response.json()).id;
}

const jsonCall=(base,path,method,body)=>fetch(base+path,{
  method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
});

test('events API supports CRUD with overlap against speech segments', async t => {
  const base=await startServer(t);
  const recordingId=await importRecording(base);
  const segment=await jsonCall(base,'/api/segments','POST',{recordingId,start:1,end:4,text:'speech under noise'});
  assert.equal(segment.status,201);
  const segmentId=(await segment.json()).id;

  const first=await jsonCall(base,'/api/events','POST',{recordingId,start:2,end:3,category:'laughter',description:'audience laughter',confidence:0.8});
  assert.equal(first.status,201);
  const firstId=(await first.json()).id;
  const second=await jsonCall(base,'/api/events','POST',{recordingId,start:2.5,end:5,category:'music'});
  assert.equal(second.status,201);
  const secondId=(await second.json()).id;

  let state=await (await fetch(base+'/api/state')).json();
  assert.equal(state.events.length,2);
  const serialized=state.events.find(event=>event.id===firstId);
  assert.equal(serialized.recordingId,recordingId);
  assert.equal(serialized.start,2);
  assert.equal(serialized.end,3);
  assert.equal(serialized.category,'laughter');
  assert.equal(serialized.description,'audience laughter');
  assert.equal(serialized.confidence,0.8);
  assert.equal(serialized.reviewStatus,'unreviewed');
  assert.match(serialized.createdAt,/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/);
  assert.match(serialized.updatedAt,/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/);
  const speech=state.segments.find(item=>item.id===segmentId);
  assert.equal(speech.start,1);
  assert.equal(speech.end,4);
  assert.equal(speech.text,'speech under noise');

  const patch=await jsonCall(base,`/api/events/${firstId}`,'PATCH',
    {end:3.5,category:'applause',confidence:0.95,reviewStatus:'confirmed',description:'loud clapping'});
  assert.equal(patch.status,200);
  const clear=await jsonCall(base,`/api/events/${firstId}`,'PATCH',{confidence:null});
  assert.equal(clear.status,200);
  state=await (await fetch(base+'/api/state')).json();
  const updated=state.events.find(event=>event.id===firstId);
  assert.equal(updated.end,3.5);
  assert.equal(updated.category,'applause');
  assert.equal(updated.description,'loud clapping');
  assert.equal(updated.confidence,null);
  assert.equal(updated.reviewStatus,'confirmed');

  const remove=await fetch(base+`/api/events/${secondId}`,{method:'DELETE'});
  assert.equal(remove.status,200);
  const removeAgain=await fetch(base+`/api/events/${secondId}`,{method:'DELETE'});
  assert.equal(removeAgain.status,404);
  const patchUnknown=await jsonCall(base,'/api/events/does-not-exist','PATCH',{category:'music'});
  assert.equal(patchUnknown.status,404);
  state=await (await fetch(base+'/api/state')).json();
  assert.equal(state.events.length,1);
  assert.equal(state.segments.length,1);
});

test('events API rejects invalid input without persisting anything', async t => {
  const base=await startServer(t);
  const recordingId=await importRecording(base);
  const create=body=>jsonCall(base,'/api/events','POST',{recordingId,start:1,end:2,category:'laughter',...body});
  assert.equal((await jsonCall(base,'/api/events','POST',{recordingId:'missing',start:1,end:2,category:'laughter'})).status,404);
  assert.equal((await create({start:2,end:2})).status,400);
  assert.equal((await create({start:3,end:2})).status,400);
  assert.equal((await create({start:-1,end:2})).status,400);
  assert.equal((await create({start:'x',end:2})).status,400);
  assert.equal((await create({category:'explosion'})).status,400);
  assert.equal((await create({category:undefined})).status,400);
  assert.equal((await create({confidence:1.5})).status,400);
  assert.equal((await create({confidence:-0.1})).status,400);
  assert.equal((await create({confidence:'high'})).status,400);
  assert.equal((await create({reviewStatus:'maybe'})).status,400);
  assert.equal((await create({description:'x'.repeat(2001)})).status,400);
  assert.equal((await create({description:42})).status,400);
  let state=await (await fetch(base+'/api/state')).json();
  assert.equal(state.events.length,0);

  const valid=await create({confidence:0.5,description:'kept'});
  assert.equal(valid.status,201);
  const eventId=(await valid.json()).id;
  const patch=body=>jsonCall(base,`/api/events/${eventId}`,'PATCH',body);
  assert.equal((await patch({end:0.5})).status,400);
  assert.equal((await patch({category:'boom'})).status,400);
  assert.equal((await patch({confidence:2})).status,400);
  assert.equal((await patch({reviewStatus:'perhaps'})).status,400);
  assert.equal((await patch({description:{}})).status,400);
  state=await (await fetch(base+'/api/state')).json();
  const unchanged=state.events.find(event=>event.id===eventId);
  assert.equal(unchanged.start,1);
  assert.equal(unchanged.end,2);
  assert.equal(unchanged.category,'laughter');
  assert.equal(unchanged.description,'kept');
  assert.equal(unchanged.confidence,0.5);
  assert.equal(unchanged.reviewStatus,'unreviewed');
});
