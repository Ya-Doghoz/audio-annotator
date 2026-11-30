import { getVisibleWindow, zoomAroundCenter, timeAtPosition, normalizePeaks, buildSpeakerTrackLayout, SPEAKER_COLORS, MIN_WAVEFORM_ZOOM, MAX_WAVEFORM_ZOOM } from '/waveform.js';

const $ = (selector, root = document) => root.querySelector(selector);
const state = { project:null, recordings:[], speakers:[], segments:[], recordingId:null, duration:0, peaks:[], selection:null, drag:null, zoom:1, viewStart:0, trackLayout:null, timelineHeight:0, activeSegmentId:null };
const saveTimers = new Map();
const savingSegments = new Set();
const queuedSegmentSaves = new Map();
const segmentEditVersions = new Map();
const audio = $('#audio'), canvas = $('#waveform'), ctx = canvas.getContext('2d');

const ICONS = {
  audio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V6l10-2.5V15"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="15" r="2.5"/></svg>'
};

function toast(message, type = 'info') {
  const root = $('#toasts');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  root.append(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 320);
  }, 2800);
}

function notify(message, error = false) {
  const pill = $('#saveState');
  pill.textContent = message;
  pill.classList.toggle('error', Boolean(error));
  if (error) toast(message, 'error');
}

