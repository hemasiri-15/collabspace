import type { BoardDoc } from '@collabspace/collaboration';
import { contentBounds } from './geometry';
import type { Rect } from './viewport';

/** What "fit to screen" frames: the page of a design or slide, or a whiteboard's content. */
export function fitTarget(doc: BoardDoc): Rect | null {
  const page = doc.getPage();
  return page
    ? { x: 0, y: 0, width: page.width, height: page.height }
    : contentBounds(doc.getObjects());
}
