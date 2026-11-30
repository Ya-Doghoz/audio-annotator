import test from 'node:test';
import assert from 'node:assert/strict';
import { getVisibleWindow, zoomAroundCenter, timeAtPosition, normalizePeaks, MAX_WAVEFORM_ZOOM } from '../public/waveform.js';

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
