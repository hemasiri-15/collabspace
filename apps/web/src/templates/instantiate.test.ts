import { describe, expect, it } from 'vitest';

describe('blankAnimationRequest', () => {
  it('is a presentation with empty frames and timing, readable by the editor', async () => {
    const { blankAnimationRequest, ANIMATION_PAGE } = await import('./instantiate');
    const { BoardDoc } = await import('@collabspace/collaboration');
    const req = blankAnimationRequest({ title: 'Walk', frames: 4 });
    expect(req.kind).toBe('presentation');
    expect(req.title).toBe('Walk');
    const doc = new BoardDoc();
    const bytes = Uint8Array.from(atob(req.document!.state), (c) => c.charCodeAt(0));
    doc.applyUpdate(bytes);
    expect(doc.getSlideIds()).toHaveLength(4);
    expect(doc.getPage()).toEqual(ANIMATION_PAGE);
    expect(doc.getAnimation().fps).toBe(12);
    expect(doc.getObjects()).toHaveLength(0);
  });

  it('clamps the frame count', async () => {
    const { blankAnimationRequest } = await import('./instantiate');
    const { BoardDoc } = await import('@collabspace/collaboration');
    const doc = new BoardDoc();
    doc.applyUpdate(
      Uint8Array.from(atob(blankAnimationRequest({ frames: 500 }).document!.state), (c) =>
        c.charCodeAt(0),
      ),
    );
    expect(doc.getSlideIds()).toHaveLength(12);
  });
});
