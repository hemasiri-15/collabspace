import { describe, expect, it } from 'vitest';
import {
  TIMELINE_LIMITS,
  addClip,
  clipAt,
  clipsOn,
  emptyTimeline,
  formatTime,
  moveClip,
  removeClip,
  removeMedia,
  setClipDuration,
  splitClip,
  totalMs,
  type Media,
} from './timeline';

const img = (id = 'm1'): Media => ({
  id,
  name: `${id}.png`,
  kind: 'image',
  url: 'blob:x',
  durationMs: null,
});
const vid = (id = 'v1', ms = 5000): Media => ({
  id,
  name: `${id}.mp4`,
  kind: 'video',
  url: 'blob:y',
  durationMs: ms,
});
const aud = (id = 'a1', ms = 8000): Media => ({
  id,
  name: `${id}.mp3`,
  kind: 'audio',
  url: 'blob:z',
  durationMs: ms,
});

describe('video timeline', () => {
  it('appends clips end to end; images get a default length, files their own', () => {
    let t = addClip(emptyTimeline(), img(), 'c1');
    t = addClip(t, vid(), 'c2');
    const v = clipsOn(t, 'video');
    expect(v.map((c) => [c.startMs, c.durationMs])).toEqual([
      [0, 3000],
      [3000, 5000],
    ]);
    expect(totalMs(t)).toBe(8000);
  });

  it('audio goes on its own track and counts toward the total', () => {
    const t = addClip(addClip(emptyTimeline(), img(), 'c1'), aud(), 'c2');
    expect(clipsOn(t, 'audio')).toHaveLength(1);
    expect(totalMs(t)).toBe(8000);
  });

  it('moving a clip onto another places it after, never overlapping', () => {
    let t = addClip(addClip(emptyTimeline(), img('a'), 'c1'), img('b'), 'c2'); // 0-3000, 3000-6000
    t = moveClip(t, 'c2', 1000);
    const [first, second] = clipsOn(t, 'video');
    expect(first!.startMs + first!.durationMs).toBeLessThanOrEqual(second!.startMs);
    expect(
      moveClip(t, 'c1', -500).clips.find((c) => c.id === 'c1')!.startMs,
    ).toBeGreaterThanOrEqual(0);
    expect(moveClip(t, 'nope', 5)).toBe(t);
  });

  it('a duration change is bounded by the file, the minimum, and the next clip', () => {
    let t = addClip(addClip(emptyTimeline(), vid('a', 4000), 'c1'), img('b'), 'c2'); // 0-4000, 4000-7000
    expect(clipsOn(setClipDuration(t, 'c1', 99999, 4000), 'video')[0]!.durationMs).toBe(4000);
    t = moveClip(t, 'c2', 6000);
    expect(clipsOn(setClipDuration(t, 'c1', 99999, 99999), 'video')[0]!.durationMs).toBe(6000);
    expect(clipsOn(setClipDuration(t, 'c1', 1, 4000), 'video')[0]!.durationMs).toBe(
      TIMELINE_LIMITS.minClipMs,
    );
  });

  it('splits only strictly inside a clip, keeping the total length', () => {
    const t = addClip(emptyTimeline(), vid('a', 4000), 'c1');
    const s = splitClip(t, 'c1', 1500, 'c2');
    expect(clipsOn(s, 'video').map((c) => [c.startMs, c.durationMs])).toEqual([
      [0, 1500],
      [1500, 2500],
    ]);
    expect(totalMs(s)).toBe(4000);
    expect(splitClip(t, 'c1', 0, 'x')).toBe(t);
    expect(splitClip(t, 'c1', 4000, 'x')).toBe(t);
    expect(splitClip(t, 'c1', 4050, 'x')).toBe(t);
  });

  it('removes clips and everything using removed media', () => {
    let t = addClip(addClip(emptyTimeline(), img('a'), 'c1'), img('b'), 'c2');
    expect(removeClip(t, 'c1').clips).toHaveLength(1);
    t = removeMedia(t, 'b');
    expect(t.clips.map((c) => c.id)).toEqual(['c1']);
  });

  it('finds the clip under the playhead and stops at the clip limit', () => {
    let t = addClip(emptyTimeline(), img(), 'c1');
    expect(clipAt(t, 'video', 2999)?.id).toBe('c1');
    expect(clipAt(t, 'video', 3000)).toBeNull();
    for (let i = 0; i < TIMELINE_LIMITS.maxClips + 5; i++) t = addClip(t, img(), `x${i}`);
    expect(t.clips).toHaveLength(TIMELINE_LIMITS.maxClips);
  });

  it('formats time', () => {
    expect(formatTime(0)).toBe('0:00.0');
    expect(formatTime(65_400)).toBe('1:05.4');
  });
});
