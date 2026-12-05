import test from 'node:test';
import assert from 'node:assert/strict';
import { getVisibleWindow, zoomAroundCenter, timeAtPosition, normalizePeaks, buildSpeakerTrackLayout, UNKNOWN_TRACK_COLOR, MAX_WAVEFORM_ZOOM } from '../public/waveform.js';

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

test('reviewed-unknown attribution gets its own lane separate from unassigned',()=>{
  const layout=buildSpeakerTrackLayout([
    {id:'u',recordingId:'r',start:0,end:1,speakerIds:[],speakerAttribution:'unassigned'},
    {id:'k',recordingId:'r',start:2,end:3,speakerIds:[],speakerAttribution:'unknown'},
    {id:'a',recordingId:'r',start:4,end:5,speakerIds:['sp-1']}
  ],[{id:'sp-1',label:'A'}],'r');
  assert.deepEqual(layout.tracks.map(track=>track.label),['A','Unassigned','Unknown']);
  assert.deepEqual(layout.tracks[1].items.map(item=>item.segment.id),['u']);
  assert.deepEqual(layout.tracks[2].items.map(item=>item.segment.id),['k']);
  assert.equal(layout.tracks[2].color,UNKNOWN_TRACK_COLOR);
});

test('segments without an attribution field stay in the unassigned lane for backward compatibility',()=>{
  const layout=buildSpeakerTrackLayout([
    {id:'legacy',recordingId:'r',start:0,end:1,speakerIds:[]}
  ],[],'r');
  assert.equal(layout.tracks.length,1);
  assert.equal(layout.tracks[0].label,'Unassigned');
  assert.deepEqual(layout.tracks[0].items.map(item=>item.segment.id),['legacy']);
});
