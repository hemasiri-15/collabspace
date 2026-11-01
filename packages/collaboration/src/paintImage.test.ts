import { describe, expect, it } from 'vitest';
import { artSrc, linearGradient } from '@collabspace/shared';
import { BoardDoc } from './boardDoc';

function sync(a: BoardDoc, b: BoardDoc): void {
  const toB = a.encodeUpdateSince(b.encodeStateVector());
  const toA = b.encodeUpdateSince(a.encodeStateVector());
  b.applyUpdate(toB);
  a.applyUpdate(toA);
}

describe('gradient fills and images in the shared document', () => {
  const gradient = linearGradient(135, '#6366f1', '#d946ef');

  it('stores, syncs and clears a gradient per field', () => {
    const a = new BoardDoc();
    const b = new BoardDoc();
    const r = a.add({
      type: 'rectangle',
      x: 0,
      y: 0,
      width: 100,
      height: 60,
      fill: '#fff',
      fillGradient: gradient,
      stroke: 'auto',
      strokeWidth: 0,
    });
    sync(a, b);
    expect(b.getObject(r.id)).toMatchObject({ fillGradient: gradient });

    // One user recolours while another moves the shape: both changes survive.
    a.update(r.id, { fill: '#000' });
    b.update(r.id, { x: 40 });
    sync(a, b);
    expect(a.getObject(r.id)).toMatchObject({ fill: '#000', x: 40, fillGradient: gradient });

    a.update(r.id, { fillGradient: undefined });
    sync(a, b);
    expect(b.getObject(r.id)).not.toHaveProperty('fillGradient');
  });

  it('stores and syncs an image, and drops an invalid one', () => {
    const a = new BoardDoc();
    const b = new BoardDoc();
    const img = a.add({
      type: 'image',
      x: 5,
      y: 6,
      width: 200,
      height: 120,
      src: artSrc('peaks', { s: 4 }),
      alt: 'Peaks',
      radius: 12,
    });
    sync(a, b);
    expect(b.getObject(img.id)).toMatchObject({ type: 'image', alt: 'Peaks', radius: 12 });

    expect(() =>
      a.add({
        type: 'image',
        x: 0,
        y: 0,
        width: 10,
        height: 10,
        src: 'https://example.com/tracker.png',
      }),
    ).toThrow();
  });

  it('undo reverses adding an image', () => {
    const doc = new BoardDoc();
    doc.add({ type: 'image', x: 0, y: 0, width: 10, height: 10, src: artSrc('geo') });
    expect(doc.getObjects()).toHaveLength(1);
    doc.undo();
    expect(doc.getObjects()).toHaveLength(0);
  });
});
