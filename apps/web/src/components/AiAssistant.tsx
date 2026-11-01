import { useEffect, useMemo, useRef, useState } from 'react';
import type { BoardDoc } from '@collabspace/collaboration';
import {
  WRITING_LABELS,
  WRITING_OPERATIONS,
  WRITING_TONES,
  type BoardActionResponse,
  type BoardObject,
  type DesignResponse,
  type DesignSuggestion,
  type DesignRequest,
  type WritingOperation,
} from '@collabspace/shared';
import { useAiApi, useAiAvailability } from '../api/AiApiContext';
import { ApiError } from '../api/boardsApi';
import {
  StaleSuggestionError,
  applySuggestion,
  applyText,
  describeChanges,
  designRequestFor,
  isWritable,
} from '../ai/changes';
import {
  addAll,
  applyClusters,
  flowchartObjects,
  planClusters,
  selectionItems,
  summaryObjects,
} from '../ai/boardActions';
import { useDocVersion } from '../hooks/useHistory';
import { describeError } from '../persistence/useBoards';

type Tab = 'writing' | 'design' | 'board';

function explain(err: unknown): string {
  if (err instanceof ApiError && err.code === 'ai_rate_limited') {
    const wait = err.details?.retryAfterSeconds;
    return typeof wait === 'number' ? `${err.message} Try again in ${wait}s.` : err.message;
  }
  return describeError(err);
}

type Req<T> =
  | { name: 'idle' }
  | { name: 'loading' }
  | { name: 'error'; message: string }
  | { name: 'done'; value: T };

/**
 * AI help inside an editor. Everything here is a PROPOSAL: results are shown as before/after and
 * change the document only when the user presses Apply, through the same `BoardDoc` update a manual
 * edit uses, so each Apply is one undo step and syncs like any other edit.
 */
export function AiAssistant({
  doc,
  kind,
  selected,
  onClose,
}: {
  doc: BoardDoc;
  kind: DesignRequest['kind'];
  selected: BoardObject[];
  onClose: () => void;
}) {
  const availability = useAiAvailability();
  const [tab, setTab] = useState<Tab>('writing');
  const on = availability.phase === 'on';

  return (
    <aside className="ai-panel" aria-label="AI assistant">
      <header className="ai-head">
        <strong>AI assistant</strong>
        <button
          type="button"
          className="icon-btn"
          onClick={onClose}
          aria-label="Close AI assistant"
        >
          ×
        </button>
      </header>
      {availability.phase === 'loading' && <p className="muted small">Checking AI availability…</p>}
      {availability.phase === 'off' && (
        <p className="preview-note" role="note">
          <strong>AI isn’t available.</strong> {availability.message}
        </p>
      )}
      <div className="ai-tabs" role="group" aria-label="AI tools">
        <button
          type="button"
          className="btn btn-sm"
          aria-pressed={tab === 'writing'}
          onClick={() => setTab('writing')}
        >
          Writing
        </button>
        <button
          type="button"
          className="btn btn-sm"
          aria-pressed={tab === 'design'}
          onClick={() => setTab('design')}
        >
          Design
        </button>
        <button
          type="button"
          className="btn btn-sm"
          aria-pressed={tab === 'board'}
          onClick={() => setTab('board')}
        >
          Board
        </button>
      </div>
      {tab === 'writing' ? (
        <WritingTool doc={doc} selected={selected} enabled={on} />
      ) : tab === 'design' ? (
        <DesignTool doc={doc} kind={kind} enabled={on} />
      ) : (
        <BoardTool doc={doc} selected={selected} enabled={on} />
      )}
    </aside>
  );
}

// ------------------------------------------------------------------ writing

