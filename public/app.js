import { getVisibleWindow, zoomAroundCenter, timeAtPosition, normalizePeaks, buildSpeakerTrackLayout, resolveSegmentAttribution, readableTextColor, SPEAKER_COLORS, UNASSIGNED_TRACK_COLOR, UNKNOWN_TRACK_COLOR, MIN_WAVEFORM_ZOOM, MAX_WAVEFORM_ZOOM } from '/waveform.js';

const $ = (selector, root = document) => root.querySelector(selector);
const state = { project:null, recordings:[], speakers:[], segments:[], recordingId:null, duration:0, peaks:[], selection:null, drag:null, zoom:1, viewStart:0, trackLayout:null, timelineHeight:0, activeSegmentId:null };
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
  const el = $('#saveState');
  el.textContent = message;
  el.dataset.state = error ? 'error' : message.endsWith('…') ? 'busy' : 'ok';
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
  const speakerIds = [...$('.segment-speakers', card).querySelectorAll('input:not([data-none]):checked')].map(input => input.value);
  // Attribution payload follows the reviewed PR #10 contract: linking or an
  // explicit 'Unassigned' choice declares 'unassigned'; otherwise a stored
  // 'unknown' review is preserved. The current main API ignores the extra
  // field; PR #10 honors it. No unknown-declaration editor ships here (it
  // arrives with PR #10).
  const speakerAttribution = speakerIds.length || $('[data-none]', card).checked
    ? 'unassigned'
    : item.speakerAttribution === 'unknown' ? 'unknown' : 'unassigned';
  const payload = {
    start: Number($('.start', card).value),
    end: Number($('.end', card).value),
    text: $('.transcript', card).value,
    textStatus: $('.text-status', card).value,
    speakerIds,
    speakerAttribution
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
  if (!state.recordings.length) {
    const empty = document.createElement('div'); empty.className = 'empty-state';
    empty.textContent = 'No recordings yet. Import audio to begin.';
    root.append(empty); return;
  }
  state.recordings.forEach(item => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'recording-item' + (item.id === state.recordingId ? ' active' : '');
    const name = document.createElement('span'); name.textContent = item.originalName;
    const size = document.createElement('small'); size.textContent = `${(item.sizeBytes/1048576).toFixed(1)} MB`;
    button.append(name,size); button.onclick = () => selectRecording(item.id); root.append(button);
  });
}
function renderSpeakers() {
  const count = $('#speakerCount'); if (count) count.textContent = `${state.speakers.length} speakers`;
  const root = $('#speakers'); root.replaceChildren();
  if (!state.speakers.length) {
    const empty = document.createElement('div'); empty.className = 'empty-state';
    empty.textContent = 'No speakers yet. Add one above.';
    root.append(empty); return;
  }
  state.speakers.forEach((speaker,index) => {
    const row = document.createElement('div'); row.className='speaker-item';
    const color = SPEAKER_COLORS[index % SPEAKER_COLORS.length];
    const marker = document.createElement('span'); marker.className='speaker-color-dot'; marker.style.background=color;
    const input = document.createElement('input'); input.value=speaker.label; input.maxLength=80; input.setAttribute('aria-label',`Speaker label: ${speaker.label}`);
    input.addEventListener('change', async () => {
      try { await api(`/api/speakers/${speaker.id}`, {method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({label:input.value})}); await refresh(); notify('Saved locally'); }
      catch(e){ notify(e.message,true); }
    });
    row.append(marker,input); root.append(row);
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
  if(!items.length){
    const empty=document.createElement('div');empty.className='empty-state';
    empty.textContent='No speech segments yet. Drag across the waveform to create the first segment.';
    root.append(empty);resizeCanvas();return;
  }
  for(const item of items){
    const card=$('#segmentTemplate').content.firstElementChild.cloneNode(true);
    if(item.id===state.activeSegmentId)card.classList.add('active');
    $('.start',card).value=item.start; $('.end',card).value=item.end;
    $('.transcript',card).value=item.text; $('.text-status',card).value=item.textStatus;
    const attribution=resolveSegmentAttribution(item);
    card.dataset.attribution=attribution;
    const badge=$('.attribution-badge',card);
    badge.dataset.state=attribution;
    badge.textContent=attribution==='assigned'?'Assigned':attribution==='unknown'?'Unknown':'Unassigned';
    const firstSpeakerIndex=state.speakers.findIndex(s=>item.speakerIds.includes(s.id));
    const color=attribution==='assigned'&&firstSpeakerIndex>=0?SPEAKER_COLORS[firstSpeakerIndex%SPEAKER_COLORS.length]
      :attribution==='unknown'?UNKNOWN_TRACK_COLOR:UNASSIGNED_TRACK_COLOR;
    $('.segment-color-dot',card).style.background=color;
    $('.segment-speaker-label',card).textContent=item.speakerIds.length
      ? item.speakerIds.map(id=>state.speakers.find(s=>s.id===id)?.label||id).join(' + ')
      : 'Speech segment';
    const speakerBox=$('.segment-speakers',card);
    const none=document.createElement('label'); none.className='speaker-choice';
    const noneInput=document.createElement('input');noneInput.type='checkbox';noneInput.checked=item.speakerIds.length===0&&attribution!=='unknown';noneInput.dataset.none='1';
    none.append(noneInput,document.createTextNode('Unassigned'));speakerBox.append(none);
    state.speakers.forEach((speaker,index)=>{
      const label=document.createElement('label');label.className='speaker-choice';
      const input=document.createElement('input');input.type='checkbox';input.value=speaker.id;input.checked=item.speakerIds.includes(speaker.id);
      const marker=document.createElement('span');marker.className='speaker-color-dot';marker.style.background=SPEAKER_COLORS[index%SPEAKER_COLORS.length];
      label.append(input,marker,document.createTextNode(speaker.label));speakerBox.append(label);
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
    $('.jump-segment',card).onclick=()=>{
      state.activeSegmentId=item.id;
      audio.currentTime=item.start;
      ensureTimeVisible(item.start);
      renderSegments();
      audio.play().catch(()=>{});
    };
    $('.delete-segment',card).onclick=async()=>{
      if(!confirm('Delete this segment?'))return;
      const timer=saveTimers.get(item.id);if(timer)clearTimeout(timer);saveTimers.delete(item.id);
      queuedSegmentSaves.delete(item.id);
      try{await api(`/api/segments/${item.id}`,{method:'DELETE'});if(state.activeSegmentId===item.id)state.activeSegmentId=null;await refresh();notify('Segment deleted');}
      catch(e){notify(e.message,true);}
    };
    root.append(card);
  }
  resizeCanvas();
}
async function selectRecording(id) {
  state.recordingId=id; const item=state.recordings.find(x=>x.id===id);
  audio.src=`/media/${id}`; $('#recordingTitle').textContent=item.originalName;
  state.peaks=[];state.duration=0;state.selection=null;state.zoom=1;state.viewStart=0;state.activeSegmentId=null;resizeCanvas();$('#createSegment').disabled=true;
  renderRecordings();renderSegments();notify('Loading audio…');
}
const RULER_HEIGHT=28;
const WAVEFORM_HEIGHT=126;
const TRACK_GAP=6;
const WAVEFORM_TOP=RULER_HEIGHT;
const WAVEFORM_BOTTOM=RULER_HEIGHT+WAVEFORM_HEIGHT;
function formatAxisTime(seconds) {
  const value=Math.max(0,Math.floor(seconds));
  const hours=Math.floor(value/3600),minutes=Math.floor(value%3600/60),secs=value%60;
  return hours>0?`${String(hours).padStart(2,'0')}:${String(minutes).padStart(2,'0')}:${String(secs).padStart(2,'0')}`:`${String(minutes).padStart(2,'0')}:${String(secs).padStart(2,'0')}`;
}
function getAxisStep(span) {
  const target=span/7;
  const steps=[.1,.2,.5,1,2,5,10,15,30,60,120,300,600,900,1800,3600];
  return steps.find(step=>step>=target)||7200;
}
function resizeCanvas() {
  const layout=buildSpeakerTrackLayout(state.segments,state.speakers,state.recordingId);
  state.trackLayout=layout.tracks;
  state.timelineHeight=RULER_HEIGHT+WAVEFORM_HEIGHT+8+layout.totalHeight;
  const labels=$('#timelineTrackLabels');
  if(labels){
    labels.replaceChildren();
    layout.tracks.forEach(track=>{
      const row=document.createElement('div');
      row.className='timeline-track-label'+(track.id===null?' is-unassigned':track.id==='unknown'?' is-unknown':'');
      row.style.height=`${track.height}px`;
      const marker=document.createElement('span');marker.className='speaker-color-dot';marker.style.background=track.color;
      const name=document.createElement('span');name.className='timeline-track-name';name.textContent=track.label;
      const count=document.createElement('small');count.textContent=String(track.items.length);
      row.append(marker,name,count);labels.append(row);
    });
  }
  const audioLabel=$('#timelineAudioLabel');
  if(audioLabel)audioLabel.style.height=`${WAVEFORM_HEIGHT+8}px`;
  const rulerSpacer=$('#timelineRulerSpacer');
  if(rulerSpacer)rulerSpacer.style.height=`${RULER_HEIGHT}px`;
  const rect=canvas.getBoundingClientRect(),ratio=window.devicePixelRatio||1;
  canvas.style.height=`${state.timelineHeight}px`;
  canvas.width=Math.max(1,Math.floor(rect.width*ratio));
  canvas.height=Math.max(1,Math.floor(state.timelineHeight*ratio));
  ctx.setTransform(ratio,0,0,ratio,0,0);
  syncWaveformControls();drawWaveform();
}
function syncWaveformControls() {
  const view=getVisibleWindow(state.duration,state.zoom,state.viewStart);
  const maxStart=Math.max(0,state.duration-view.span);
  const pan=$('#wavePan');
  if(pan){pan.disabled=!state.duration||state.zoom<=MIN_WAVEFORM_ZOOM;pan.value=maxStart?String(Math.round(view.start/maxStart*1000)):'0';}
  const zoomOut=$('#zoomOut'),zoomIn=$('#zoomIn'),fit=$('#zoomFit');
  if(zoomOut)zoomOut.disabled=!state.duration||state.zoom<=MIN_WAVEFORM_ZOOM;
  if(zoomIn)zoomIn.disabled=!state.duration||state.zoom>=MAX_WAVEFORM_ZOOM;
  if(fit)fit.disabled=!state.duration||state.zoom===MIN_WAVEFORM_ZOOM;
  const label=$('#zoomLabel');if(label)label.textContent=`${state.zoom.toFixed(state.zoom<10?1:0)}×`;
}
function setWaveformZoom(nextZoom) {
  const next=zoomAroundCenter(state.duration,state.zoom,state.viewStart,nextZoom);
  state.zoom=next.zoom;state.viewStart=next.viewStart;syncWaveformControls();drawWaveform();
}
function ensureTimeVisible(time) {
  if(!state.duration)return;
  const view=getVisibleWindow(state.duration,state.zoom,state.viewStart);
  if(time>=view.start&&time<=view.end)return;
  const maxStart=Math.max(0,state.duration-view.span);
  state.viewStart=Math.min(Math.max(0,time-view.span/2),maxStart);
  syncWaveformControls();
}
function fillRoundedRect(context,x,y,width,height,radius) {
  const r=Math.min(radius,height/2,Math.max(0,width/2));
  if(typeof context.roundRect==='function'){context.beginPath();context.roundRect(x,y,width,height,r);context.fill();}
  else context.fillRect(x,y,width,height);
}
/* Canvas palette mirrors the design tokens in styles.css (marked canvas-sync). */
function drawWaveform() {
  const width=canvas.clientWidth,height=state.timelineHeight||RULER_HEIGHT+WAVEFORM_HEIGHT+60;
  if(!width||!height)return;
  ctx.clearRect(0,0,width,height);
  ctx.fillStyle='#0a111c';ctx.fillRect(0,0,width,height);
  const view=getVisibleWindow(state.duration,state.zoom,state.viewStart);
  const timeToX=time=>((time-view.start)/Math.max(view.span,.001))*width;

  ctx.fillStyle='#111a2b';ctx.fillRect(0,0,width,RULER_HEIGHT);
  ctx.fillStyle='#0d1524';ctx.fillRect(0,WAVEFORM_TOP,width,WAVEFORM_HEIGHT);
  const baseline=WAVEFORM_TOP+WAVEFORM_HEIGHT/2;
  ctx.strokeStyle='#31445a';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,baseline);ctx.lineTo(width,baseline);ctx.stroke();

  if(state.duration){
    const step=getAxisStep(view.span);
    for(let time=Math.ceil(view.start/step)*step;time<=view.end;time+=step){
      const x=timeToX(time);
      ctx.strokeStyle='#22334c';ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,height);ctx.stroke();
      ctx.fillStyle='#a7b4c9';ctx.font='10px system-ui';ctx.textAlign='left';
      ctx.fillText(formatAxisTime(time),Math.min(width-38,Math.max(2,x+3)),18);
    }
  }
  if(state.peaks.length&&state.duration){
    ctx.fillStyle='#93c5fd';
    for(let x=0;x<width;x++){
      const from=Math.max(0,Math.floor((view.start+x/width*view.span)/state.duration*state.peaks.length));
      const to=Math.min(state.peaks.length,Math.max(from+1,Math.ceil((view.start+(x+1)/width*view.span)/state.duration*state.peaks.length)));
      let peak=0;for(let i=from;i<to;i++)peak=Math.max(peak,state.peaks[i]||0);
      const h=Math.max(1,peak*(WAVEFORM_HEIGHT*.43));
      ctx.fillRect(x,baseline-h,1,Math.max(2,h*2));
    }
  }else{
    ctx.fillStyle='#a7b4c9';ctx.font='12px system-ui';ctx.textAlign='center';
    ctx.fillText(state.recordingId?'Waveform unavailable — use the audio player and range fields below':'Import an audio file to display its waveform',width/2,baseline+4);
  }

  if(state.selection){
    const left=Math.max(view.start,Math.min(state.selection.start,state.selection.end));
    const right=Math.min(view.end,Math.max(state.selection.start,state.selection.end));
    if(right>left){
      const x=timeToX(left),w=timeToX(right)-x;
      ctx.fillStyle='rgba(52,211,153,.22)';ctx.fillRect(x,WAVEFORM_TOP,w,WAVEFORM_HEIGHT);
      ctx.strokeStyle='#34d399';ctx.strokeRect(x+.5,WAVEFORM_TOP+.5,Math.max(0,w-1),WAVEFORM_HEIGHT-1);
    }
  }

  let y=WAVEFORM_BOTTOM+8;
  (state.trackLayout||[]).forEach((track,index)=>{
    ctx.fillStyle=index%2?'#0f1929':'#111d2f';ctx.fillRect(0,y,width,track.height);
    ctx.strokeStyle='#26384b';ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(width,y);ctx.stroke();
    track.items.forEach(({segment,lane})=>{
      const left=Math.max(view.start,segment.start),right=Math.min(view.end,segment.end);
      if(right<=left)return;
      const x=timeToX(left),w=Math.max(2,timeToX(right)-x);
      const barY=y+5+lane*20,barHeight=16;
      const isActive=segment.id===state.activeSegmentId;
      ctx.globalAlpha=isActive?1:.9;
      ctx.fillStyle=track.color;fillRoundedRect(ctx,x,barY,w,barHeight,4);
      ctx.globalAlpha=1;
      if(isActive){ctx.strokeStyle='#fbbf24';ctx.lineWidth=2;ctx.strokeRect(x-1,barY-1,w+2,barHeight+2);ctx.lineWidth=1;}
      if(w>48){
        ctx.save();ctx.beginPath();ctx.rect(x+5,barY,w-10,barHeight);ctx.clip();
        ctx.fillStyle=readableTextColor(track.color);ctx.font='10px system-ui';ctx.textAlign='left';
        ctx.fillText(segment.text||'Speech',x+6,barY+11);ctx.restore();
      }
    });
    y+=track.height+TRACK_GAP;
  });

  if(state.duration&&audio.currentTime>=view.start&&audio.currentTime<=view.end){
    const playhead=timeToX(audio.currentTime);
    ctx.strokeStyle='#fbbf24';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(playhead,0);ctx.lineTo(playhead,height);ctx.stroke();
    ctx.fillStyle='#fbbf24';ctx.beginPath();ctx.arc(playhead,baseline,3,0,Math.PI*2);ctx.fill();
  }
}
function handleTimelineTrackClick(event,rect,localY) {
  const view=getVisibleWindow(state.duration,state.zoom,state.viewStart);
  const time=timeAtPosition(event.clientX,rect.left,rect.width,view);
  let y=WAVEFORM_BOTTOM+8;
  for(const track of state.trackLayout||[]){
    if(localY>=y&&localY<=y+track.height){
      for(const entry of track.items){
        const top=y+5+entry.lane*20,bottom=top+16;
        if(localY>=top&&localY<=bottom&&time>=entry.segment.start&&time<=entry.segment.end){
          state.activeSegmentId=entry.segment.id;audio.currentTime=entry.segment.start;renderSegments();return;
        }
      }
      return;
    }
    y+=track.height+TRACK_GAP;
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
    const rawPeaks=Array.from({length:count},(_,i)=>{let peak=0;const from=i*256,to=Math.min(channel.length,from+256);for(let j=from;j<to;j++)peak=Math.max(peak,Math.abs(channel[j]));return peak;});
    state.peaks=normalizePeaks(rawPeaks);
    await ac.close();drawWaveform();notify('Audio ready — local only');
  }catch(error){state.peaks=[];drawWaveform();notify(error.message,true);}
});
audio.addEventListener('timeupdate',()=>{$('#duration').textContent=fmt(audio.currentTime)+' / '+fmt(state.duration);drawWaveform();});
canvas.addEventListener('pointerdown',event=>{
  if(!state.duration)return;
  const rect=canvas.getBoundingClientRect(),localY=event.clientY-rect.top;
  if(localY<WAVEFORM_TOP||localY>WAVEFORM_BOTTOM){handleTimelineTrackClick(event,rect,localY);return;}
  const view=getVisibleWindow(state.duration,state.zoom,state.viewStart);
  const time=timeAtPosition(event.clientX,rect.left,rect.width,view);
  state.drag=time;state.selection={start:time,end:time};canvas.setPointerCapture(event.pointerId);drawWaveform();
});
canvas.addEventListener('pointermove',event=>{
  if(state.drag===null)return;
  const rect=canvas.getBoundingClientRect(),view=getVisibleWindow(state.duration,state.zoom,state.viewStart);
  const time=timeAtPosition(event.clientX,rect.left,rect.width,view);
  state.selection={start:Math.min(state.drag,time),end:Math.max(state.drag,time)};drawWaveform();
  $('#selectionLabel').textContent=fmt(state.selection.start)+' — '+fmt(state.selection.end);
});
canvas.addEventListener('pointerup',()=>{
  if(state.drag===null)return;state.drag=null;
  const valid=state.selection&&state.selection.end-state.selection.start>=.01;
  $('#createSegment').disabled=!valid;if(!valid)state.selection=null;drawWaveform();
});
canvas.addEventListener('pointercancel',()=>{
  state.drag=null;state.selection=null;$('#createSegment').disabled=true;drawWaveform();
});
canvas.addEventListener('keydown',event=>{
  if(!state.duration)return;
  const step=event.shiftKey?10:1;
  let handled=true;
  switch(event.key){
    case 'ArrowLeft': audio.currentTime=Math.max(0,audio.currentTime-step);ensureTimeVisible(audio.currentTime);break;
    case 'ArrowRight': audio.currentTime=Math.min(state.duration,audio.currentTime+step);ensureTimeVisible(audio.currentTime);break;
    case 'Home': audio.currentTime=0;ensureTimeVisible(0);break;
    case 'End': audio.currentTime=Math.max(0,state.duration-0.05);ensureTimeVisible(audio.currentTime);break;
    case '+': case '=': setWaveformZoom(state.zoom*1.5);break;
    case '-': case '_': setWaveformZoom(state.zoom/1.5);break;
    case ' ': case 'Spacebar': if(audio.paused)audio.play().catch(()=>{});else audio.pause();break;
    case 'Escape':
      state.drag=null;state.selection=null;$('#createSegment').disabled=true;
      $('#selectionLabel').textContent='No range selected';drawWaveform();break;
    default: handled=false;
  }
  if(handled)event.preventDefault();
});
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
$('#newSpeakerForm').addEventListener('submit',async event=>{
  event.preventDefault();
  const input=$('#newSpeakerLabel');
  const label=input.value.trim();
  if(!label){input.focus();return;}
  try{await api('/api/speakers',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({label})});input.value='';await refresh();notify('Speaker created');}
  catch(e){notify(e.message,true);}
});
$('#importAudio').addEventListener('click',()=>$('#audioFile').click());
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
