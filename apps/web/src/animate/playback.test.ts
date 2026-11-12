import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_ANIMATION } from '@collabspace/shared';
import { stepFrame, usePlayback } from './playback';

describe('stepFrame', () => {
  it('advances, wraps when looping, and stops at the end otherwise', () => {
    expect(stepFrame(0, 3, true)).toEqual({ index: 1, done: false });
    expect(stepFrame(2, 3, true)).toEqual({ index: 0, done: false });
    expect(stepFrame(2, 3, false)).toEqual({ index: 2, done: true });
    expect(stepFrame(0, 0, true).done).toBe(true);
  });
});

describe('usePlayback', () => {
  /** A manual scheduler so no real time passes. */
  function clock() {
    const queue: Array<{ fn: () => void; ms: number; live: boolean }> = [];
    const schedule = (fn: () => void, ms: number) => {
      const item = { fn, ms, live: true };
      queue.push(item);
      return () => {
        item.live = false;
      };
    };
    const fire = () => {
      const item = queue.find((q) => q.live);
      if (!item) return null;
      item.live = false;
      act(() => item.fn());
      return item.ms;
    };
    return { schedule, fire, pending: () => queue.filter((q) => q.live).length };
  }

  const ids = ['a', 'b', 'c'];
  const spec = { ...DEFAULT_ANIMATION, fps: 10, frameMs: { b: 500 } };

  it("uses each frame's own duration and loops", () => {
    const c = clock();
    const { result } = renderHook(() => usePlayback(ids, spec, c.schedule));
    act(() => result.current.play(0));
    expect(c.fire()).toBe(100); // frame a
    expect(result.current.index).toBe(1);
    expect(c.fire()).toBe(500); // frame b
    expect(c.fire()).toBe(100); // frame c
    expect(result.current.index).toBe(0); // wrapped
    expect(result.current.playing).toBe(true);
  });

  it('stops after the last frame when not looping', () => {
    const c = clock();
    const once = { ...spec, loop: false };
    const { result } = renderHook(() => usePlayback(ids, once, c.schedule));
    act(() => result.current.play(0));
    c.fire();
    c.fire();
    c.fire();
    expect(result.current.playing).toBe(false);
    expect(result.current.index).toBe(2);
    expect(c.pending()).toBe(0);
  });

  it('pause and unmount clear the timer', () => {
    const c = clock();
    const { result, unmount } = renderHook(() => usePlayback(ids, spec, c.schedule));
    act(() => result.current.play(0));
    expect(c.pending()).toBe(1);
    act(() => result.current.pause());
    expect(c.pending()).toBe(0);
    act(() => result.current.play());
    expect(c.pending()).toBe(1);
    unmount();
    expect(c.pending()).toBe(0);
  });

  it('keeps the index inside the deck when frames are deleted', () => {
    const { result, rerender } = renderHook(({ list }) => usePlayback(list, spec, vi.fn()), {
      initialProps: { list: ids },
    });
    act(() => result.current.seek(2));
    rerender({ list: ['a'] });
    expect(result.current.index).toBe(0);
  });
});
