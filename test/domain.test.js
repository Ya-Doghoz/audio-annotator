import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidTimeRange, normalizeSpeakerIds, normalizeTranscript, isValidTextStatus } from '../src/domain.js';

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