async function api(url, options = {}) {
  const response = await fetch(url, options);
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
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
function fmtShort(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(whole/60)).padStart(2,'0')}:${String(whole%60).padStart(2,'0')}`;
}
async function refresh() {
  const data = await api('/api/state');
  Object.assign(state, data);
  $('#projectName').textContent = state.project.name;
  renderRecordings(); renderSpeakers(); renderNewSpeakerSelect(); renderSegments();
}
function renderRecordings() {
  $('#recordingCount').textContent = String(state.recordings.length);
  const root = $('#recordings'); root.replaceChildren();
  if (!state.recordings.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state compact';
    empty.innerHTML = '<p><strong>No recordings yet</strong></p><p>Import your first audio file to start annotating.</p>';
    root.append(empty);
    return;
  }
  state.recordings.forEach(item => {
    const button = document.createElement('button');
    button.className = 'recording-item' + (item.id === state.recordingId ? ' active' : '');
    const icon = document.createElement('span'); icon.className = 'file-icon'; icon.innerHTML = ICONS.audio;
    const name = document.createElement('span'); name.className = 'recording-name'; name.textContent = item.originalName;
    const size = document.createElement('small'); size.textContent = `${(item.sizeBytes/1048576).toFixed(1)} MB`;
    button.append(icon, name, size);
    button.onclick = () => selectRecording(item.id);
    root.append(button);
  });
}
function renderSpeakers() {
  const root = $('#speakers'); root.replaceChildren();
  if (!state.speakers.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state compact';
    empty.innerHTML = '<p><strong>No speakers yet</strong></p><p>Add one to attribute speech in your segments.</p>';
    root.append(empty);
    return;
  }
  state.speakers.forEach((speaker,index) => {
    const row = document.createElement('div'); row.className='speaker-item';
    const color = SPEAKER_COLORS[index % SPEAKER_COLORS.length];
    const marker = document.createElement('span'); marker.className='speaker-color-dot'; marker.style.background=color;
    const input = document.createElement('input'); input.value=speaker.label; input.setAttribute('aria-label','Speaker label');
    input.addEventListener('change', async () => {
      try { await api(`/api/speakers/${speaker.id}`, {method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({label:input.value})}); await refresh(); notify('Speaker label saved'); toast('Speaker label saved', 'success'); }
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
  const stat=$('#annotatedStat');
  if(stat){
    const labeledSeconds=items.reduce((sum,s)=>sum+Math.max(0,Number(s.end)-Number(s.start)),0);
    stat.textContent=items.length?`${fmtShort(labeledSeconds)} labeled`:'';
  }
  if(!items.length){
    const empty=document.createElement('div');empty.className='empty-state';
    empty.textContent=state.recordingId
      ?'No speech segments yet. Drag across the waveform to create the first segment.'
      :'Import a recording to begin annotating.';
    root.append(empty);resizeCanvas();return;
  }
  for(const item of items){
    const card=$('#segmentTemplate').content.firstElementChild.cloneNode(true);
    if(item.id===state.activeSegmentId)card.classList.add('active');
    const rounded=value=>Number(Number(value).toFixed(3));
    $('.start',card).value=rounded(item.start); $('.end',card).value=rounded(item.end);
    $('.transcript',card).value=item.text; $('.text-status',card).value=item.textStatus;
    card.dataset.status=item.textStatus;
    const firstSpeakerIndex=state.speakers.findIndex(s=>item.speakerIds.includes(s.id));
    const color=firstSpeakerIndex>=0?SPEAKER_COLORS[firstSpeakerIndex%SPEAKER_COLORS.length]:'#64748b';
    $('.segment-color-dot',card).style.background=color;
    card.style.setProperty('--speaker-color',color);
    $('.segment-speaker-label',card).textContent=item.speakerIds.length
      ? item.speakerIds.map(id=>state.speakers.find(s=>s.id===id)?.label||'Unknown').join(' + ')
      : 'Unassigned';
    const speakerBox=$('.segment-speakers',card);
    const none=document.createElement('label'); none.className='speaker-choice';
    const noneInput=document.createElement('input');noneInput.type='checkbox';noneInput.checked=item.speakerIds.length===0;noneInput.dataset.none='1';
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
    $('.text-status',card).addEventListener('change',()=>{
      card.dataset.status=$('.text-status',card).value;
      scheduleSegmentSave(item,card);
    });
    $('.save-segment',card).onclick=()=>scheduleSegmentSave(item,card,true);
    $('.jump-segment',card).onclick=()=>{
      state.activeSegmentId=item.id;
      audio.currentTime=item.start;
      renderSegments();
      audio.play().catch(()=>{});
    };
    $('.delete-segment',card).onclick=async()=>{
      if(!confirm('Delete this segment?'))return;
      const timer=saveTimers.get(item.id);if(timer)clearTimeout(timer);saveTimers.delete(item.id);
      queuedSegmentSaves.delete(item.id);
      try{await api(`/api/segments/${item.id}`,{method:'DELETE'});if(state.activeSegmentId===item.id)state.activeSegmentId=null;await refresh();notify('Segment deleted');toast('Segment deleted','success');}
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
      const row=document.createElement('div');row.className='timeline-track-label';row.style.height=`${track.height}px`;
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
function fillRoundedRect(context,x,y,width,height,radius) {
  const r=Math.min(radius,height/2,Math.max(0,width/2));
  if(typeof context.roundRect==='function'){context.beginPath();context.roundRect(x,y,width,height,r);context.fill();}
  else context.fillRect(x,y,width,height);
}
function drawWaveform() {
  const width=canvas.clientWidth,height=state.timelineHeight||RULER_HEIGHT+WAVEFORM_HEIGHT+60;
  if(!width||!height)return;
  ctx.clearRect(0,0,width,height);
  ctx.fillStyle='#0b0e14';ctx.fillRect(0,0,width,height);
  const view=getVisibleWindow(state.duration,state.zoom,state.viewStart);
  const timeToX=time=>((time-view.start)/Math.max(view.span,.001))*width;

  ctx.fillStyle='#0d1017';ctx.fillRect(0,0,width,RULER_HEIGHT);
  ctx.fillStyle='#0b0e14';ctx.fillRect(0,WAVEFORM_TOP,width,WAVEFORM_HEIGHT);
  const baseline=WAVEFORM_TOP+WAVEFORM_HEIGHT/2;
  ctx.strokeStyle='rgba(148,163,184,.16)';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,baseline+.5);ctx.lineTo(width,baseline+.5);ctx.stroke();

  if(state.duration){
    const step=getAxisStep(view.span);
    ctx.font='10px ui-monospace, Menlo, Consolas, monospace';
    for(let time=Math.ceil(view.start/step)*step;time<=view.end;time+=step){
      const x=timeToX(time);
      ctx.strokeStyle='rgba(148,163,184,.07)';ctx.beginPath();ctx.moveTo(x+.5,0);ctx.lineTo(x+.5,height);ctx.stroke();
      ctx.fillStyle='#64748b';ctx.textAlign='left';
      ctx.fillText(formatAxisTime(time),Math.min(width-42,Math.max(2,x+4)),18);
    }
  }
  const waveGrad=ctx.createLinearGradient(0,WAVEFORM_TOP,0,WAVEFORM_BOTTOM);
  waveGrad.addColorStop(0,'#38bdf8');waveGrad.addColorStop(.5,'#818cf8');waveGrad.addColorStop(1,'#a78bfa');
  if(state.peaks.length&&state.duration){
    ctx.fillStyle=waveGrad;
    for(let x=0;x<width;x++){
      const from=Math.max(0,Math.floor((view.start+x/width*view.span)/state.duration*state.peaks.length));
      const to=Math.min(state.peaks.length,Math.max(from+1,Math.ceil((view.start+(x+1)/width*view.span)/state.duration*state.peaks.length)));
      let peak=0;for(let i=from;i<to;i++)peak=Math.max(peak,state.peaks[i]||0);
      const h=Math.max(1,peak*(WAVEFORM_HEIGHT*.43));
      ctx.fillRect(x,baseline-h,1,Math.max(2,h*2));
    }
  }else{
    ctx.fillStyle='#5f6b80';ctx.font='12px Inter, system-ui, sans-serif';ctx.textAlign='center';
    ctx.fillText(state.recordingId?'Waveform unavailable — use the audio player and range fields below':'Import an audio file to display its waveform',width/2,baseline+4);
  }

  if(state.selection){
    const left=Math.max(view.start,Math.min(state.selection.start,state.selection.end));
    const right=Math.min(view.end,Math.max(state.selection.start,state.selection.end));
    if(right>left){
      const x=timeToX(left),w=timeToX(right)-x;
      ctx.fillStyle='rgba(99,102,241,.2)';ctx.fillRect(x,WAVEFORM_TOP,w,WAVEFORM_HEIGHT);
      ctx.strokeStyle='rgba(129,140,248,.85)';ctx.lineWidth=1;ctx.strokeRect(x+.5,WAVEFORM_TOP+.5,Math.max(0,w-1),WAVEFORM_HEIGHT-1);
      ctx.strokeStyle='rgba(165,180,252,.9)';
      ctx.beginPath();ctx.moveTo(x+.5,WAVEFORM_TOP);ctx.lineTo(x+.5,WAVEFORM_BOTTOM);
      ctx.moveTo(x+Math.max(0,w)-.5,WAVEFORM_TOP);ctx.lineTo(x+Math.max(0,w)-.5,WAVEFORM_BOTTOM);ctx.stroke();
    }
  }

  let y=WAVEFORM_BOTTOM+8;
  (state.trackLayout||[]).forEach((track,index)=>{
    ctx.fillStyle=index%2?'rgba(255,255,255,.014)':'rgba(255,255,255,.004)';ctx.fillRect(0,y,width,track.height);
    ctx.strokeStyle='rgba(148,163,184,.08)';ctx.beginPath();ctx.moveTo(0,y+.5);ctx.lineTo(width,y+.5);ctx.stroke();
    track.items.forEach(({segment,lane})=>{
      const left=Math.max(view.start,segment.start),right=Math.min(view.end,segment.end);
      if(right<=left)return;
      const x=timeToX(left),w=Math.max(2,timeToX(right)-x);
      const barY=y+5+lane*20,barHeight=16;
      const active=segment.id===state.activeSegmentId;
      if(active){ctx.shadowColor=track.color;ctx.shadowBlur=12;}
      ctx.globalAlpha=active?1:.88;
      ctx.fillStyle=track.color;fillRoundedRect(ctx,x,barY,w,barHeight,5);
      ctx.shadowBlur=0;ctx.globalAlpha=1;
      if(w>48){
        ctx.save();ctx.beginPath();ctx.rect(x+6,barY,w-12,barHeight);ctx.clip();
        ctx.fillStyle='rgba(9,12,19,.95)';ctx.font='600 10px Inter, system-ui, sans-serif';ctx.textAlign='left';
        ctx.fillText(segment.text||'Speech',x+7,barY+11.5);ctx.restore();
      }
    });
    y+=track.height+TRACK_GAP;
  });

  if(state.duration&&audio.currentTime>=view.start&&audio.currentTime<=view.end){
    const playhead=timeToX(audio.currentTime);
    ctx.strokeStyle='rgba(251,191,36,.3)';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(playhead,0);ctx.lineTo(playhead,height);ctx.stroke();
    ctx.strokeStyle='#fbbf24';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(playhead,0);ctx.lineTo(playhead,height);ctx.stroke();
    ctx.fillStyle='#fbbf24';ctx.beginPath();ctx.arc(playhead,baseline,3.5,0,Math.PI*2);ctx.fill();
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
    await ac.close();drawWaveform();notify('Audio ready — local only');toast('Audio ready — local only','success');
  }catch(error){state.peaks=[];drawWaveform();notify(error.message,true);}
});
audio.addEventListener('timeupdate',()=>{$('#duration').textContent=fmt(audio.currentTime)+' / '+fmt(state.duration);drawWaveform();});
document.addEventListener('keydown',event=>{
  if(event.code!=='Space'||event.target!==document.body||!audio.src)return;
  event.preventDefault();
  if(audio.paused)audio.play().catch(()=>{});else audio.pause();
});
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
    state.selection=null;$('#createSegment').disabled=true;$('#selectionLabel').textContent='No range selected';await refresh();notify('Segment saved locally');toast('Speech segment created','success');
    const list=$('#segments');
    if(list?.lastElementChild)list.lastElementChild.scrollIntoView({behavior:'smooth',block:'nearest'});
  }catch(e){notify(e.message,true);}
};
$('#addSpeaker').onclick=async()=>{
  const label=prompt('Speaker display label (for example: Speaker 1, A, Lecturer)');
  if(!label?.trim())return;
  try{await api('/api/speakers',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({label})});await refresh();notify('Speaker created');toast('Speaker created','success');}
  catch(e){notify(e.message,true);}
};
$('#audioFile').addEventListener('change',async event=>{
  const file=event.target.files?.[0];if(!file)return;
  const form=new FormData();form.append('audio',file);
  const uploadButton=document.querySelector('label[for="audioFile"]');
  uploadButton?.classList.add('loading');
  notify('Importing audio…');
  try{const imported=await api('/api/recordings',{method:'POST',body:form});await refresh();await selectRecording(imported.id);notify('Recording imported locally');toast('Recording imported — stays on this device','success');}
  catch(e){notify(e.message,true);}
  finally{uploadButton?.classList.remove('loading');event.target.value='';}
});
window.addEventListener('beforeunload',event=>{
  if(saveTimers.size||savingSegments.size){
    event.preventDefault();
    event.returnValue='';
  }
});
window.addEventListener('resize',resizeCanvas);
resizeCanvas();refresh().catch(e=>notify(e.message,true));
