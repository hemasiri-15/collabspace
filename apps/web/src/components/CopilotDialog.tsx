import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CATEGORY_LABELS,
  EDITOR_CHOICES,
  objectCount,
  validateProposal,
  type GenerateRequest,
  type Template,
} from '@collabspace/shared';
import { ApiError } from '../api/boardsApi';
import { useAiApi, useAiAvailability } from '../api/AiApiContext';
import { useBoardsApi } from '../api/BoardsApiContext';
import { EDITORS } from '../editors/registry';
import { describeError } from '../persistence/useBoards';
import { CURRENT_CAPABILITIES } from '../templates/compat';
import { projectRequestFromTemplate } from '../templates/instantiate';
import { TemplateThumbnail } from './TemplateThumbnail';

const EXAMPLES = [
  'A bold poster for a neighbourhood jazz night',
  'A 6-slide deck introducing our research project',
  'A whiteboard for planning a product launch',
  'An Instagram post announcing a bake sale',
];

type Phase =
  | { name: 'idle' }
  | { name: 'loading' }
  | { name: 'error'; message: string }
  | { name: 'preview'; template: Template; cost?: number };

function explain(err: unknown): string {
  if (err instanceof ApiError && err.code === 'ai_rate_limited') {
    const wait = err.details?.retryAfterSeconds;
    return typeof wait === 'number' ? `${err.message} Try again in ${wait}s.` : err.message;
  }
  return describeError(err);
}

/**
 * Prompt to project. Nothing here persists anything until the user presses "Create project" on a
 * preview of a proposal that passed validation. Closing, cancelling, discarding, a provider error
 * or an invalid proposal all leave the user's projects exactly as they were.
 */
