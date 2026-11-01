import type { BoardObject } from '@collabspace/shared';

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const STEP = 48;

/**
 * Where to put a new card so it does not hide an existing one: start at the wanted spot and step
 * diagonally until the top-left corner is clear of every existing card's corner by `STEP`.
 */
export function freeCardSpot(
  existing: readonly BoardObject[],
  want: Box,
): { x: number; y: number } {
  const cards = existing.filter((o) => o.type === 'projectRef');
  let { x, y } = want;
  for (let i = 0; i < 200; i++) {
    const taken = cards.some((c) => Math.abs(c.x - x) < STEP && Math.abs(c.y - y) < STEP);
    if (!taken) break;
    x += STEP;
    y += STEP;
  }
  return { x, y };
}
