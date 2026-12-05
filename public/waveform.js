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


export const SPEAKER_COLORS = Object.freeze([
  '#3b82f6', '#f59e0b', '#10b981', '#a78bfa',
  '#ef4444', '#06b6d4', '#ec4899', '#84cc16',
  '#f97316', '#14b8a6', '#8b5cf6', '#64748b'
]);

// Attribution lane colors, mirroring the reviewed speakerAttribution contract
// (PR #10 / issue #7): 'unassigned' = attribution pending, 'unknown' = reviewed
// and explicitly undeterminable. 'assigned' is always derived from links.
export const UNASSIGNED_TRACK_COLOR = '#64748b';
export const UNKNOWN_TRACK_COLOR = '#f43f5e';

/**
 * Effective attribution for display. Consumes the PR #10 read-model contract:
 * any speaker link makes the segment 'assigned'; otherwise the stored
 * speakerAttribution decides, defaulting to 'unassigned' for legacy records
 * that predate the field. Never invents an 'unknown' declaration.
 */
export function resolveSegmentAttribution(segment) {
  if (Array.isArray(segment.speakerIds) && segment.speakerIds.length > 0) return 'assigned';
  return segment.speakerAttribution === 'unknown' ? 'unknown' : 'unassigned';
}

/**
 * Choose a readable ink for text drawn on a colored timeline bar.
 * Pure WCAG relative-luminance math (no DOM): dark ink on light fills,
 * light ink on dark fills, whichever gives the higher contrast ratio.
 */
export function readableTextColor(hex) {
  const value = String(hex).replace('#', '');
  const full = value.length === 3 ? value.split('').map(c => c + c).join('') : value;
  const num = Number.parseInt(full, 16);
  if (full.length !== 6 || !Number.isFinite(num)) return '#f8fafc';
  const channel = shift => {
    const c = ((num >> shift) & 255) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
  const darkContrast = (luminance + 0.05) / 0.05;          // ink #000000, L = 0
  const lightContrast = 1.0036 / (luminance + 0.05);       // ink #f8fafc, L ~ 0.9536
  return darkContrast >= lightContrast ? '#000000' : '#f8fafc';
}

/**
 * Build one independent timeline lane per speaker. Intervals assigned to
 * multiple speakers are represented in each corresponding lane. Overlapping
 * intervals within one lane are stacked into sub-lanes instead of hiding one
 * another. Unassigned speech (attribution pending) gets its own neutral lane,
 * and segments explicitly reviewed as unknown get a distinct lane, matching
 * the PR #10 layout contract. Legacy segments without the field stay
 * unassigned.
 */
export function buildSpeakerTrackLayout(segments, speakers, recordingId) {
  const relevant = segments.filter(segment => segment.recordingId === recordingId);
  const definitions = speakers.map((speaker, index) => ({
    id: speaker.id,
    label: speaker.label,
    color: SPEAKER_COLORS[index % SPEAKER_COLORS.length],
    items: relevant.filter(segment => segment.speakerIds.includes(speaker.id))
  }));
  const unassigned = relevant.filter(segment => !segment.speakerIds.length && segment.speakerAttribution !== 'unknown');
  const unknown = relevant.filter(segment => !segment.speakerIds.length && segment.speakerAttribution === 'unknown');
  if (unassigned.length || definitions.length === 0) {
    definitions.push({ id: null, label: 'Unassigned', color: UNASSIGNED_TRACK_COLOR, items: unassigned });
  }
  if (unknown.length) {
    definitions.push({ id: 'unknown', label: 'Unknown', color: UNKNOWN_TRACK_COLOR, items: unknown });
  }

  const tracks = definitions.map(track => {
    const laneEnds = [];
    const items = [...track.items]
      .sort((a, b) => a.start - b.start || a.end - b.end)
      .map(segment => {
        let lane = laneEnds.findIndex(end => end <= segment.start);
        if (lane < 0) lane = laneEnds.length;
        laneEnds[lane] = segment.end;
        return { segment, lane };
      });
    const laneCount = Math.max(1, laneEnds.length);
    return {
      id: track.id,
      label: track.label,
      color: track.color,
      items,
      laneCount,
      height: Math.max(46, laneCount * 20 + 10)
    };
  });

  return {
    tracks,
    totalSegments: relevant.length,
    totalHeight: tracks.reduce((height, track) => height + track.height + 6, 0)
  };
}
