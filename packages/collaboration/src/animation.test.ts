import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  DEFAULT_ANIMATION,
  frameDurationMs,
  totalDurationMs,
  parseAnimationSpec,
} from '@collabspace/shared';
import { BoardDoc } from './boardDoc';

function deck(): { doc: BoardDoc; ids: string[] } {
  const doc = new BoardDoc();
  doc.setPage({ width: 640, height: 360, background: '#ffffff' });
  const a = doc.addSlide();
  const b = doc.addSlide();
  const c = doc.addSlide();
  return { doc, ids: [a, b, c] };
}

describe('animation timing', () => {
  it('defaults when nothing is stored', () => {
    const { doc } = deck();
    expect(doc.getAnimation()).toEqual(DEFAULT_ANIMATION);
  });

  it('stores and returns timing, and per-frame durations override the frame rate', () => {
    const { doc, ids } = deck();
    doc.setAnimation({ fps: 8, loop: false, frameMs: { [ids[1]!]: 500 } });
    const a = doc.getAnimation();
    expect(a.fps).toBe(8);
    expect(a.loop).toBe(false);
    expect(frameDurationMs(a, ids[0]!)).toBe(125);
    expect(frameDurationMs(a, ids[1]!)).toBe(500);
    expect(totalDurationMs(a, ids)).toBe(125 + 500 + 125);
  });

  it('is one undo step and survives a round trip through Yjs state', () => {
    const { doc, ids } = deck();
    doc.setAnimation({ fps: 6, loop: true, frameMs: { [ids[0]!]: 300 } });
    const copy = new BoardDoc(new Y.Doc());
    copy.applyUpdate(doc.encodeState());
    expect(copy.getAnimation().fps).toBe(6);
    expect(doc.undo()).toBe(true);
    expect(doc.getAnimation()).toEqual(DEFAULT_ANIMATION);
  });

  it('rejects invalid values and drops timings for deleted slides', () => {
    const { doc, ids } = deck();
    expect(() => doc.setAnimation({ fps: 0, loop: true, frameMs: {} })).toThrow();
    expect(() => doc.setAnimation({ fps: 12, loop: true, frameMs: { [ids[0]!]: 5 } })).toThrow();
    doc.setAnimation({ fps: 12, loop: true, frameMs: { [ids[0]!]: 200, ghost: 300 } });
    expect(Object.keys(doc.getAnimation().frameMs)).toEqual([ids[0]]);
  });

  it('falls back to the default for a corrupt stored value instead of failing', () => {
    const { doc } = deck();
    doc.doc.getMap('meta').set('animation', { fps: 'fast', evil: true });
    expect(doc.getAnimation()).toEqual(DEFAULT_ANIMATION);
    expect(parseAnimationSpec({ fps: 12, loop: true, frameMs: {}, extra: 1 })).toBeNull();
  });

  it('keeps unrelated meta (the page) intact', () => {
    const { doc } = deck();
    doc.setAnimation({ fps: 10, loop: true, frameMs: {} });
    expect(doc.getPage()?.width).toBe(640);
  });
});
