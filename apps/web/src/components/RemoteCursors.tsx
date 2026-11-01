import { useMemo } from 'react';
import type { BoardDoc, CollabClient } from '@collabspace/collaboration';
import { geometryBounds } from '../canvas/geometry';
import { worldToScreen } from '../canvas/viewport';
import { useViewport, type ViewportStore } from '../canvas/viewportStore';
import { usePresence, useCollabSnapshot } from '../collab/useCollab';
import { useDocVersion } from '../hooks/useHistory';

/**
 * Other people's pointers and selections, as DOM layered over the canvas. Cursor traffic only
 * re-renders this small component, never the canvas or the editor.
 */
export function RemoteCursors({
  collab,
  store,
  doc,
}: {
  collab: CollabClient;
  store: ViewportStore;
  doc: BoardDoc;
}) {
  const { participants, you } = useCollabSnapshot(collab);
  const presence = usePresence(collab);
  const viewport = useViewport(store);
  const version = useDocVersion(doc);
  const byId = useMemo(() => new Map(participants.map((p) => [p.id, p])), [participants]);

  const selections = useMemo(() => {
    const boxes: Array<{ key: string; color: string; x: number; y: number; w: number; h: number }> =
      [];
    for (const [peerId, ids] of presence.selections) {
      const peer = byId.get(peerId);
      if (!peer || peerId === you?.id) continue;
      for (const id of ids) {
        const obj = doc.getObject(id);
        if (!obj) continue;
        // In a deck, only show selections on the slide this user is looking at.
        const here = doc.getActiveSlide();
        if (here !== null && obj.slide !== here) continue;
        const b = geometryBounds(obj);
        const tl = worldToScreen(viewport, { x: b.x, y: b.y });
        boxes.push({
          key: `${peerId}:${id}`,
          color: peer.color,
          x: tl.x,
          y: tl.y,
          w: b.width * viewport.zoom,
          h: b.height * viewport.zoom,
        });
      }
    }
    return boxes;
    // `version` re-runs this when a selected object moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presence.selections, byId, viewport, doc, you?.id, version]);

  return (
    <div className="remote-layer" aria-hidden="true">
      {selections.map((b) => (
        <div
          key={b.key}
          className="remote-selection"
          style={{
            transform: `translate(${b.x}px, ${b.y}px)`,
            width: b.w,
            height: b.h,
            borderColor: b.color,
          }}
        />
      ))}
      {[...presence.cursors].map(([id, pos]) => {
        const peer = byId.get(id);
        if (!peer) return null;
        // A pointer on another slide is not on this canvas.
        if (pos.slide !== undefined && pos.slide !== doc.getActiveSlide()) return null;
        const p = worldToScreen(viewport, pos);
        return (
          <div
            key={id}
            className="remote-cursor"
            data-testid="remote-cursor"
            style={{ transform: `translate(${p.x}px, ${p.y}px)`, color: peer.color }}
          >
            <svg
              width="16"
              height="20"
              viewBox="0 0 16 20"
              fill="currentColor"
              stroke="#fff"
              strokeWidth="1.2"
            >
              <path d="M1.5 1.5l12 7.2-5.2 1.2-2.6 5.4z" />
            </svg>
            <span className="remote-label" style={{ background: peer.color }}>
              {peer.name}
            </span>
          </div>
        );
      })}
    </div>
  );
}
