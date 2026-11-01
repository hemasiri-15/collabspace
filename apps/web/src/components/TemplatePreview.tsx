import { useEffect, useRef } from 'react';
import { CATEGORY_LABELS, type Template } from '@collabspace/shared';
import { evaluateCompatibility } from '../templates/compat';
import { TemplateThumbnail } from './TemplateThumbnail';
import { icons } from './icons';

interface Props {
  template: Template | null;
  favorite: boolean;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onUse: (t: Template) => void;
  /** Omit to hide the favorite button (catalogue templates are not favoritable yet). */
  onToggleFavorite?: (id: string) => void;
}

/** Modal preview. Creation is only offered for templates the app can really open. */
export function TemplatePreview({
  template,
  favorite,
  busy,
  error,
  onClose,
  onUse,
  onToggleFavorite,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (template && !dialog.open) dialog.showModal?.();
    if (!template && dialog.open) dialog.close();
  }, [template]);

  const compat = template ? evaluateCompatibility(template) : null;

  return (
    <dialog
      ref={ref}
      className="dialog preview-dialog"
      aria-labelledby="preview-title"
      onClose={onClose}
      onCancel={(e) => busy && e.preventDefault()}
      onClick={(e) => e.target === ref.current && !busy && onClose()}
    >
      {template && compat && (
        <div className="dialog-body">
          <div className="dialog-head">
            <h2 id="preview-title">{template.title}</h2>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
              Close
            </button>
          </div>
          <div className="preview-stage">
            <TemplateThumbnail template={template} large />
          </div>
          <div className="preview-meta">
            <span className="badge">{CATEGORY_LABELS[template.category]}</span>
            {template.page && <span className="badge">{template.page.label}</span>}
            <span className={`badge badge-${compat.status}`}>
              {compat.status === 'available' ? 'Available' : 'Preview only'}
            </span>
          </div>
          <p>{template.description}</p>
          {compat.status === 'preview-only' ? (
            <p className="preview-note" role="note">
              <strong>Preview only.</strong> {compat.reason} It can’t be created yet.
            </p>
          ) : (
            <p className="muted small">
              Creates your own editable copy. The template itself never changes.
            </p>
          )}
          {template.tags.length > 0 && (
            <p className="muted small">Tags: {template.tags.join(', ')}</p>
          )}
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
          <div className="preview-actions">
            {onToggleFavorite && (
              <button
                type="button"
                className="btn"
                aria-pressed={favorite}
                onClick={() => onToggleFavorite(template.id)}
              >
                {favorite ? icons.starFilled : icons.star}{' '}
                {favorite ? 'Favorited' : 'Add to favorites'}
              </button>
            )}
            {compat.status === 'available' && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onUse(template)}
                disabled={busy}
                autoFocus
              >
                {busy ? 'Creating…' : 'Use this template'}
              </button>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
