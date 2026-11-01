import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import type {
  DesignResponse,
  GenerateResponse,
  NewBoardObject,
  Template,
} from '@collabspace/shared';
import type { BoardDoc } from '@collabspace/collaboration';
import { App } from '../App';
import { AiApiProvider } from '../api/AiApiContext';
import { BoardsApiProvider } from '../api/BoardsApiContext';
import { ApiError } from '../api/boardsApi';
import { RealtimeProvider } from '../collab/RealtimeContext';
import { createStore } from '../state/store';
import { findTemplate } from '../templates/registry';
import { FakeAiApi, deferred } from '../testing/fakeAiApi';
import { FakeBoardsApi } from '../testing/fakeBoardsApi';
import { FakeRealtimeHub } from '../testing/fakeRealtime';
import { ThemeProvider } from '../theme/ThemeContext';

let api: FakeBoardsApi;
let hub: FakeRealtimeHub;
let ai: FakeAiApi;
beforeEach(() => {
  api = new FakeBoardsApi();
  hub = new FakeRealtimeHub(api);
  ai = new FakeAiApi();
  localStorage.clear();
});

function renderAt(path: string) {
  render(
    <Provider store={createStore()}>
      <ThemeProvider>
        <BoardsApiProvider api={api}>
          <AiApiProvider api={ai}>
            <RealtimeProvider createSocket={hub.createSocket}>
              <MemoryRouter initialEntries={[path]}>
                <App />
              </MemoryRouter>
            </RealtimeProvider>
          </AiApiProvider>
        </BoardsApiProvider>
      </ThemeProvider>
    </Provider>,
  );
}

const template = (id: string): Template => {
  const t = findTemplate(id);
  if (!t) throw new Error(`no template ${id}`);
  return structuredClone(t) as Template;
};
const proposalOf = (id = 'event-poster'): GenerateResponse => ({
  proposal: { ...template(id), id: 'ai-abc123' },
});

const canvas = () => screen.findByRole('img', { name: /board canvas/i });

// ----------------------------------------------------------------------------- Copilot

