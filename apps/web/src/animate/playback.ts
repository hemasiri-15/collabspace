import { useCallback, useEffect, useRef, useState } from 'react';
import { frameDurationMs, type AnimationSpec } from '@collabspace/shared';

/** The frame after `index`, wrapping when looping; `done` once a play-once run has ended. */
export function stepFrame(
  index: number,
  count: number,
  loop: boolean,
): { index: number; done: boolean } {
  if (count <= 0) return { index: 0, done: true };
  if (index + 1 < count) return { index: index + 1, done: false };
  return loop ? { index: 0, done: false } : { index: count - 1, done: true };
}

export interface Playback {
  playing: boolean;
  /** Index of the frame being shown by the preview. */
  index: number;
  play(from?: number): void;
  pause(): void;
  seek(index: number): void;
}

/**
 * Plays frames with their own durations. The timer is a chain of one timeout at a time (never an
 * interval), so a slow frame cannot queue up work, and it is cleared on pause and on unmount.
 */
export function usePlayback(
  slideIds: readonly string[],
  spec: AnimationSpec,
  schedule: (fn: () => void, ms: number) => () => void = defaultSchedule,
): Playback {
  const [playing, setPlaying] = useState(false);
  const [index, setIndex] = useState(0);
  const live = useRef({ slideIds, spec });
  live.current = { slideIds, spec };

  useEffect(() => {
    if (!playing) return;
    let cancel = () => {};
    let at = Math.min(index, Math.max(0, live.current.slideIds.length - 1));
    const tick = () => {
      const { slideIds: ids, spec: s } = live.current;
      const id = ids[at];
      if (id === undefined) return setPlaying(false);
      cancel = schedule(
        () => {
          const next = stepFrame(at, live.current.slideIds.length, live.current.spec.loop);
          at = next.index;
          setIndex(at);
          if (next.done) setPlaying(false);
          else tick();
        },
        frameDurationMs(s, id),
      );
    };
    tick();
    return () => cancel();
    // `index` is read once on start; later changes come from this effect itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, schedule]);

  const play = useCallback((from?: number) => {
    if (from !== undefined) setIndex(Math.max(0, from));
    setPlaying(true);
  }, []);
  const pause = useCallback(() => setPlaying(false), []);
  const seek = useCallback((i: number) => setIndex(Math.max(0, i)), []);
  return { playing, index: Math.min(index, Math.max(0, slideIds.length - 1)), play, pause, seek };
}

function defaultSchedule(fn: () => void, ms: number): () => void {
  const t = setTimeout(fn, ms);
  return () => clearTimeout(t);
}
