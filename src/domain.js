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
