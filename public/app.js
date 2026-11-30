import { getVisibleWindow, zoomAroundCenter, timeAtPosition, normalizePeaks, MIN_WAVEFORM_ZOOM, MAX_WAVEFORM_ZOOM } from '/waveform.js';

const $ = (selector, root = document) => root.querySelector(selector);
const state = { project:null, recordings:[], speakers:[], segments:[], recordingId:null, duration:0, peaks:[], selection:null, drag:null, zoom:1, viewStart:0 };
const saveTimers = new Map();
const savingSegments = new Set();
const queuedSegmentSaves = new Map();
const segmentEditVersions = new Map();
const audio = $('#audio'), canvas = $('#waveform'), ctx = canvas.getContext('2d');

async function api(url, options = {}) {
  const response = await fetch(url, options);
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}
function notify(message, error = false) {
  $('#saveState').textContent = message;
  $('#saveState').style.color = error ? '#ff9eaa' : '';
}
function scheduleSegmentSave(item, card, immediate = false) {
  const id = item.id;
  segmentEditVersions.set(id, (segmentEditVersions.get(id) || 0) + 1);
  const oldTimer = saveTimers.get(id);
  if (oldTimer) clearTimeout(oldTimer);
  notify('Unsaved changes…');
  if (immediate) {
    void persistSegment(item, card);
    return;
  }
  const timer = setTimeout(() => {
    saveTimers.delete(id);
    void persistSegment(item, card);
  }, 450);
  saveTimers.set(id, timer);
}
async function persistSegment(item, card) {
  const id = item.id;
  if (savingSegments.has(id)) {
    queuedSegmentSaves.set(id, { item, card });
    return;
  }
  savingSegments.add(id);
  const version = segmentEditVersions.get(id) || 0;
  const payload = {
    start: Number($('.start', card).value),
    end: Number($('.end', card).value),
    text: $('.transcript', card).value,
    textStatus: $('.text-status', card).value,
    speakerIds: [...$('.segment-speakers', card).querySelectorAll('input:not([data-none]):checked')].map(input => input.value)
  };
  try {
    await api(`/api/segments/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const saved = state.segments.find(segment => segment.id === id);
    if (saved) Object.assign(saved, payload);
    if ((segmentEditVersions.get(id) || 0) === version) notify('Autosaved locally');
    drawWaveform();
  } catch (error) {
    notify(`Save failed: ${error.message}`, true);
  } finally {
    if ((segmentEditVersions.get(id) || 0) !== version) {
      queuedSegmentSaves.set(id, { item, card });
    }
    savingSegments.delete(id);
    const queued = queuedSegmentSaves.get(id);
    if (queued) {
      queuedSegmentSaves.delete(id);
      const timer = saveTimers.get(id);
      if (timer) clearTimeout(timer);
      saveTimers.delete(id);
      void persistSegment(queued.item, queued.card);
    }
  }
}
function fmt(seconds) {
  const ms = Math.round((seconds % 1) * 1000);
  const whole = Math.floor(seconds);
  return `${String(Math.floor(whole/60)).padStart(2,'0')}:${String(whole%60).padStart(2,'0')}.${String(ms).padStart(3,'0')}`;
}
async function refresh() {
  const data = await api('/api/state');
  Object.assign(state, data);
  $('#projectName').textContent = state.project.name;
  renderRecordings(); renderSpeakers(); renderNewSpeakerSelect(); renderSegments();
}
function renderRecordings() {
  $('#recordingCount').textContent = `${state.recordings.length} files`;
  const root = $('#recordings'); root.replaceChildren();
  state.recordings.forEach(item => {
    const button = document.createElement('button');
    button.className = 'recording-item' + (item.id === state.recordingId ? ' active' : '');
    const name = document.createElement('span'); name.textContent = item.originalName;
    const size = document.createElement('small'); size.textContent = `${(item.sizeBytes/1048576).toFixed(1)} MB`;
    button.append(name,size); button.onclick = () => selectRecording(item.id); root.append(button);
  });
}
function renderSpeakers() {
  const root = $('#speakers'); root.replaceChildren();
  state.speakers.forEach(speaker => {
    const row = document.createElement('div'); row.className='speaker-item';
    const input = document.createElement('input'); input.value=speaker.label; input.setAttribute('aria-label','Speaker label');
    input.addEventListener('change', async () => {
      try { await api(`/api/speakers/${speaker.id}`, {method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({label:input.value})}); await refresh(); notify('Saved locally'); }
      catch(e){ notify(e.message,true); }
    });
    row.append(input); root.append(row);
  });
}
function renderNewSpeakerSelect() {
  const select=$('#speakerForNew'); if(!select)return; const previous=select.value; select.replaceChildren();
  const none=document.createElement('option'); none.value=''; none.textContent='Unassigned'; select.append(none);
  state.speakers.forEach(s=>{const option=document.createElement('option');option.value=s.id;option.textContent=s.label;select.append(option);});
  if(state.speakers.some(s=>s.id===previous))select.value=previous;
}
function renderSegments() {
  const root=$('#segments'); root.replaceChildren();
  const items=state.segments.filter(s=>s.recordingId===state.recordingId);
  $('#segmentCount').textContent=`${items.length} segments`;
  if(!items.length){const empty=document.createElement('div');empty.className='empty-state';empty.textContent='No speech segments yet. Select a range on the waveform to create one.';root.append(empty);drawWaveform();return;}
  for(const item of items){
    const card=$('#segmentTemplate').content.firstElementChild.cloneNode(true);
    $('.start',card).value=item.start; $('.end',card).value=item.end;
    $('.transcript',card).value=item.text; $('.text-status',card).value=item.textStatus;
    const speakerBox=$('.segment-speakers',card);
    const none=document.createElement('label'); const noneInput=document.createElement('input');noneInput.type='checkbox';noneInput.checked=item.speakerIds.length===0;noneInput.dataset.none='1';none.append(noneInput,document.createTextNode('Unassigned'));speakerBox.append(none);
    state.speakers.forEach(speaker=>{
      const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=speaker.id;input.checked=item.speakerIds.includes(speaker.id);label.append(input,document.createTextNode(speaker.label));speakerBox.append(label);
    });
    const noneBox=$('[data-none]',card);
    noneBox.addEventListener('change',()=>{
      if(noneBox.checked)speakerBox.querySelectorAll('input:not([data-none])').forEach(x=>x.checked=false);
      scheduleSegmentSave(item,card);
    });
    speakerBox.querySelectorAll('input:not([data-none])').forEach(x=>x.addEventListener('change',()=>{
      if(x.checked)noneBox.checked=false;
      scheduleSegmentSave(item,card);
    }));
    ['.start','.end','.transcript'].forEach(selector=>{
      $(selector,card).addEventListener('input',()=>scheduleSegmentSave(item,card));
    });
    $('.text-status',card).addEventListener('change',()=>scheduleSegmentSave(item,card));
    $('.save-segment',card).onclick=()=>scheduleSegmentSave(item,card,true);
    $('.delete-segment',card).onclick=async()=>{
      if(!confirm('Delete this segment?'))return;
      const timer=saveTimers.get(item.id);if(timer)clearTimeout(timer);saveTimers.delete(item.id);
      queuedSegmentSaves.delete(item.id);
      try{await api(`/api/segments/${item.id}`,{method:'DELETE'});await refresh();notify('Segment deleted');}
      catch(e){notify(e.message,true);}
    };
    root.append(card);
  }
  drawWaveform();
}
async function selectRecording(id) {
  state.recordingId=id; const item=state.recordings.find(x=>x.id===id);
  audio.src=`/media/${id}`; $('#recordingTitle').textContent=item.originalName;
  state.peaks=[];state.duration=0;state.selection=null;state.zoom=1;state.viewStart=0;syncWaveformControls();$('#createSegment').disabled=true;
  renderRecordings();renderSegments();notify('Loading audio…');
}
function resizeCanvas() {
  const rect=canvas.getBoundingClientRect(), ratio=window.devicePixelRatio||1;
  canvas.width=Math.max(1,Math.floor(rect.width*ratio));canvas.height=Math.floor(144*ratio);
  ctx.setTransform(ratio,0,0,ratio,0,0);drawWaveform();
}
function syncWaveformControls() {
  const window = getVisibleWindow(state.duration, state.zoom, state.viewStart);
  const maxStart = Math.max(0, state.duration - window.span);
  const pan = $('#wavePan');
  if (pan) {
    pan.disabled = !state.duration || state.zoom <= MIN_WAVEFORM_ZOOM;
    pan.value = maxStart ? String(Math.round(window.start / maxStart * 1000)) : '0';
  }
  const zoomOut = $('#zoomOut'), zoomIn = $('#zoomIn'), fit = $('#zoomFit');
  if (zoomOut) zoomOut.disabled = !state.duration || state.zoom <= MIN_WAVEFORM_ZOOM;
  if (zoomIn) zoomIn.disabled = !state.duration || state.zoom >= MAX_WAVEFORM_ZOOM;
  if (fit) fit.disabled = !state.duration || state.zoom === MIN_WAVEFORM_ZOOM;
  const label = $('#zoomLabel');
  if (label) label.textContent = `${state.zoom.toFixed(state.zoom < 10 ? 1 : 0)}×`;
}
function setWaveformZoom(nextZoom) {
  const next = zoomAroundCenter(state.duration, state.zoom, state.viewStart, nextZoom);
  state.zoom = next.zoom;
  state.viewStart = next.viewStart;
  syncWaveformControls();
  drawWaveform();
}
function drawWaveform() {
  const width=canvas.clientWidth,height=144;ctx.clearRect(0,0,width,height);ctx.fillStyle='#0c1826';ctx.fillRect(0,0,width,height);
  const view=getVisibleWindow(state.duration,state.zoom,state.viewStart);
  const timeToX=time=>((time-view.start)/Math.max(view.span,.001))*width;
  ctx.strokeStyle='#26394f';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,height/2);ctx.lineTo(width,height/2);ctx.stroke();
  if(state.peaks.length){
    ctx.fillStyle='#70c8b3';
    for(let x=0;x<width;x++){
      const from=Math.max(0,Math.floor((view.start+x/width*view.span)/state.duration*state.peaks.length));
      const to=Math.min(state.peaks.length,Math.max(from+1,Math.ceil((view.start+(x+1)/width*view.span)/state.duration*state.peaks.length)));
      let peak=0;for(let i=from;i<to;i++)peak=Math.max(peak,state.peaks[i]||0);
      const h=Math.max(1,peak*58);ctx.fillRect(x,height/2-h,1,h*2);
    }
  }else{
    ctx.fillStyle='#91a3b8';ctx.font='12px system-ui';ctx.textAlign='center';
    ctx.fillText(state.recordingId?'Waveform unavailable — use the audio player and range fields below':'Import an audio file to display its waveform',width/2,height/2+4);
  }
  if(state.duration){
    for(const segment of state.segments.filter(s=>s.recordingId===state.recordingId)){
      const left=Math.max(view.start,segment.start),right=Math.min(view.end,segment.end);
      if(right<=left)continue;
      const x=timeToX(left),w=timeToX(right)-x;
      ctx.fillStyle='rgba(104,160,220,.25)';ctx.fillRect(x,8,w,128);
    }
  }
  if(state.selection){
    const left=Math.max(view.start,Math.min(state.selection.start,state.selection.end));
    const right=Math.min(view.end,Math.max(state.selection.start,state.selection.end));
    const x=timeToX(left);
    const w=Math.max(0,timeToX(right)-x);
    ctx.fillStyle='rgba(112,200,179,.25)';ctx.fillRect(x,0,w,height);
    ctx.strokeStyle='#70c8b3';ctx.strokeRect(x+.5,.5,Math.max(0,w-1),height-1);
  }
  if(state.duration&&audio.currentTime>=view.start&&audio.currentTime<=view.end){
    const playhead=timeToX(audio.currentTime);
    ctx.strokeStyle='#f1c979';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(playhead,0);ctx.lineTo(playhead,height);ctx.stroke();
  }
}
audio.addEventListener('loadedmetadata',async()=>{
  state.duration=audio.duration||0;state.zoom=1;state.viewStart=0;$('#duration').textContent=fmt(state.duration);syncWaveformControls();drawWaveform();
  try{
    const response=await fetch(audio.src);const buffer=await response.arrayBuffer();
    if(buffer.byteLength>150*1024*1024)throw new Error('Large file: waveform decoding skipped to protect browser memory');
    const AudioCtx=window.AudioContext||window.webkitAudioContext;if(!AudioCtx)throw new Error('Web Audio is unavailable');
    const ac=new AudioCtx();const decoded=await ac.decodeAudioData(buffer);
    const channel=decoded.getChannelData(0), count=Math.min(3000,Math.floor(channel.length/256));
    const rawPeaks=Array.from({length:count},(_,i)=>{let peak=0;const from=i*256,to=Math.min(channel.length,from+256);for(let j=from;j<to;j++)peak=Math.max(peak,Math.abs(channel[j]));return peak;});\n    state.peaks=normalizePeaks(rawPeaks);
    await ac.close();drawWaveform();notify('Audio ready — local only');
  }catch(error){state.peaks=[];drawWaveform();notify(error.message,true);}
});
audio.addEventListener('timeupdate',()=>{$('#duration').textContent=fmt(audio.currentTime)+' / '+fmt(state.duration);drawWaveform();});
canvas.addEventListener('pointerdown',event=>{
  if(!state.duration)return;const rect=canvas.getBoundingClientRect(),view=getVisibleWindow(state.duration,state.zoom,state.viewStart),time=timeAtPosition(event.clientX,rect.left,rect.width,view);
  state.drag=time;state.selection={start:time,end:time};canvas.setPointerCapture(event.pointerId);drawWaveform();
});
canvas.addEventListener('pointermove',event=>{
  if(state.drag===null)return;const rect=canvas.getBoundingClientRect(),view=getVisibleWindow(state.duration,state.zoom,state.viewStart),time=timeAtPosition(event.clientX,rect.left,rect.width,view);
  state.selection={start:Math.min(state.drag,time),end:Math.max(state.drag,time)};drawWaveform();
  $('#selectionLabel').textContent=fmt(state.selection.start)+' — '+fmt(state.selection.end);
});
canvas.addEventListener('pointerup',()=>{if(state.drag===null)return;state.drag=null;const valid=state.selection&&state.selection.end-state.selection.start>=.01;$('#createSegment').disabled=!valid;if(!valid)state.selection=null;drawWaveform();});
$('#zoomOut').addEventListener('click',()=>setWaveformZoom(state.zoom/1.5));
$('#zoomIn').addEventListener('click',()=>setWaveformZoom(state.zoom*1.5));
$('#zoomFit').addEventListener('click',()=>setWaveformZoom(1));
$('#wavePan').addEventListener('input',event=>{
  const window=getVisibleWindow(state.duration,state.zoom,state.viewStart);
  const maxStart=Math.max(0,state.duration-window.span);
  state.viewStart=maxStart*Number(event.target.value)/1000;
  drawWaveform();
});
$('#createSegment').onclick=async()=>{
  if(!state.selection||!state.recordingId)return;
  try{
    const selected=$('#speakerForNew')?.value;
    const speakerIds=selected?[selected]:[];
    await api('/api/segments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({recordingId:state.recordingId,start:state.selection.start,end:state.selection.end,speakerIds})});
    state.selection=null;$('#createSegment').disabled=true;$('#selectionLabel').textContent='No range selected';await refresh();notify('Segment saved locally');
  }catch(e){notify(e.message,true);}
};
$('#addSpeaker').onclick=async()=>{
  const label=prompt('Speaker display label (for example: Speaker 1, A, Lecturer)');
  if(!label?.trim())return;
  try{await api('/api/speakers',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({label})});await refresh();notify('Speaker created');}
  catch(e){notify(e.message,true);}
};
$('#audioFile').addEventListener('change',async event=>{
  const file=event.target.files?.[0];if(!file)return;
  const form=new FormData();form.append('audio',file);notify('Importing audio…');
  try{const imported=await api('/api/recordings',{method:'POST',body:form});await refresh();await selectRecording(imported.id);notify('Recording imported locally');}
  catch(e){notify(e.message,true);}finally{event.target.value='';}
});
window.addEventListener('beforeunload',event=>{
  if(saveTimers.size||savingSegments.size){
    event.preventDefault();
    event.returnValue='';
  }
});
window.addEventListener('resize',resizeCanvas);
resizeCanvas();refresh().catch(e=>notify(e.message,true));
