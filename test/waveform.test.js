import test from 'node:test';
import assert from 'node:assert/strict';
import { getVisibleWindow, zoomAroundCenter, timeAtPosition, normalizePeaks, buildSpeakerTrackLayout, resolveSegmentAttribution, readableTextColor, SPEAKER_COLORS, UNASSIGNED_TRACK_COLOR, UNKNOWN_TRACK_COLOR, MAX_WAVEFORM_ZOOM } from '../public/waveform.js';

test('full waveform view spans the complete recording',()=>{
  assert.deepEqual(getVisibleWindow(120,1,0),{start:0,end:120,span:120});
});

test('zoom keeps the current viewport center and clamps at recording edges',()=>{
  const zoomed=zoomAroundCenter(100,1,0,4);
  assert.equal(zoomed.zoom,4);
  assert.deepEqual(getVisibleWindow(100,zoomed.zoom,zoomed.viewStart),{start:37.5,end:62.5,span:25});
  const far=zoomAroundCenter(100,4,75,8);
  assert.deepEqual(getVisibleWindow(100,far.zoom,far.viewStart),{start:81.25,end:93.75,span:12.5});
});

test('zoom is clamped to supported minimum and maximum',()=>{
  assert.equal(zoomAroundCenter(10,1,0,0).zoom,1);
  assert.equal(zoomAroundCenter(10,1,0,MAX_WAVEFORM_ZOOM*2).zoom,MAX_WAVEFORM_ZOOM);
});

test('pointer coordinates map to the visible time window, not the whole recording',()=>{
  const view=getVisibleWindow(100,4,25);
  assert.equal(timeAtPosition(50,0,100,view),37.5);
  assert.equal(timeAtPosition(-5,0,100,view),25);
  assert.equal(timeAtPosition(105,0,100,view),50);
});


test('quiet recordings are normalized to a visible waveform',()=>{
  const peaks=[0.0001,0.0002,0.0003,0.0004,0.0005];
  const normalized=normalizePeaks(peaks);
  assert.ok(normalized[4] >= 0.8);
  assert.ok(normalized[0] > 0);
  assert.ok(normalized[0] < normalized[4]);
});

test('normalization preserves silence and limits isolated transients',()=>{
  assert.deepEqual(normalizePeaks([0,0,0]),[0,0,0]);
  const normalized=normalizePeaks([0.01,0.01,0.01,0.01,1]);
  assert.ok(normalized.every(value=>value>=0 && value<=1));
  assert.ok(normalized[0] < normalized[4]);
});


test('speaker track layout keeps overlapping segments visible in stacked sub-lanes',()=>{
  const speakers=[{id:'a',label:'Speaker A'},{id:'b',label:'Speaker B'}];
  const segments=[
    {id:'one',recordingId:'r',start:1,end:4,speakerIds:['a']},
    {id:'two',recordingId:'r',start:2,end:5,speakerIds:['a','b']},
    {id:'three',recordingId:'r',start:4,end:6,speakerIds:['a']},
    {id:'other',recordingId:'elsewhere',start:0,end:2,speakerIds:['a']}
  ];
  const layout=buildSpeakerTrackLayout(segments,speakers,'r');
  assert.equal(layout.tracks.length,2);
  assert.deepEqual(layout.tracks[0].items.map(item=>item.lane),[0,1,0]);
  assert.equal(layout.tracks[1].items[0].segment.id,'two');
});

test('unassigned segments receive a separate track and empty projects still have a lane',()=>{
  const empty=buildSpeakerTrackLayout([],[],'r');
  assert.equal(empty.tracks.length,1);
  assert.equal(empty.tracks[0].label,'Unassigned');
  const layout=buildSpeakerTrackLayout([
    {id:'u',recordingId:'r',start:0,end:1,speakerIds:[]}
  ],[{id:'a',label:'A'}],'r');
  assert.equal(layout.tracks.length,2);
  assert.equal(layout.tracks[1].items[0].segment.id,'u');
});

test('attribution resolution derives assigned from links and never invents unknown',()=>{
  assert.equal(resolveSegmentAttribution({speakerIds:['a'],speakerAttribution:'unknown'}),'assigned');
  assert.equal(resolveSegmentAttribution({speakerIds:[]}),'unassigned');
  assert.equal(resolveSegmentAttribution({speakerIds:[],speakerAttribution:'unassigned'}),'unassigned');
  assert.equal(resolveSegmentAttribution({speakerIds:[],speakerAttribution:'unknown'}),'unknown');
});

test('unknown attribution gets its own lane while legacy segments stay unassigned',()=>{
  const speakers=[{id:'a',label:'A'}];
  const segments=[
    {id:'legacy',recordingId:'r',start:0,end:1,speakerIds:[]},
    {id:'rev',recordingId:'r',start:2,end:3,speakerIds:[],speakerAttribution:'unknown'},
    {id:'linked',recordingId:'r',start:4,end:5,speakerIds:['a']}
  ];
  const layout=buildSpeakerTrackLayout(segments,speakers,'r');
  assert.equal(layout.tracks.length,3);
  const unassigned=layout.tracks.find(t=>t.id===null);
  const unknown=layout.tracks.find(t=>t.id==='unknown');
  assert.equal(unassigned.color,UNASSIGNED_TRACK_COLOR);
  assert.deepEqual(unassigned.items.map(i=>i.segment.id),['legacy']);
  assert.equal(unknown.label,'Unknown');
  assert.equal(unknown.color,UNKNOWN_TRACK_COLOR);
  assert.deepEqual(unknown.items.map(i=>i.segment.id),['rev']);
});

test('overlapping unknown segments stack inside the unknown lane',()=>{
  const segments=[
    {id:'u1',recordingId:'r',start:0,end:3,speakerIds:[],speakerAttribution:'unknown'},
    {id:'u2',recordingId:'r',start:1,end:4,speakerIds:[],speakerAttribution:'unknown'}
  ];
  const layout=buildSpeakerTrackLayout(segments,[],'r');
  const unknown=layout.tracks.find(t=>t.id==='unknown');
  assert.deepEqual(unknown.items.map(i=>i.lane),[0,1]);
  assert.equal(unknown.laneCount,2);
});

test('bar ink picks dark on light fills and light on dark fills',()=>{
  assert.equal(readableTextColor('#f59e0b'),'#000000');
  assert.equal(readableTextColor('#f43f5e'),'#000000');
  assert.equal(readableTextColor('#64748b'),'#f8fafc');
  assert.equal(readableTextColor('#1d4ed8'),'#f8fafc');
});

test('every speaker and attribution lane color gets a bar ink with at least 4.5:1 contrast',()=>{
  const luminance=hex=>{
    const n=Number.parseInt(hex.slice(1),16);
    const channel=shift=>{
      const c=((n>>shift)&255)/255;
      return c<=0.03928?c/12.92:((c+0.055)/1.055)**2.4;
    };
    return 0.2126*channel(16)+0.7152*channel(8)+0.0722*channel(0);
  };
  const contrast=(a,b)=>(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
  for(const color of [...SPEAKER_COLORS,UNASSIGNED_TRACK_COLOR,UNKNOWN_TRACK_COLOR]){
    const ink=readableTextColor(color);
    assert.ok(contrast(luminance(color),luminance(ink))>=4.5,`${color} -> ${ink}`);
  }
});
