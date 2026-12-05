export const TEXT_STATUSES = Object.freeze(['draft', 'uncertain', 'reviewed', 'unintelligible']);

export function isValidTimeRange(start, end) {
  return Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end > start;
}

export function normalizeSpeakerIds(value, maximum = 50) {
  if (!Array.isArray(value) || value.length > maximum || value.some(id => typeof id !== 'string' || id.length > 80)) {
    throw new TypeError('Invalid speaker list');
  }
  return [...new Set(value)];
}

export function normalizeTranscript(value, maximum = 20000) {
  if (typeof value !== 'string') throw new TypeError('Transcript must be text');
  return value.slice(0, maximum);
}

export function isValidTextStatus(value) {
  return TEXT_STATUSES.includes(value);
}

export const SPEAKER_ATTRIBUTIONS = Object.freeze(['unassigned', 'unknown']);

export function isValidSpeakerAttribution(value) {
  return SPEAKER_ATTRIBUTIONS.includes(value);
}

/**
 * Effective speaker attribution is derived, not stored: a segment with at
 * least one linked speaker is 'assigned' regardless of any stored
 * declaration; a segment with no links keeps its stored review state,
 * 'unassigned' (attribution pending) or 'unknown' (annotator reviewed the
 * attribution and could not identify the speaker).
 */
export function effectiveSpeakerAttribution(speakerIds, storedAttribution = 'unassigned') {
  if (!Array.isArray(speakerIds)) throw new TypeError('Invalid speaker list');
  if (!isValidSpeakerAttribution(storedAttribution)) throw new TypeError('Invalid speaker attribution');
  return speakerIds.length ? 'assigned' : storedAttribution;
}
