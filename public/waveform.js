export const MIN_WAVEFORM_ZOOM = 1;
export const MAX_WAVEFORM_ZOOM = 64;

export function getVisibleWindow(duration, zoom = 1, viewStart = 0) {
  if (!Number.isFinite(duration) || duration <= 0) return { start: 0, end: 0, span: 0 };
  const safeZoom = Math.min(MAX_WAVEFORM_ZOOM, Math.max(MIN_WAVEFORM_ZOOM, Number(zoom) || 1));
  const span = duration / safeZoom;
  const start = Math.min(Math.max(0, Number(viewStart) || 0), Math.max(0, duration - span));
  return { start, end: start + span, span };
}

export function zoomAroundCenter(duration, currentZoom, currentStart, nextZoom) {
  if (!Number.isFinite(duration) || duration <= 0) return { zoom: 1, viewStart: 0 };
  const current = getVisibleWindow(duration, currentZoom, currentStart);
  const center = current.start + current.span / 2;
  const zoom = Math.min(MAX_WAVEFORM_ZOOM, Math.max(MIN_WAVEFORM_ZOOM, Number(nextZoom) || 1));
  const span = duration / zoom;
  return {
    zoom,
    viewStart: Math.min(Math.max(0, center - span / 2), Math.max(0, duration - span))
  };
}

export function timeAtPosition(clientX, left, width, window) {
  if (!Number.isFinite(width) || width <= 0 || !window || window.span <= 0) return 0;
  const fraction = Math.min(1, Math.max(0, (clientX - left) / width));
  return window.start + fraction * window.span;
}


/**
 * Scale quiet recordings for useful visual inspection without allowing
 * isolated transients to determine the display gain.
 */
export function normalizePeaks(peaks, target = 0.88) {
  if (!Array.isArray(peaks) || peaks.length === 0) return [];
  const finite = peaks.map(value => Number.isFinite(value) ? Math.max(0, value) : 0);
  const sorted = [...finite].sort((a, b) => a - b);
  const reference = sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * 0.95))];
  if (reference <= 1e-6) return finite.map(() => 0);
  const gain = target / reference;
  return finite.map(value => Math.min(1, value * gain));
}