export function CopilotDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ai = useAiApi();
  const boards = useBoardsApi();
  const navigate = useNavigate();
  const availability = useAiAvailability();
  const ref = useRef<HTMLDialogElement>(null);

  const [prompt, setPrompt] = useState('');
  const [editor, setEditor] = useState<'auto' | (typeof EDITOR_CHOICES)[number]>('auto');
  const [phase, setPhase] = useState<Phase>({ name: 'idle' });
  const [creating, setCreating] = useState(false);
  const inFlight = useRef<AbortController | null>(null);
  const createGuard = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal?.();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Closing the dialog cancels any request still running and forgets the result.
  useEffect(() => {
    if (open) return;
    inFlight.current?.abort();
    inFlight.current = null;
    setPhase({ name: 'idle' });
    setCreating(false);
    createGuard.current = false;
  }, [open]);
  useEffect(() => () => inFlight.current?.abort(), []);

  const trimmed = prompt.trim();
  const on = availability.phase === 'on';
  const loading = phase.name === 'loading';
  const canGenerate = on && trimmed.length > 0 && !loading && !creating;

  const generate = async () => {
    if (!canGenerate || inFlight.current) return; // one request at a time
    const controller = new AbortController();
    inFlight.current = controller;
    setPhase({ name: 'loading' });
    const request: GenerateRequest = {
      brief: { schemaVersion: 1, prompt: trimmed },
      ...(editor !== 'auto' && { editor }),
    };
    try {
      const res = await ai.generate(request, controller.signal);
      if (controller.signal.aborted) return;
      // The server already validated this. It is untrusted data again here: check it ourselves.
      const checked = validateProposal(res.proposal);
      if (!checked.ok) {
        setPhase({
          name: 'error',
          message: 'The AI returned a project this app cannot open. Nothing was created.',
        });
        return;
      }
      const kind = checked.template.content.editor;
      if (!(kind in EDITORS)) {
        setPhase({
          name: 'error',
          message: 'The AI chose a format CollabSpace cannot create yet. Nothing was created.',
        });
        return;
      }
      setPhase({ name: 'preview', template: checked.template, cost: res.usage?.estimatedCostUsd });
    } catch (err) {
      if (controller.signal.aborted) return; // cancelled: no error to show
      setPhase({ name: 'error', message: explain(err) });
    } finally {
      if (inFlight.current === controller) inFlight.current = null;
    }
  };

  const cancel = () => {
    inFlight.current?.abort();
    inFlight.current = null;
    setPhase({ name: 'idle' });
  };

  const accept = async () => {
    if (phase.name !== 'preview' || createGuard.current) return;
    createGuard.current = true;
    setCreating(true);
    try {
      const board = await boards.create(
        projectRequestFromTemplate(phase.template, CURRENT_CAPABILITIES),
      );
      navigate(`/board/${board.id}`);
      // Stay busy until the route changes so a second click cannot create a second project.
    } catch (err) {
      createGuard.current = false;
      setCreating(false);
      setPhase({ name: 'error', message: `${describeError(err)} Nothing was saved.` });
    }
  };

  const discard = () => setPhase({ name: 'idle' });

  return (
    <dialog
      ref={ref}
      className="dialog copilot-dialog"
      aria-labelledby="copilot-title"
      onClose={onClose}
      onCancel={(e) => creating && e.preventDefault()}
    >
      {open && (
        <div className="dialog-body">
          <div className="dialog-head">
            <h2 id="copilot-title">Create with AI</h2>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={creating}>
              Close
            </button>
          </div>

          {availability.phase === 'loading' && <p className="muted">Checking AI availability…</p>}
          {availability.phase === 'off' && (
            <p className="preview-note" role="note">
              <strong>AI isn’t available.</strong> {availability.message} You can still start from a
              template or a blank project.
            </p>
          )}

          {phase.name !== 'preview' && (
            <form
              className="copilot-form"
              onSubmit={(e) => {
                e.preventDefault();
                void generate();
              }}
            >
              <label htmlFor="copilot-brief">Describe what you want to make</label>
              <textarea
                id="copilot-brief"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                maxLength={500}
                rows={4}
                placeholder="e.g. A bold poster for a neighbourhood jazz night"
                disabled={!on || loading}
                aria-describedby="copilot-count"
              />
              <p id="copilot-count" className="muted small">
                {prompt.length}/500 · You’ll see a preview first. Nothing is saved until you accept.
              </p>
              <div className="copilot-row">
                <label>
                  <span className="small muted">Format</span>{' '}
                  <select
                    value={editor}
                    onChange={(e) => setEditor(e.target.value as typeof editor)}
                    disabled={!on || loading}
                    aria-label="Format"
                  >
                    <option value="auto">Let AI choose</option>
                    {EDITOR_CHOICES.map((k) => (
                      <option key={k} value={k}>
                        {EDITORS[k]!.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="copilot-examples" role="group" aria-label="Example prompts">
                {EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    className="chip"
                    disabled={!on || loading}
                    onClick={() => setPrompt(ex)}
                  >
                    {ex}
                  </button>
                ))}
              </div>
              <div className="preview-actions">
                {loading ? (
                  <button type="button" className="btn" onClick={cancel}>
                    Cancel
                  </button>
                ) : null}
                <button type="submit" className="btn btn-primary" disabled={!canGenerate}>
                  {loading ? 'Generating…' : 'Generate preview'}
                </button>
              </div>
            </form>
          )}

          <div aria-live="polite" className="copilot-status">
            {loading && (
              <p className="muted">Working on your project… this can take a little while.</p>
            )}
          </div>
          {phase.name === 'error' && (
            <p className="inline-error" role="alert">
              {phase.message}
            </p>
          )}

          {phase.name === 'preview' && (
            <section aria-label="Proposed project" className="copilot-preview">
              <div className="preview-stage">
                <TemplateThumbnail template={phase.template} large />
              </div>
              <h3>{phase.template.title}</h3>
              <div className="preview-meta">
                <span className="badge">
                  {EDITORS[phase.template.content.editor as 'design']?.label}
                </span>
                <span className="badge">{CATEGORY_LABELS[phase.template.category]}</span>
                {phase.template.page && <span className="badge">{phase.template.page.label}</span>}
                <span className="badge">{objectCount(phase.template)} objects</span>
              </div>
              <p>{phase.template.description}</p>
              <p className="muted small">
                AI-generated draft. Review it: it becomes your own editable project only if you
                create it.
                {phase.cost !== undefined &&
                  ` Estimated cost ≈ $${phase.cost.toFixed(4)} (estimate).`}
              </p>
              <div className="preview-actions">
                <button type="button" className="btn" onClick={discard} disabled={creating}>
                  Discard
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void accept()}
                  disabled={creating}
                  autoFocus
                >
                  {creating ? 'Creating…' : 'Create project'}
                </button>
              </div>
            </section>
          )}
        </div>
      )}
    </dialog>
  );
}
