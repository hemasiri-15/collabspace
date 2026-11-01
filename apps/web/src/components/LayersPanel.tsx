import type { BoardDoc } from '@collabspace/collaboration';
import type { BoardObject } from '@collabspace/shared';
import type { EditorController } from '../canvas/editorController';
import { useEditorSession } from '../canvas/editorSession';
import { useDocVersion } from '../hooks/useHistory';

const TYPE_LABEL: Record<BoardObject['type'], string> = {
  rectangle: 'Rectangle',
  ellipse: 'Ellipse',
  line: 'Line',
  arrow: 'Arrow',
  freehand: 'Drawing',
  text: 'Text',
  sticky: 'Sticky note',
  image: 'Image',
  projectRef: 'Project',
};

export function layerLabel(o: BoardObject): string {
  if (o.type === 'text' || o.type === 'sticky') {
    const t = o.text.replace(/\s+/g, ' ').trim();
    if (t) return t.length > 28 ? `${t.slice(0, 27)}…` : t;
  }
  if (o.type === 'projectRef' && o.title)
    return o.title.length > 28 ? `${o.title.slice(0, 27)}…` : o.title;
  if (o.type === 'image' && o.alt) return o.alt.length > 28 ? `${o.alt.slice(0, 27)}…` : o.alt;
  return TYPE_LABEL[o.type];
}

/** Every object, topmost first. Reads the document directly: there is no second copy of the list. */
export function LayersPanel({
  doc,
  controller,
  onClose,
}: {
  doc: BoardDoc;
  controller: EditorController;
  onClose: () => void;
}) {
  useDocVersion(doc);
  const { selectedIds } = useEditorSession(controller.session);
  const selected = new Set(selectedIds);
  const layers = [...doc.getObjects()].sort((a, b) => b.z - a.z || (a.id < b.id ? 1 : -1));
  return (
    <aside className="layers" aria-label="Layers">
      <header className="layers-head">
        <strong>Layers</strong>
        <span className="muted small">{layers.length}</span>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close layers">
          ×
        </button>
      </header>
      {layers.length === 0 ? (
        <p className="muted small layers-empty">Nothing on the board yet.</p>
      ) : (
        <ul className="layers-list">
          {layers.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                className="layer"
                aria-pressed={selected.has(o.id)}
                onClick={(e) =>
                  controller.session.select(
                    e.shiftKey
                      ? selected.has(o.id)
                        ? selectedIds.filter((id) => id !== o.id)
                        : [...selectedIds, o.id]
                      : [o.id],
                  )
                }
              >
                <span className="layer-type">{TYPE_LABEL[o.type]}</span>
                <span className="layer-name">{layerLabel(o)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