function WritingTool({
  doc,
  selected,
  enabled,
}: {
  doc: BoardDoc;
  selected: BoardObject[];
  enabled: boolean;
}) {
  const ai = useAiApi();
  useDocVersion(doc); // re-render when the text changes underneath a suggestion
  const target = selected.length === 1 && isWritable(selected[0]!) ? selected[0]! : null;
  const live = target ? doc.getObject(target.id) : undefined;
  const text = live && isWritable(live) ? live.text : null;

  const [operation, setOperation] = useState<WritingOperation>('rewrite');
  const [tone, setTone] = useState<(typeof WRITING_TONES)[number]>('professional');
  const [req, setReq] = useState<Req<{ id: string; original: string; suggestion: string }>>({
    name: 'idle',
  });
  const [applied, setApplied] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  // A suggestion belongs to one object and one version of its words. Anything else invalidates it.
  const stale =
    req.name === 'done' && (!live || live.id !== req.value.id || text !== req.value.original);
  useEffect(() => {
    if (stale) setApplied(null);
  }, [stale]);

  const suggest = async () => {
    if (!enabled || !target || text === null || req.name === 'loading') return;
    const controller = new AbortController();
    abort.current = controller;
    setReq({ name: 'loading' });
    setApplied(null);
    const id = target.id;
    const original = text;
    try {
      const res = await ai.writing(
        { operation, text: original, ...(operation === 'tone' && { tone }) },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setReq({ name: 'done', value: { id, original, suggestion: res.suggestion } });
    } catch (err) {
      if (controller.signal.aborted) return;
      setReq({ name: 'error', message: explain(err) });
    }
  };

  const cancel = () => {
    abort.current?.abort();
    setReq({ name: 'idle' });
  };

  const apply = () => {
    if (req.name !== 'done' || stale) return;
    try {
      applyText(doc, req.value.id, req.value.suggestion);
      setApplied(
        'Applied. Use Undo (Ctrl+Z) to revert. The sync indicator shows when it is saved.',
      );
      setReq({ name: 'idle' });
    } catch (err) {
      setReq({
        name: 'error',
        message:
          err instanceof StaleSuggestionError ? err.message : 'That change could not be applied.',
      });
    }
  };

  return (
    <div className="ai-tool">
      {!target ? (
        <p className="muted small">Select one text box or sticky note to use the writing tools.</p>
      ) : (
        <>
          <label className="ai-field">
            <span className="small muted">Tool</span>
            <select
              aria-label="Writing tool"
              value={operation}
              onChange={(e) => setOperation(e.target.value as WritingOperation)}
              disabled={req.name === 'loading'}
            >
              {WRITING_OPERATIONS.map((op) => (
                <option key={op} value={op}>
                  {WRITING_LABELS[op]}
                </option>
              ))}
            </select>
          </label>
          {operation === 'tone' && (
            <label className="ai-field">
              <span className="small muted">Tone</span>
              <select
                aria-label="Tone"
                value={tone}
                onChange={(e) => setTone(e.target.value as typeof tone)}
                disabled={req.name === 'loading'}
              >
                {WRITING_TONES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="ai-quote" aria-label="Selected text">
            {text?.trim() ? text : <span className="muted">(empty)</span>}
          </p>
          <div className="preview-actions">
            {req.name === 'loading' && (
              <button type="button" className="btn btn-sm" onClick={cancel}>
                Cancel
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => void suggest()}
              disabled={!enabled || req.name === 'loading' || !text?.trim()}
            >
              {req.name === 'loading' ? 'Working…' : 'Suggest'}
            </button>
          </div>
        </>
      )}
      <div aria-live="polite">
        {req.name === 'loading' && <p className="muted small">Asking the AI…</p>}
        {applied && <p className="ai-ok small">{applied}</p>}
      </div>
      {req.name === 'error' && (
        <p className="inline-error" role="alert">
          {req.message}
        </p>
      )}
      {req.name === 'done' && stale && (
        <p className="muted small" role="status">
          The text changed since this suggestion was made. Suggest again.
        </p>
      )}
      {req.name === 'done' && !stale && (
        <section aria-label="Suggested text" className="ai-result">
          <p className="small muted">Suggested</p>
          <p className="ai-suggested">{req.value.suggestion}</p>
          {req.value.suggestion === req.value.original && (
            <p className="muted small">The AI suggests no change.</p>
          )}
          <div className="preview-actions">
            <button type="button" className="btn btn-sm" onClick={() => setReq({ name: 'idle' })}>
              Discard
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={apply}>
              Replace text
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ design

function DesignTool({
  doc,
  kind,
  enabled,
}: {
  doc: BoardDoc;
  kind: DesignRequest['kind'];
  enabled: boolean;
}) {
  const ai = useAiApi();
  useDocVersion(doc);
  const [goal, setGoal] = useState('');
  const [req, setReq] = useState<Req<{ scope: string | null; result: DesignResponse }>>({
    name: 'idle',
  });
  const [dismissed, setDismissed] = useState<Set<number>>(new Set());
  const [appliedIdx, setAppliedIdx] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const scope = doc.getActiveSlide();
  const stale = req.name === 'done' && req.value.scope !== scope;
  const count = doc.getObjects().length;

  const review = async () => {
    if (!enabled || req.name === 'loading') return;
    const request = designRequestFor(doc, kind, goal);
    if (!request) return;
    const controller = new AbortController();
    abort.current = controller;
    setReq({ name: 'loading' });
    setDismissed(new Set());
    setAppliedIdx(new Set());
    setError(null);
    try {
      const result = await ai.design(request, controller.signal);
      if (controller.signal.aborted) return;
      setReq({ name: 'done', value: { scope: doc.getActiveSlide(), result } });
    } catch (err) {
      if (controller.signal.aborted) return;
      setReq({ name: 'error', message: explain(err) });
    }
  };

  const cancel = () => {
    abort.current?.abort();
    setReq({ name: 'idle' });
  };

  const apply = (index: number, s: DesignSuggestion) => {
    try {
      const n = applySuggestion(doc, s);
      setAppliedIdx((prev) => new Set(prev).add(index));
      setError(null);
      void n;
    } catch (err) {
      setError(
        err instanceof StaleSuggestionError
          ? err.message
          : 'That suggestion would make an object invalid, so nothing was changed.',
      );
    }
  };

  return (
    <div className="ai-tool">
      <label className="ai-field">
        <span className="small muted">What should improve? (optional)</span>
        <input
          type="text"
          value={goal}
          maxLength={200}
          onChange={(e) => setGoal(e.target.value)}
          placeholder="e.g. clearer hierarchy, more contrast"
          disabled={req.name === 'loading'}
        />
      </label>
      <p className="muted small">
        Reviews {count === 0 ? 'nothing yet' : `${count} object${count === 1 ? '' : 's'}`} on this{' '}
        {kind === 'presentation' ? 'slide' : kind === 'design' ? 'page' : 'board'}. It can adjust
        position, size, colours and font size. It cannot add, remove or reword anything.
      </p>
      <div className="preview-actions">
        {req.name === 'loading' && (
          <button type="button" className="btn btn-sm" onClick={cancel}>
            Cancel
          </button>
        )}
        <button
          type="button"
          className="btn btn-sm btn-primary"
          onClick={() => void review()}
          disabled={!enabled || count === 0 || req.name === 'loading'}
        >
          {req.name === 'loading' ? 'Reviewing…' : 'Suggest improvements'}
        </button>
      </div>
      <div aria-live="polite">
        {req.name === 'loading' && <p className="muted small">Reviewing the layout…</p>}
      </div>
      {req.name === 'error' && (
        <p className="inline-error" role="alert">
          {req.message}
        </p>
      )}
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      {req.name === 'done' && stale && (
        <p className="muted small" role="status">
          You moved to another slide. Review again to get suggestions for it.
        </p>
      )}
      {req.name === 'done' && !stale && (
        <Suggestions
          doc={doc}
          result={req.value.result}
          dismissed={dismissed}
          applied={appliedIdx}
          onDismiss={(i) => setDismissed((p) => new Set(p).add(i))}
          onApply={apply}
        />
      )}
    </div>
  );
}

function Suggestions({
  doc,
  result,
  dismissed,
  applied,
  onDismiss,
  onApply,
}: {
  doc: BoardDoc;
  result: DesignResponse;
  dismissed: Set<number>;
  applied: Set<number>;
  onDismiss: (i: number) => void;
  onApply: (i: number, s: DesignSuggestion) => void;
}) {
  const visible = result.suggestions.map((s, i) => ({ s, i })).filter(({ i }) => !dismissed.has(i));
  const previews = useMemo(
    () => new Map(visible.map(({ s, i }) => [i, describeChanges(doc, s)])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [result, dismissed, doc.getVersion()],
  );
  return (
    <section aria-label="Design suggestions" className="ai-result">
      {result.suggestions.length === 0 && (
        <p className="muted small">
          The AI found nothing it could improve with the changes it is allowed to make.
        </p>
      )}
      <ul className="ai-suggestions">
        {visible.map(({ s, i }) => {
          const done = applied.has(i);
          const groups = previews.get(i) ?? [];
          const broken = groups.some((g) => !g.exists);
          return (
            <li key={i} className="ai-suggestion">
              <h3>{s.title}</h3>
              <p className="small">{s.rationale}</p>
              <ul className="ai-changes">
                {groups.map((g) => (
                  <li key={g.id}>
                    <span>{g.label}</span>
                    {g.lines.map((l) => (
                      <span key={l.field} className="ai-line small">
                        {l.field}: {l.before} → <strong>{l.after}</strong>
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
              {broken && (
                <p className="muted small">Something this touches was deleted. Review again.</p>
              )}
              <div className="preview-actions">
                {done ? (
                  <span className="ai-ok small">Applied. Undo with Ctrl+Z.</span>
                ) : (
                  <>
                    <button type="button" className="btn btn-sm" onClick={() => onDismiss(i)}>
                      Discard
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => onApply(i, s)}
                      disabled={broken}
                      aria-label={`Apply: ${s.title}`}
                    >
                      Apply
                    </button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {result.unsupported.length > 0 && (
        <div className="ai-unsupported">
          <p className="small muted">Not something this editor can do yet:</p>
          <ul>
            {result.unsupported.map((u) => (
              <li key={u} className="small">
                {u}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ board actions

type BoardActionName = 'summarize' | 'cluster' | 'flowchart';
const ACTION_LABEL: Record<BoardActionName, string> = {
  summarize: 'Summarize selected notes',
  cluster: 'Group selected notes by theme',
  flowchart: 'Draw a flowchart',
};

function BoardTool({
  doc,
  selected,
  enabled,
}: {
  doc: BoardDoc;
  selected: BoardObject[];
  enabled: boolean;
}) {
  const ai = useAiApi();
  useDocVersion(doc);
  const [action, setAction] = useState<BoardActionName>('cluster');
  const [prompt, setPrompt] = useState('');
  const items = useMemo(() => selectionItems(selected), [selected]);
  const [req, setReq] = useState<Req<{ response: BoardActionResponse; ids: string[] }>>({
    name: 'idle',
  });
  const [applied, setApplied] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const needsItems = action !== 'flowchart';
  const canRun =
    enabled &&
    req.name !== 'loading' &&
    (needsItems ? items.length >= 2 : prompt.trim().length > 0 || items.length >= 2);
  // A result belongs to the notes it was made from: if any were deleted it can no longer be applied.
  const stale = req.name === 'done' && req.value.ids.some((id) => !doc.has(id));

  const run = async () => {
    if (!canRun) return;
    const controller = new AbortController();
    abort.current = controller;
    setReq({ name: 'loading' });
    setApplied(null);
    try {
      const response = await ai.boardAction(
        {
          action,
          items,
          ...(action === 'flowchart' && prompt.trim() && { prompt: prompt.trim() }),
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setReq({ name: 'done', value: { response, ids: items.map((i) => i.id) } });
    } catch (err) {
      if (controller.signal.aborted) return;
      setReq({ name: 'error', message: explain(err) });
    }
  };

  const origin = () => {
    const objs = doc.getObjects();
    if (objs.length === 0) return { x: 80, y: 80 };
    return {
      x: Math.max(...objs.map((o) => o.x + ('width' in o ? o.width : 0))) + 120,
      y: Math.min(...objs.map((o) => o.y)),
    };
  };

  const apply = () => {
    if (req.name !== 'done' || stale) return;
    const r = req.value.response;
    const live = selected.map((o) => doc.getObject(o.id)).filter((o): o is BoardObject => !!o);
    try {
      if (r.action === 'cluster') applyClusters(doc, planClusters(live, r));
      else if (r.action === 'summarize') addAll(doc, summaryObjects(live, r));
      else addAll(doc, flowchartObjects(r, origin()));
      setApplied('Applied. Use Undo (Ctrl+Z) to revert.');
      setReq({ name: 'idle' });
    } catch {
      setReq({ name: 'error', message: 'That change could not be applied.' });
    }
  };

  const textOf = (id: string) => items.find((i) => i.id === id)?.text ?? '';

  return (
    <div className="ai-tool">
      <label className="ai-field">
        <span className="small muted">Action</span>
        <select
          aria-label="Board action"
          value={action}
          onChange={(e) => {
            setAction(e.target.value as BoardActionName);
            setReq({ name: 'idle' });
          }}
          disabled={req.name === 'loading'}
        >
          {(Object.keys(ACTION_LABEL) as BoardActionName[]).map((a) => (
            <option key={a} value={a}>
              {ACTION_LABEL[a]}
            </option>
          ))}
        </select>
      </label>
      {action === 'flowchart' && (
        <label className="ai-field">
          <span className="small muted">Process to chart (or select notes)</span>
          <textarea
            aria-label="Process to chart"
            value={prompt}
            maxLength={500}
            rows={3}
            onChange={(e) => setPrompt(e.target.value)}
          />
        </label>
      )}
      <p className="muted small">
        {items.length} text {items.length === 1 ? 'item' : 'items'} selected.
        {needsItems && items.length < 2 && ' Select at least two notes or text boxes.'} Only their
        text is sent to the AI provider.
      </p>
      <div className="preview-actions">
        <button
          type="button"
          className="btn btn-sm btn-primary"
          onClick={() => void run()}
          disabled={!canRun}
        >
          {req.name === 'loading' ? 'Working…' : 'Preview'}
        </button>
        {req.name === 'loading' && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              abort.current?.abort();
              setReq({ name: 'idle' });
            }}
          >
            Cancel
          </button>
        )}
      </div>
      <div aria-live="polite">{applied && <p className="ai-ok small">{applied}</p>}</div>
      {req.name === 'error' && (
        <p className="inline-error" role="alert">
          {req.message}
        </p>
      )}
      {req.name === 'done' && stale && (
        <p className="muted small" role="status">
          Some notes were deleted since this preview was made. Preview again.
        </p>
      )}
      {req.name === 'done' && !stale && (
        <section aria-label="AI preview" className="ai-result">
          {req.value.response.action === 'summarize' && (
            <>
              <p>{req.value.response.summary}</p>
              <ul>
                {req.value.response.keyPoints.map((k) => (
                  <li key={k}>{k}</li>
                ))}
              </ul>
            </>
          )}
          {req.value.response.action === 'cluster' && (
            <ul className="ai-groups">
              {req.value.response.clusters.map((c) => (
                <li key={c.title}>
                  <strong>{c.title}</strong>
                  <ul>
                    {c.itemIds.map((id) => (
                      <li key={id}>{textOf(id)}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
          {req.value.response.action === 'flowchart' && (
            <ol className="ai-steps">
              {req.value.response.steps.map((st) => (
                <li key={st.id}>
                  {st.label}
                  {st.next.length > 0 && <span className="muted"> → {st.next.join(', ')}</span>}
                </li>
              ))}
            </ol>
          )}
          <div className="preview-actions">
            <button type="button" className="btn btn-sm" onClick={() => setReq({ name: 'idle' })}>
              Discard
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={apply}>
              Apply
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
