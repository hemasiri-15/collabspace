import { useMemo } from 'react';
import type { BoardDoc } from '@collabspace/collaboration';
import type { Template } from '@collabspace/shared';
import { buildPreviewDoc } from '../templates/instantiate';
import { BoardThumbnail } from './BoardThumbnail';

/** The template's real objects drawn by the editor's renderer: what you see is what you get. */
export function TemplateThumbnail({
  template,
  large = false,
}: {
  template: Template;
  large?: boolean;
}) {
  const board = useMemo(
    () => ({
      build: (doc: BoardDoc) => {
        const source = buildPreviewDoc(template);
        for (const o of source.getObjects()) {
          const { id: _id, z: _z, ...rest } = o;
          doc.add(rest);
        }
        source.destroy();
      },
    }),
    [template],
  );
  return <BoardThumbnail board={board} scale={large ? 2 : 1} />;
}
