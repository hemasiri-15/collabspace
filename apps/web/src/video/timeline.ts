/**
 * A clip arrangement for the Video workspace. It is a planning surface: it arranges and previews
 * clips from local files, and does not render or export video.
 */
export type TrackId = 'video' | 'audio';

export interface Media {
  id: string;
  name: string;
  kind: 'image' | 'video' | 'audio';
  url: string;
  /** Natural length of a video or audio file; images have none. */
  durationMs: number | null;
}

export interface Clip {
  id: string;
  mediaId: string;
  track: TrackId;
  startMs: number;
  durationMs: number;
}

export interface Timeline {
  clips: Clip[];
}

export const TIMELINE_LIMITS = {
  maxClips: 100,
  maxMedia: 50,
  minClipMs: 100,
  maxClipMs: 3_600_000,
  maxStartMs: 3_600_000,
  imageDefaultMs: 3000,
} as const;

export const emptyTimeline = (): Timeline => ({ clips: [] });

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const int = (n: number) => Math.round(Number.isFinite(n) ? n : 0);

export const clipsOn = (t: Timeline, track: TrackId): Clip[] =>
  t.clips.filter((c) => c.track === track).sort((a, b) => a.startMs - b.startMs);

export const trackEnd = (t: Timeline, track: TrackId): number =>
  clipsOn(t, track).reduce((m, c) => Math.max(m, c.startMs + c.durationMs), 0);

export const totalMs = (t: Timeline): number =>
  Math.max(trackEnd(t, 'video'), trackEnd(t, 'audio'));

/** Which track a file belongs on. */
export const trackFor = (m: Media): TrackId => (m.kind === 'audio' ? 'audio' : 'video');

/** The first start >= `want` where [start, start+duration) does not overlap another clip on the track. */
function freeStart(
  t: Timeline,
  track: TrackId,
  want: number,
  duration: number,
  ignore?: string,
): number {
  let start = Math.max(0, want);
  for (const c of clipsOn(t, track)) {
    if (c.id === ignore) continue;
    if (start < c.startMs + c.durationMs && start + duration > c.startMs)
      start = c.startMs + c.durationMs;
  }
  return start;
}

/** Add a clip at the end of its track. Returns the same timeline when a limit is hit. */
export function addClip(t: Timeline, media: Media, id: string): Timeline {
  if (t.clips.length >= TIMELINE_LIMITS.maxClips) return t;
  const track = trackFor(media);
  const duration = clamp(
    int(media.durationMs ?? TIMELINE_LIMITS.imageDefaultMs),
    TIMELINE_LIMITS.minClipMs,
    TIMELINE_LIMITS.maxClipMs,
  );
  const clip: Clip = {
    id,
    mediaId: media.id,
    track,
    startMs: trackEnd(t, track),
    durationMs: duration,
  };
  return { clips: [...t.clips, clip] };
}

/** Move a clip. It never overlaps another clip on its track: it lands after the one in the way. */
export function moveClip(t: Timeline, id: string, startMs: number): Timeline {
  const c = t.clips.find((x) => x.id === id);
  if (!c) return t;
  const start = freeStart(
    t,
    c.track,
    clamp(int(startMs), 0, TIMELINE_LIMITS.maxStartMs),
    c.durationMs,
    id,
  );
  return { clips: t.clips.map((x) => (x.id === id ? { ...x, startMs: start } : x)) };
}

/** Change a clip's length, never longer than the file allows and never into the next clip. */
export function setClipDuration(
  t: Timeline,
  id: string,
  durationMs: number,
  mediaMs: number | null,
): Timeline {
  const c = t.clips.find((x) => x.id === id);
  if (!c) return t;
  let d = clamp(int(durationMs), TIMELINE_LIMITS.minClipMs, TIMELINE_LIMITS.maxClipMs);
  if (mediaMs != null) d = Math.min(d, Math.max(TIMELINE_LIMITS.minClipMs, int(mediaMs)));
  const next = clipsOn(t, c.track).find((x) => x.id !== id && x.startMs >= c.startMs);
  if (next) d = Math.min(d, Math.max(TIMELINE_LIMITS.minClipMs, next.startMs - c.startMs));
  return { clips: t.clips.map((x) => (x.id === id ? { ...x, durationMs: d } : x)) };
}

/** Split a clip at a point strictly inside it. */
export function splitClip(t: Timeline, id: string, atMs: number, newId: string): Timeline {
  if (t.clips.length >= TIMELINE_LIMITS.maxClips) return t;
  const c = t.clips.find((x) => x.id === id);
  if (!c) return t;
  const at = int(atMs);
  const left = at - c.startMs;
  const right = c.startMs + c.durationMs - at;
  if (left < TIMELINE_LIMITS.minClipMs || right < TIMELINE_LIMITS.minClipMs) return t;
  return {
    clips: t.clips.flatMap((x) =>
      x.id === id
        ? [
            { ...x, durationMs: left },
            { ...x, id: newId, startMs: at, durationMs: right },
          ]
        : [x],
    ),
  };
}

export function removeClip(t: Timeline, id: string): Timeline {
  return { clips: t.clips.filter((c) => c.id !== id) };
}

/** Remove the clips that use a piece of media (when it is removed from the library). */
export function removeMedia(t: Timeline, mediaId: string): Timeline {
  return { clips: t.clips.filter((c) => c.mediaId !== mediaId) };
}

export function clipAt(t: Timeline, track: TrackId, ms: number): Clip | null {
  return clipsOn(t, track).find((c) => ms >= c.startMs && ms < c.startMs + c.durationMs) ?? null;
}

export const formatTime = (ms: number): string => {
  const s = Math.max(0, Math.round(ms)) / 1000;
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`;
};
