import { useEffect, useRef } from 'react';
import { TEMPLATE_CATEGORIES, type TemplateDefinition } from '../templates/types';
import { BoardThumbnail } from './BoardThumbnail';

interface TemplatePreviewDialogProps {
  template: TemplateDefinition | null;
  busy: boolean;
  offline: boolean;
  onClose: () => void;
  onUseTemplate: (template: TemplateDefinition) => void;
}

export function TemplatePreviewDialog({
  template,
  busy,
  offline,
  onClose,
  onUseTemplate,
}: TemplatePreviewDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    if (template && !dialog.open) dialog.showModal?.();
    if (!template && dialog.open) dialog.close?.();
  }, [template]);

  return (
    <dialog
      ref={ref}
      className="dialog template-preview-dialog"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="template-preview-title"
    >
      {template && (
        <div className="dialog-body">
          <div className="dialog-head">
            <h2 id="template-preview-title">Template preview</h2>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onClose}
              disabled={busy}
              autoFocus
            >
              Close
            </button>
          </div>

          <div className="template-preview-content">
            <div className="template-preview-image">
              <BoardThumbnail board={template} />
            </div>

            <div className="template-preview-details">
              <h3>{template.name}</h3>
              <p className="muted small">
                {TEMPLATE_CATEGORIES.find((c) => c.id === template.category)?.label}
              </p>
              <p>{template.description}</p>
              {template.page && (
                <p className="muted small">Page size: {template.page.label}</p>
              )}
            </div>
          </div>

          <div className="template-preview-actions">
            <button type="button" className="btn" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onUseTemplate(template)}
              disabled={busy || offline}
              title={offline ? 'Connect to the internet to create a board from this template.' : undefined}
            >
              {offline ? 'Unavailable offline' : busy ? 'Creating…' : 'Use this template'}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
