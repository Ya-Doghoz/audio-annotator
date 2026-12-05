import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidTimeRange, normalizeSpeakerIds, normalizeTranscript, isValidTextStatus, isValidSpeakerAttribution, effectiveSpeakerAttribution } from '../src/domain.js';

test('time ranges require finite, non-negative, increasing boundaries',()=>{
  assert.equal(isValidTimeRange(0,0.001),true);
  assert.equal(isValidTimeRange(2,2),false);
  assert.equal(isValidTimeRange(-1,2),false);
  assert.equal(isValidTimeRange(NaN,2),false);
});
test('speaker links are deduplicated and validated',()=>{
  assert.deepEqual(normalizeSpeakerIds(['a','a','b']),['a','b']);
  assert.throws(()=>normalizeSpeakerIds('speaker'));
  assert.throws(()=>normalizeSpeakerIds(Array.from({length:51},(_,i)=>String(i))));
});
test('transcript and review status validation are explicit',()=>{
  assert.equal(normalizeTranscript('hello'),'hello');
  assert.equal(normalizeTranscript('x'.repeat(20001)).length,20000);
  assert.equal(isValidTextStatus('reviewed'),true);
  assert.equal(isValidTextStatus('unknown'),false);
});
test('speaker attribution declarations cover exactly the two stored review states',()=>{
  assert.equal(isValidSpeakerAttribution('unassigned'),true);
  assert.equal(isValidSpeakerAttribution('unknown'),true);
  assert.equal(isValidSpeakerAttribution('assigned'),false);
  assert.equal(isValidSpeakerAttribution(null),false);
});
test('effective attribution derives assigned from speaker links and keeps the stored review state otherwise',()=>{
  assert.equal(effectiveSpeakerAttribution(['sp-1']),'assigned');
  assert.equal(effectiveSpeakerAttribution(['sp-1'],'unknown'),'assigned');
  assert.equal(effectiveSpeakerAttribution([],'unknown'),'unknown');
  assert.equal(effectiveSpeakerAttribution([]),'unassigned');
  assert.throws(()=>effectiveSpeakerAttribution('not-a-list'));
  assert.throws(()=>effectiveSpeakerAttribution([],'assigned'));
});
