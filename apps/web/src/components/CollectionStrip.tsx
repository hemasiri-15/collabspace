import { COLLECTION_LABELS, type CollectionId, type TemplateSummary } from '@collabspace/shared';
import { useTemplateCatalog } from '../hooks/useTemplateCatalog';
import { CatalogThumb } from './CatalogThumb';

/** Aspect ratio of a thumbnail, clamped so one extreme template cannot distort the layout. */
export const ratioOf = (t: { thumb: { w: number; h: number } }): number =>
  Math.min(2.4, Math.max(0.5, t.thumb.w / t.thumb.h));

/**
 * A horizontal, scroll-snapping row of one collection: every card keeps its artwork's own aspect
 * ratio at a shared height, so posters stand tall beside wide slides.
 */
export function CollectionStrip({
  collection,
  flagship,
  title,
  blurb,
  onOpen,
  opening,
}: {
  collection?: CollectionId;
  /** Show only hand-finished flagship templates (across all collections). */
  flagship?: boolean;
  /** Heading override; defaults to the collection label. */
  title?: string;
  blurb: string;
  onOpen: (t: TemplateSummary) => void;
  opening: string | null;
}) {
  const state = useTemplateCatalog({ collection, flagship: flagship || undefined, limit: 12 });
  const items = state.status === 'ready' ? state.data.items : [];
  if (state.status === 'error' || (state.status === 'ready' && items.length === 0)) return null;
  const heading = title ?? (collection ? COLLECTION_LABELS[collection] : 'Templates');
  return (
    <section className="strip" aria-label={heading}>
      <div className="strip-head">
        <h3>{heading}</h3>
        <p className="muted small">{blurb}</p>
      </div>
      <ul className="strip-row" aria-busy={state.status === 'loading'}>
        {state.status === 'loading' &&
          [0, 1, 2, 3, 4].map((i) => (
            <li key={i} className="strip-card strip-skeleton" aria-hidden="true" />
          ))}
        {items.map((t) => (
          <li key={t.id} className="strip-card" style={{ aspectRatio: String(ratioOf(t)) }}>
            <button
              type="button"
              className="strip-btn"
              onClick={() => onOpen(t)}
              disabled={opening !== null}
              aria-label={`Preview ${t.title}`}
            >
              <CatalogThumb thumb={t.thumb} />
              <span className="strip-title">{t.title}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
