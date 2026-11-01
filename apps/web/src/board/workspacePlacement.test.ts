import { describe, expect, it } from 'vitest';
import type { BoardObject } from '@collabspace/shared';
import { freeCardSpot } from './workspacePlacement';

const card = (x: number, y: number, id = String(x)): BoardObject => ({
  id,
  z: 1,
  type: 'projectRef',
  x,
  y,
  width: 300,
  height: 200,
  boardId: 'abcdefgh12345678',
  title: 'P',
});
const want = { x: 100, y: 100, width: 300, height: 200 };

describe('freeCardSpot', () => {
  it('uses the wanted spot when nothing is there', () => {
    expect(freeCardSpot([], want)).toEqual({ x: 100, y: 100 });
  });
  it('steps diagonally past stacked cards so none is hidden', () => {
    const spot = freeCardSpot([card(100, 100), card(148, 148)], want);
    expect(spot).toEqual({ x: 196, y: 196 });
  });
  it('ignores objects that are not project cards', () => {
    const note = { ...card(100, 100), type: 'rectangle' } as unknown as BoardObject;
    expect(freeCardSpot([note], want)).toEqual({ x: 100, y: 100 });
  });
});
