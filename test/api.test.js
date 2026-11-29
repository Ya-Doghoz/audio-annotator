import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

async function freePort() {
  const server=net.createServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const port=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  return port;
}

test('local API imports audio and preserves overlapping, editable speaker annotations', async t => {
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'audio-annotator-api-'));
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
  let ready=false;
  for(let i=0;i<60;i++){
    try{const response=await fetch(base+'/api/health');if(response.ok){ready=true;break;}}
    catch{}
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.equal(ready,true,'server should start on loopback');
  const rejectedHost=await new Promise((resolve,reject)=>{
    const request=http.request({hostname:'127.0.0.1',port,path:'/api/health',headers:{Host:'attacker.example'}},response=>{response.resume();resolve(response.statusCode);});
    request.on('error',reject);request.end();
  });
  assert.equal(rejectedHost,403);
  const rejectedOrigin=await fetch(base+'/api/health',{headers:{Origin:'https://attacker.example'}});
  assert.equal(rejectedOrigin.status,403);

  const form=new FormData();
  form.append('audio',new Blob([Buffer.from('synthetic audio fixture')],{type:'audio/wav'}),'fixture.wav');
  const imported=await fetch(base+'/api/recordings',{method:'POST',body:form});
  assert.equal(imported.status,201);
  const {id:recordingId}=await imported.json();

  const speakerA=await (await fetch(base+'/api/speakers',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({label:'A'})})).json();
  const speakerB=await (await fetch(base+'/api/speakers',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({label:'B'})})).json();
  const create=async(start,end,speakerIds,text)=>fetch(base+'/api/segments',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({recordingId,start,end,speakerIds,text})
  });
  assert.equal((await create(1,4,[speakerA.id],'first')).status,201);
  const second=await create(2,5,[speakerB.id],'second');
  assert.equal(second.status,201);
  const secondId=(await second.json()).id;

  const patch=await fetch(base+`/api/segments/${secondId}`,{
    method:'PATCH',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({start:2.25,end:5.5,text:'edited',textStatus:'reviewed',speakerIds:[speakerA.id,speakerB.id]})
  });
  assert.equal(patch.status,200);
  const state=await (await fetch(base+'/api/state')).json();
  assert.equal(state.recordings[0].sha256.length,64);
  assert.equal(state.segments.length,2);
  const edited=state.segments.find(segment=>segment.id===secondId);
  assert.equal(edited.start,2.25);
  assert.equal(edited.end,5.5);
  assert.equal(edited.text,'edited');
  assert.equal(edited.textStatus,'reviewed');
  assert.deepEqual(new Set(edited.speakerIds),new Set([speakerA.id,speakerB.id]));
});
