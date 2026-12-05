export const TEXT_STATUSES = Object.freeze(['draft', 'uncertain', 'reviewed', 'unintelligible']);

// Initial non-speech audio-event taxonomy from FR-036. User-defined
// categories (FR-037) remain deferred; the schema CHECK and this list
// must stay in sync (see migration v3 in src/db.js).
export const AUDIO_EVENT_CATEGORIES = Object.freeze([
  'environmental-noise', 'mechanical-noise', 'traffic', 'wind', 'static-interference',
  'music', 'laughter', 'cough', 'applause', 'impact-knock', 'alarm-ring', 'other'
]);

// Review state of an event annotation, independent of its category and
// of any confidence value (FR-038).
export const AUDIO_EVENT_REVIEW_STATUSES = Object.freeze(['unreviewed', 'confirmed', 'rejected']);

export const AUDIO_EVENT_DESCRIPTION_MAX = 2000;

export function isValidTimeRange(start, end) {
  return Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end > start;
}

export function isValidAudioEventCategory(value) {
  return AUDIO_EVENT_CATEGORIES.includes(value);
}

export function isValidAudioEventReviewStatus(value) {
  return AUDIO_EVENT_REVIEW_STATUSES.includes(value);
}

// Confidence is optional: null means "not set"; any provided value must be
// a finite number in the inclusive range [0, 1].
export function isValidAudioEventConfidence(value) {
  return value === null
    || (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1);
}

// Unlike transcripts (truncated), event descriptions are strictly validated:
// they must be strings no longer than AUDIO_EVENT_DESCRIPTION_MAX characters.
export function normalizeAudioEventDescription(value) {
  if (typeof value !== 'string' || value.length > AUDIO_EVENT_DESCRIPTION_MAX) {
    throw new TypeError('Invalid event description');
  }
  return value;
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