describe('Create with AI (prompt to project)', () => {
  async function openCopilot() {
    renderAt('/');
    await userEvent.click(await screen.findByRole('button', { name: /Create with AI/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Create with AI' });
    await waitFor(() =>
      expect(within(dialog).getByLabelText(/Describe what you want/i)).toBeEnabled(),
    );
    return dialog;
  }
  const brief = async (dialog: HTMLElement, text = 'A poster for open studio night') => {
    await userEvent.type(within(dialog).getByLabelText(/Describe what you want/i), text);
  };

  it('offers example prompts and a disabled Generate until there is a brief', async () => {
    const dialog = await openCopilot();
    const gen = within(dialog).getByRole('button', { name: 'Generate preview' });
    expect(gen).toBeDisabled();
    await userEvent.click(
      within(dialog).getByRole('button', { name: /bold poster for a neighbourhood/i }),
    );
    expect(within(dialog).getByLabelText(/Describe what you want/i)).toHaveValue(
      'A bold poster for a neighbourhood jazz night',
    );
    expect(gen).toBeEnabled();
  });

  it('shows a preview and creates NOTHING until the user accepts', async () => {
    ai.onGenerate(() => proposalOf());
    const dialog = await openCopilot();
    await brief(dialog);
    await userEvent.selectOptions(within(dialog).getByLabelText('Format'), 'design');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Generate preview' }));
    const preview = await within(dialog).findByRole('region', { name: 'Proposed project' });
    expect(within(preview).getByRole('heading', { name: 'Event poster' })).toBeInTheDocument();
    expect(ai.calls.generate).toEqual([
      { brief: { schemaVersion: 1, prompt: 'A poster for open studio night' }, editor: 'design' },
    ]);
    expect(api.rows.size).toBe(0);
    expect(within(dialog).getByRole('button', { name: 'Create project' })).toBeEnabled();
  });

  it('creates exactly one project of the right kind when accepted, and opens it', async () => {
    ai.onGenerate(() => proposalOf('research-presentation'));
    const dialog = await openCopilot();
    await brief(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Generate preview' }));
    const create = await within(dialog).findByRole('button', { name: 'Create project' });
    await userEvent.dblClick(create); // a double click must not create two
    await canvas();
    expect(api.rows.size).toBe(1);
    const row = [...api.rows.values()][0]!;
    expect(row.summary.kind).toBe('presentation');
    expect(screen.getByRole('navigation', { name: 'Slides' })).toBeInTheDocument();
  });

  it('discarding leaves the project list unchanged and returns to the form', async () => {
    ai.onGenerate(() => proposalOf());
    const dialog = await openCopilot();
    await brief(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Generate preview' }));
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Discard' }));
    expect(api.rows.size).toBe(0);
    expect(within(dialog).getByLabelText(/Describe what you want/i)).toHaveValue(
      'A poster for open studio night',
    );
    expect(within(dialog).queryByRole('region', { name: 'Proposed project' })).toBeNull();
  });

  it('prevents a second request while one is running and lets you cancel it', async () => {
    const d = deferred<GenerateResponse>();
    ai.onGenerate(() => d.promise);
    const dialog = await openCopilot();
    await brief(dialog);
    const gen = within(dialog).getByRole('button', { name: 'Generate preview' });
    await userEvent.click(gen);
    const busy = await within(dialog).findByRole('button', { name: 'Generating…' });
    expect(busy).toBeDisabled();
    expect(ai.calls.generate).toHaveLength(1);
    expect(within(dialog).getByLabelText(/Describe what you want/i)).toBeDisabled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(within(dialog).queryByRole('alert')).toBeNull(); // cancelling is not an error
    expect(within(dialog).getByRole('button', { name: 'Generate preview' })).toBeEnabled();
    d.resolve(proposalOf()); // a late reply is ignored
    await new Promise((r) => setTimeout(r, 20));
    expect(within(dialog).queryByRole('region', { name: 'Proposed project' })).toBeNull();
    expect(api.rows.size).toBe(0);
  });

  it('closing the dialog cancels the request and forgets it', async () => {
    const d = deferred<GenerateResponse>();
    let aborted = false;
    ai.onGenerate((_r, signal) => {
      signal?.addEventListener('abort', () => (aborted = true));
      return d.promise;
    });
    const dialog = await openCopilot();
    await brief(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Generate preview' }));
    await within(dialog).findByRole('button', { name: 'Generating…' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(aborted).toBe(true));
    d.resolve(proposalOf());
    await new Promise((r) => setTimeout(r, 20));
    expect(api.rows.size).toBe(0);
  });

  it.each([
    [
      'a provider error',
      new ApiError(502, 'ai_provider_error', 'The AI provider returned an error.'),
      /provider returned an error/,
    ],
    [
      'an invalid-output rejection',
      new ApiError(502, 'ai_invalid_output', 'The AI response was rejected: not valid JSON.'),
      /rejected/,
    ],
    [
      'a timeout',
      new ApiError(504, 'ai_timeout', 'The AI request took too long.'),
      /took too long/,
    ],
    [
      'a rate limit',
      new ApiError(429, 'ai_rate_limited', 'Too many AI requests.', { retryAfterSeconds: 12 }),
      /Try again in 12s/,
    ],
  ])('shows %s and creates nothing', async (_n, error, text) => {
    ai.onGenerate(() => Promise.reject(error));
    const dialog = await openCopilot();
    await brief(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Generate preview' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(text);
    expect(api.rows.size).toBe(0);
    expect(within(dialog).getByRole('button', { name: 'Generate preview' })).toBeEnabled(); // can retry
  });

  it('re-validates the proposal itself and refuses one the app cannot open', async () => {
    ai.onGenerate(() => ({ proposal: { title: 'nope' } }));
    const dialog = await openCopilot();
    await brief(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Generate preview' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/cannot open/i);
    expect(api.rows.size).toBe(0);
  });

  it('refuses a valid template for an editor that does not exist yet', async () => {
    const t = template('event-poster');
    const doc: Template = {
      ...t,
      id: 'ai-docs',
      content: {
        editor: 'document',
        previewObjects: (t.content as { objects: NewBoardObject[] }).objects,
        note: 'Concept',
      },
    } as Template;
    ai.onGenerate(() => ({ proposal: doc }));
    const dialog = await openCopilot();
    await brief(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Generate preview' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/cannot create yet/i);
    expect(api.rows.size).toBe(0);
  });

  it('does not claim success when saving the accepted project fails', async () => {
    ai.onGenerate(() => proposalOf());
    const dialog = await openCopilot();
    await brief(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Generate preview' }));
    const create = await within(dialog).findByRole('button', { name: 'Create project' });
    api.create = () =>
      Promise.reject(new ApiError(503, 'database_unavailable', 'The database is unavailable.'));
    await userEvent.click(create);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      /unavailable.*Nothing was saved/i,
    );
    expect(api.rows.size).toBe(0);
    expect(screen.queryByRole('img', { name: /board canvas/i })).toBeNull();
  });
});

// ----------------------------------------------------------------------------- Editor assistant

const heading = (text: string, over: Partial<NewBoardObject> = {}): NewBoardObject =>
  ({
    type: 'text',
    x: 100,
    y: 100,
    width: 300,
    height: 50,
    text,
    fontSize: 20,
    color: 'auto',
    ...over,
  }) as NewBoardObject;
const box = (over: Partial<NewBoardObject> = {}): NewBoardObject =>
  ({
    type: 'rectangle',
    x: 0,
    y: 0,
    width: 200,
    height: 100,
    fill: '#cccccc',
    stroke: 'auto',
    strokeWidth: 2,
    ...over,
  }) as NewBoardObject;

async function openEditor(
  title: string,
  build: (d: BoardDoc) => void,
  kind: 'whiteboard' | 'design' = 'whiteboard',
) {
  const board = api.seed(
    title,
    (d) => {
      if (kind === 'design') d.setPage({ width: 1000, height: 1000, background: '#ffffff' });
      build(d);
    },
    undefined,
    kind,
  );
  renderAt(`/board/${board.id}`);
  await canvas();
  await userEvent.click(screen.getByRole('button', { name: 'AI assistant' }));
  return board.id;
}
const panel = () => screen.getByRole('complementary', { name: 'AI assistant' });
async function selectLayer(name: RegExp) {
  await userEvent.click(screen.getByRole('button', { name: 'Layers' }));
  const layers = document.querySelector('.layers') as HTMLElement;
  await userEvent.click(within(layers).getByRole('button', { name }));
}
const textOf = (id: string, match: string) =>
  api
    .docOf(id)
    .getObjects()
    .find((o) => o.type === 'text' && o.text === match);

describe('AI assistant: writing tools', () => {
  it('asks for a selection when there is none', async () => {
    await openEditor('Doc', (d) => d.add(heading('Hello')));
    expect(within(panel()).getByText(/Select one text box/i)).toBeInTheDocument();
  });

  it('shows a suggestion and leaves the document untouched until Replace; Undo reverts it', async () => {
    ai.onWriting(() => ({ suggestion: 'Greetings, everyone', usage: { inputTokens: 5 } }));
    const id = await openEditor('Doc', (d) => d.add(heading('hello wrld')));
    await selectLayer(/hello wrld/);
    await userEvent.selectOptions(within(panel()).getByLabelText('Writing tool'), 'fix');
    await userEvent.click(within(panel()).getByRole('button', { name: 'Suggest' }));
    const result = await within(panel()).findByRole('region', { name: 'Suggested text' });
    expect(result).toHaveTextContent('Greetings, everyone');
    expect(ai.calls.writing).toEqual([{ operation: 'fix', text: 'hello wrld' }]);
    expect(textOf(id, 'hello wrld')).toBeDefined(); // not applied yet
    expect(textOf(id, 'Greetings, everyone')).toBeUndefined();

    await userEvent.click(within(result).getByRole('button', { name: 'Replace text' }));
    await waitFor(() => expect(textOf(id, 'Greetings, everyone')).toBeDefined());
    expect(textOf(id, 'hello wrld')).toBeUndefined();
    expect(within(panel()).getByText(/Applied\. Use Undo/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(textOf(id, 'hello wrld')).toBeDefined());
    expect(textOf(id, 'Greetings, everyone')).toBeUndefined();
  });

  it('discard leaves the document exactly as it was', async () => {
    ai.onWriting(() => ({ suggestion: 'Different' }));
    const id = await openEditor('Doc', (d) => d.add(heading('Original')));
    await selectLayer(/Original/);
    await userEvent.click(within(panel()).getByRole('button', { name: 'Suggest' }));
    await userEvent.click(await within(panel()).findByRole('button', { name: 'Discard' }));
    expect(within(panel()).queryByRole('region', { name: 'Suggested text' })).toBeNull();
    expect(textOf(id, 'Original')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled(); // nothing was done
  });

  it('sends the chosen tone', async () => {
    ai.onWriting(() => ({ suggestion: 'Hey there' }));
    await openEditor('Doc', (d) => d.add(heading('Dear sir')));
    await selectLayer(/Dear sir/);
    await userEvent.selectOptions(within(panel()).getByLabelText('Writing tool'), 'tone');
    await userEvent.selectOptions(within(panel()).getByLabelText('Tone'), 'friendly');
    await userEvent.click(within(panel()).getByRole('button', { name: 'Suggest' }));
    await within(panel()).findByRole('region', { name: 'Suggested text' });
    expect(ai.calls.writing[0]).toEqual({ operation: 'tone', tone: 'friendly', text: 'Dear sir' });
  });

  it('shows errors, changes nothing, and allows retry', async () => {
    ai.onWriting(() =>
      Promise.reject(
        new ApiError(
          502,
          'ai_invalid_output',
          'The AI response was rejected: it contained no usable text.',
        ),
      ),
    );
    const id = await openEditor('Doc', (d) => d.add(heading('Keep me')));
    await selectLayer(/Keep me/);
    await userEvent.click(within(panel()).getByRole('button', { name: 'Suggest' }));
    expect(await within(panel()).findByRole('alert')).toHaveTextContent(/no usable text/);
    expect(textOf(id, 'Keep me')).toBeDefined();
    expect(within(panel()).getByRole('button', { name: 'Suggest' })).toBeEnabled();
  });

  it('blocks repeat submissions and supports cancelling', async () => {
    const d = deferred<{ suggestion: string }>();
    ai.onWriting(() => d.promise);
    await openEditor('Doc', (doc) => doc.add(heading('Slow one')));
    await selectLayer(/Slow one/);
    await userEvent.click(within(panel()).getByRole('button', { name: 'Suggest' }));
    const working = await within(panel()).findByRole('button', { name: 'Working…' });
    expect(working).toBeDisabled();
    expect(ai.calls.writing).toHaveLength(1);
    await userEvent.click(within(panel()).getByRole('button', { name: 'Cancel' }));
    expect(within(panel()).queryByRole('alert')).toBeNull();
    d.resolve({ suggestion: 'late' });
    await new Promise((r) => setTimeout(r, 20));
    expect(within(panel()).queryByRole('region', { name: 'Suggested text' })).toBeNull();
  });

  it('invalidates a suggestion when the text changes underneath it (e.g. a collaborator edits)', async () => {
    ai.onWriting(() => ({ suggestion: 'Rewritten' }));
    const id = await openEditor('Doc', (d) => d.add(heading('Before')));
    await selectLayer(/Before/);
    await userEvent.click(within(panel()).getByRole('button', { name: 'Suggest' }));
    await within(panel()).findByRole('region', { name: 'Suggested text' });
    const peer = hub.addPeer(id, 'Ben');
    const target = api
      .docOf(id)
      .getObjects()
      .find((o) => o.type === 'text')!;
    peer.edit((d) => d.update(target.id, { text: 'Ben was here' }));
    expect(
      await within(panel()).findByText(/text changed since this suggestion/i),
    ).toBeInTheDocument();
    expect(within(panel()).queryByRole('button', { name: 'Replace text' })).toBeNull();
  });

  it('is disabled with an honest message when AI is off', async () => {
    ai = FakeAiApi.disabled();
    await openEditor('Doc', (d) => d.add(heading('Hello')));
    expect(await within(panel()).findByText(/AI isn’t available/i)).toBeInTheDocument();
    await selectLayer(/Hello/);
    expect(within(panel()).getByRole('button', { name: 'Suggest' })).toBeDisabled();
    expect(ai.calls.writing).toHaveLength(0);
  });
});

describe('AI assistant: design suggestions', () => {
  const objectsOf = (id: string) => api.docOf(id).getObjects();
  const suggestionFor = (ids: { t: string; r: string }): DesignResponse => ({
    suggestions: [
      {
        title: 'Stronger heading',
        rationale: 'A larger heading improves hierarchy.',
        changes: [
          { objectId: ids.t, set: { fontSize: 48, y: 40 } },
          { objectId: ids.r, set: { fill: '#0f766e' } },
        ],
      },
      {
        title: 'Second idea',
        rationale: 'Move the box.',
        changes: [{ objectId: ids.r, set: { x: 500 } }],
      },
    ],
    unsupported: ['Adding a photo is not supported.'],
  });
  const ids = (id: string) => ({
    t: objectsOf(id).find((o) => o.type === 'text')!.id,
    r: objectsOf(id).find((o) => o.type === 'rectangle')!.id,
  });
  async function open() {
    const id = await openEditor('Poster', (d) => (d.add(heading('Title')), d.add(box())), 'design');
    return id;
  }

  it('sends a bounded summary of the page, shows a before/after preview, and changes nothing yet', async () => {
    const id = await open();
    ai.onDesign(() => suggestionFor(ids(id)));
    await userEvent.click(within(panel()).getByRole('button', { name: 'Design' }));
    await userEvent.type(within(panel()).getByPlaceholderText(/clearer hierarchy/i), 'more punch');
    await userEvent.click(within(panel()).getByRole('button', { name: 'Suggest improvements' }));
    const result = await within(panel()).findByRole('region', { name: 'Design suggestions' });
    const req = ai.calls.design[0]!;
    expect(req).toMatchObject({
      kind: 'design',
      goal: 'more punch',
      page: { width: 1000, height: 1000 },
    });
    expect(req.objects).toHaveLength(2);
    expect(JSON.stringify(req)).not.toMatch(/createdBy|"z"/);
    expect(result).toHaveTextContent('Stronger heading');
    expect(result).toHaveTextContent(/Font size: 20 → 48/);
    expect(result).toHaveTextContent(/Fill: #cccccc → #0f766e/);
    expect(result).toHaveTextContent('Adding a photo is not supported.');
    const t = objectsOf(id).find((o) => o.type === 'text')!;
    expect(t).toMatchObject({ fontSize: 20, y: 100 }); // untouched
  });

  it('applies ONE suggestion as ONE undo step and leaves the other suggestion pending', async () => {
    const id = await open();
    ai.onDesign(() => suggestionFor(ids(id)));
    await userEvent.click(within(panel()).getByRole('button', { name: 'Design' }));
    await userEvent.click(within(panel()).getByRole('button', { name: 'Suggest improvements' }));
    await within(panel()).findByRole('region', { name: 'Design suggestions' });
    await userEvent.click(within(panel()).getByRole('button', { name: 'Apply: Stronger heading' }));
    await waitFor(() =>
      expect(objectsOf(id).find((o) => o.type === 'text')).toMatchObject({ fontSize: 48, y: 40 }),
    );
    expect(objectsOf(id).find((o) => o.type === 'rectangle')).toMatchObject({
      fill: '#0f766e',
      x: 0,
    });
    expect(within(panel()).getByText(/Applied\. Undo with Ctrl\+Z/)).toBeInTheDocument();
    expect(within(panel()).getByRole('button', { name: 'Apply: Second idea' })).toBeEnabled();

    await userEvent.click(screen.getByRole('button', { name: 'Undo' })); // a single press undoes both objects
    await waitFor(() =>
      expect(objectsOf(id).find((o) => o.type === 'text')).toMatchObject({ fontSize: 20, y: 100 }),
    );
    expect(objectsOf(id).find((o) => o.type === 'rectangle')).toMatchObject({ fill: '#cccccc' });
  });

  it('discarding a suggestion removes it and changes nothing', async () => {
    const id = await open();
    ai.onDesign(() => suggestionFor(ids(id)));
    await userEvent.click(within(panel()).getByRole('button', { name: 'Design' }));
    await userEvent.click(within(panel()).getByRole('button', { name: 'Suggest improvements' }));
    await within(panel()).findByRole('region', { name: 'Design suggestions' });
    const first = within(panel()).getByText('Stronger heading').closest('li')!;
    await userEvent.click(within(first).getByRole('button', { name: 'Discard' }));
    expect(within(panel()).queryByText('Stronger heading')).toBeNull();
    expect(objectsOf(id).find((o) => o.type === 'text')).toMatchObject({ fontSize: 20 });
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  });

  it('will not apply a suggestion whose object was deleted meanwhile', async () => {
    const id = await open();
    ai.onDesign(() => suggestionFor(ids(id)));
    await userEvent.click(within(panel()).getByRole('button', { name: 'Design' }));
    await userEvent.click(within(panel()).getByRole('button', { name: 'Suggest improvements' }));
    await within(panel()).findByRole('region', { name: 'Design suggestions' });
    const peer = hub.addPeer(id, 'Ben');
    const rect = ids(id).r;
    peer.edit((d) => d.remove([rect]));
    await waitFor(() =>
      expect(
        within(panel()).getByRole('button', { name: 'Apply: Stronger heading' }),
      ).toBeDisabled(),
    );
    expect(within(panel()).getAllByText(/was deleted/i).length).toBeGreaterThan(0);
  });

  it('says so when the AI has nothing it is allowed to change', async () => {
    await open();
    ai.onDesign(() => ({ suggestions: [], unsupported: ['Cannot add images.'] }));
    await userEvent.click(within(panel()).getByRole('button', { name: 'Design' }));
    await userEvent.click(within(panel()).getByRole('button', { name: 'Suggest improvements' }));
    expect(await within(panel()).findByText(/found nothing it could improve/i)).toBeInTheDocument();
    expect(within(panel()).getByText('Cannot add images.')).toBeInTheDocument();
  });

  it('reports errors without touching the design', async () => {
    const id = await open();
    ai.onDesign(() =>
      Promise.reject(
        new ApiError(429, 'ai_rate_limited', 'Too many AI requests.', { retryAfterSeconds: 7 }),
      ),
    );
    await userEvent.click(within(panel()).getByRole('button', { name: 'Design' }));
    await userEvent.click(within(panel()).getByRole('button', { name: 'Suggest improvements' }));
    expect(await within(panel()).findByRole('alert')).toHaveTextContent(/Try again in 7s/);
    expect(objectsOf(id).find((o) => o.type === 'text')).toMatchObject({ fontSize: 20 });
  });

  it('has nothing to review on an empty page', async () => {
    await openEditor('Empty', () => {}, 'design');
    await userEvent.click(within(panel()).getByRole('button', { name: 'Design' }));
    expect(within(panel()).getByRole('button', { name: 'Suggest improvements' })).toBeDisabled();
  });
});

describe('AI assistant in a deck', () => {
  it('reviews only the current slide, and drops results when you change slide', async () => {
    const t = template('research-presentation');
    const board = api.seed('Deck', undefined, undefined, 'presentation');
    cleanup();
    // build the deck through the real instantiate path used by the dashboard
    const { buildProjectDoc } = await import('../templates/instantiate');
    const doc = buildProjectDoc(t);
    const row = api.rows.get(board.id)!;
    row.state = doc.encodeState();
    doc.destroy();
    ai.onDesign(() => ({ suggestions: [], unsupported: [] }));
    renderAt(`/board/${board.id}`);
    await canvas();
    await userEvent.click(screen.getByRole('button', { name: 'AI assistant' }));
    await userEvent.click(within(panel()).getByRole('button', { name: 'Design' }));
    await userEvent.click(within(panel()).getByRole('button', { name: 'Suggest improvements' }));
    await within(panel()).findByRole('region', { name: 'Design suggestions' });
    const slideObjects = (t.content as { slides: Array<{ objects: unknown[] }> }).slides[0]!.objects
      .length;
    expect(ai.calls.design[0]!.objects).toHaveLength(Math.min(slideObjects, 60));
    expect(ai.calls.design[0]!.kind).toBe('presentation');
    await userEvent.click(
      within(screen.getByRole('navigation', { name: 'Slides' })).getByRole('button', {
        name: /^Slide 2 of/,
      }),
    );
    expect(await within(panel()).findByText(/moved to another slide/i)).toBeInTheDocument();
  });
});

describe('AI assistant: board actions', () => {
  const note = (text: string, x: number, y = 0): NewBoardObject => ({
    type: 'sticky',
    x,
    y,
    width: 170,
    height: 130,
    text,
    fontSize: 17,
    color: '#fde68a',
  });
  const stickies = (id: string) =>
    api
      .docOf(id)
      .getObjects()
      .filter((o) => o.type === 'sticky');
  async function openBoard() {
    const id = await openEditor('Notes', (d) => {
      d.add(note('Ship login', 0));
      d.add(note('Fix checkout', 300));
      d.add(note('Write notes', 600));
    });
    await userEvent.click(within(panel()).getByRole('button', { name: 'Board' }));
    await userEvent.keyboard('{Control>}a{/Control}');
    return id;
  }
  const ids = (id: string) => stickies(id).map((o) => o.id);

  it('needs at least two selected notes', async () => {
    await openEditor('Notes', (d) => d.add(note('One', 0)));
    await userEvent.click(within(panel()).getByRole('button', { name: 'Board' }));
    expect(within(panel()).getByRole('button', { name: 'Preview' })).toBeDisabled();
  });

  it('previews a grouping, changes nothing until Apply, and Apply is one undo step', async () => {
    const id = await openBoard();
    const [a, b, c] = ids(id);
    ai.onBoardAction(() => ({
      action: 'cluster',
      clusters: [
        { title: 'Build', itemIds: [a!, b!] },
        { title: 'Ship', itemIds: [c!] },
      ],
    }));
    const before = stickies(id).map((o) => [o.x, o.y]);
    await userEvent.click(within(panel()).getByRole('button', { name: 'Preview' }));
    const preview = await within(panel()).findByRole('region', { name: 'AI preview' });
    expect(preview).toHaveTextContent('Build');
    expect(preview).toHaveTextContent('Fix checkout');
    expect(ai.calls.boardAction[0]).toMatchObject({ action: 'cluster' });
    expect(ai.calls.boardAction[0]!.items).toHaveLength(3);
    expect(stickies(id).map((o) => [o.x, o.y])).toEqual(before); // untouched

    await userEvent.click(within(preview).getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(within(panel()).getByText(/Applied/)).toBeInTheDocument());
    const doc = api.docOf(id);
    const texts = doc.getObjects().filter((o) => o.type === 'text');
    expect(texts.map((t) => (t.type === 'text' ? t.text : ''))).toEqual(['Build', 'Ship']);
    expect(stickies(id).map((o) => o.text)).toEqual(['Ship login', 'Fix checkout', 'Write notes']);

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(stickies(id).map((o) => [o.x, o.y])).toEqual(before));
    expect(
      api
        .docOf(id)
        .getObjects()
        .filter((o) => o.type === 'text'),
    ).toHaveLength(0);
  });

  it('applies a flowchart as shapes and arrows, and a summary as one note', async () => {
    const id = await openBoard();
    ai.onBoardAction(() => ({
      action: 'flowchart',
      steps: [
        { id: 's1', label: 'Start', kind: 'start', next: ['s2'] },
        { id: 's2', label: 'Done', kind: 'end', next: [] },
      ],
    }));
    await userEvent.selectOptions(within(panel()).getByLabelText('Board action'), 'flowchart');
    await userEvent.click(within(panel()).getByRole('button', { name: 'Preview' }));
    await userEvent.click(await within(panel()).findByRole('button', { name: 'Apply' }));
    await waitFor(() =>
      expect(
        api
          .docOf(id)
          .getObjects()
          .filter((o) => o.type === 'arrow'),
      ).toHaveLength(1),
    );
    expect(
      api
        .docOf(id)
        .getObjects()
        .filter((o) => o.type === 'ellipse'),
    ).toHaveLength(2);

    ai.onBoardAction(() => ({ action: 'summarize', summary: 'Three jobs.', keyPoints: ['Login'] }));
    await userEvent.selectOptions(within(panel()).getByLabelText('Board action'), 'summarize');
    await userEvent.click(within(panel()).getByRole('button', { name: 'Preview' }));
    await userEvent.click(await within(panel()).findByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(stickies(id)).toHaveLength(4));
    expect(stickies(id).some((o) => o.text.includes('Three jobs.'))).toBe(true);
  });

  it('shows errors without touching the board', async () => {
    const id = await openBoard();
    ai.onBoardAction(() => {
      throw new ApiError(502, 'ai_invalid_output', 'The AI response was rejected.');
    });
    await userEvent.click(within(panel()).getByRole('button', { name: 'Preview' }));
    expect(await within(panel()).findByRole('alert')).toHaveTextContent(/rejected/);
    expect(api.docOf(id).getObjects()).toHaveLength(3);
  });

  it('refuses to apply a preview whose notes were deleted', async () => {
    const id = await openBoard();
    const [a, b] = ids(id);
    ai.onBoardAction(() => ({ action: 'cluster', clusters: [{ title: 'X', itemIds: [a!, b!] }] }));
    await userEvent.click(within(panel()).getByRole('button', { name: 'Preview' }));
    await within(panel()).findByRole('region', { name: 'AI preview' });
    hub.addPeer(id, 'Ben').edit((d) => d.remove([a!]));
    expect(await within(panel()).findByText(/were deleted since/)).toBeInTheDocument();
    expect(within(panel()).queryByRole('button', { name: 'Apply' })).toBeNull();
  });
});
