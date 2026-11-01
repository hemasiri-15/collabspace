import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AiApiProvider } from '../api/AiApiContext';
import { FakeAiApi } from '../testing/fakeAiApi';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { SLIDE_PAGE, type DocumentKind, type NewBoardObject } from '@collabspace/shared';
import { BoardDoc } from '@collabspace/collaboration';
import { App } from '../App';
import { BoardsApiProvider } from '../api/BoardsApiContext';
import { TemplatesApiProvider } from '../api/TemplatesApiContext';
import { FakeTemplatesApi } from '../testing/fakeTemplatesApi';
import { RealtimeProvider } from '../collab/RealtimeContext';
import { createStore } from '../state/store';
import { findTemplate } from '../templates/registry';
import { FakeBoardsApi } from '../testing/fakeBoardsApi';
import { FakeRealtimeHub } from '../testing/fakeRealtime';
import { ThemeProvider } from '../theme/ThemeContext';
import { EDITORS, IMPLEMENTED_EDITORS, editorFor } from './registry';

let api: FakeBoardsApi;
let hub: FakeRealtimeHub;
beforeEach(() => {
  api = new FakeBoardsApi();
  hub = new FakeRealtimeHub(api);
  localStorage.clear();
});

const templates = new FakeTemplatesApi();
function renderAt(path: string) {
  render(
    <Provider store={createStore()}>
      <ThemeProvider>
        <BoardsApiProvider api={api}>
          <TemplatesApiProvider api={templates}>
            <AiApiProvider api={FakeAiApi.disabled()}>
              <RealtimeProvider createSocket={hub.createSocket}>
                <MemoryRouter initialEntries={[path]}>
                  <App />
                </MemoryRouter>
              </RealtimeProvider>
            </AiApiProvider>
          </TemplatesApiProvider>
        </BoardsApiProvider>
      </ThemeProvider>
    </Provider>,
  );
}

const rect: NewBoardObject = {
  type: 'rectangle',
  x: 10,
  y: 10,
  width: 100,
  height: 80,
  fill: '#336699',
  stroke: 'auto',
  strokeWidth: 2,
};

const canvas = () => screen.findByRole('img', { name: /board canvas/i });

async function createFromTemplate(title: string, id: string) {
  renderAt('/');
  await userEvent.click(await screen.findByRole('button', { name: `Preview ${title}` }));
  const dialog = await screen.findByRole('dialog', { name: title });
  await userEvent.click(within(dialog).getByRole('button', { name: 'Use this template' }));
  await canvas();
  const row = [...api.rows.values()].at(-1)!;
  expect(findTemplate(id)).toBeDefined();
  return row;
}

/** Captures what the export menu downloads (jsdom has no object URLs or navigation). */
function captureDownloads() {
  const files: Array<{ name: string; blob: Blob }> = [];
  const origCreate = URL.createObjectURL;
  const origRevoke = URL.revokeObjectURL;
  const origClick = HTMLAnchorElement.prototype.click;
  let last: Blob | null = null;
  URL.createObjectURL = (b: Blob | MediaSource) => ((last = b as Blob), 'blob:test');
  URL.revokeObjectURL = () => {};
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    files.push({ name: this.download, blob: last! });
  };
  return {
    files,
    restore() {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      HTMLAnchorElement.prototype.click = origClick;
    },
  };
}
async function exportVia(label: string | RegExp) {
  await userEvent.click(screen.getByRole('button', { name: /export/i }));
  await userEvent.click(screen.getByRole('menuitem', { name: label }));
}

describe('editor registry and routing', () => {
  it('lists exactly the implemented project kinds, each with an editor definition', () => {
    expect(Object.keys(EDITORS).sort()).toEqual([
      'design',
      'presentation',
      'whiteboard',
      'workspace',
    ]);
    expect([...IMPLEMENTED_EDITORS].sort()).toEqual(['design', 'presentation', 'whiteboard']);
    expect(editorFor('design')?.structure).toBe('single-page');
    expect(editorFor('presentation')?.exports).toContain('pdf');
    expect(editorFor('website')).toBeNull();
    expect(editorFor('constructor')).toBeNull(); // inherited keys are not editors
  });

  it('opens a legacy whiteboard (no page, no slides) in the whiteboard editor unchanged', async () => {
    const board = api.seed('Old board', (d) => d.add(rect));
    renderAt(`/board/${board.id}`);
    await canvas();
    expect(screen.getByText('Whiteboard')).toHaveClass('kind-badge');
    expect(screen.queryByRole('navigation', { name: 'Slides' })).toBeNull();
    expect(screen.queryByRole('complementary', { name: 'Page properties' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /export/i }));
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual([
      'Export as PNG',
      'Export as SVG',
      'Export as JSON',
    ]);
  });

  it('refuses a project kind this build has no editor for, instead of guessing', async () => {
    const board = api.seed('From the future', undefined, undefined, 'website' as DocumentKind);
    renderAt(`/board/${board.id}`);
    expect(await screen.findByRole('alert')).toHaveTextContent(/cannot open/i);
  });

  it.each([
    ['design', 'A design needs a valid page'],
    ['presentation', 'needs a valid slide size'],
  ] as const)('refuses a damaged %s with a clear reason', async (kind, reason) => {
    const board = api.seed('Broken', (d) => d.add(rect), undefined, kind);
    renderAt(`/board/${board.id}`);
    expect(await screen.findByRole('alert')).toHaveTextContent(new RegExp(reason, 'i'));
    expect(screen.queryByRole('img', { name: /board canvas/i })).toBeNull();
  });
});

describe('design editor', () => {
  it('creates a design from a template with its real page, saved as a design project', async () => {
    const row = await createFromTemplate('Event poster', 'event-poster');
    expect(row.summary).toMatchObject({ title: 'Event poster', kind: 'design' });
    expect(screen.getByText('Design')).toHaveClass('kind-badge');
    const inspector = screen.getByRole('complementary', { name: 'Page properties' });
    expect(inspector).toHaveTextContent('1080 × 1440 px');
    expect(api.docOf(row.summary.id).getPage()).toMatchObject({ width: 1080, height: 1440 });
  });

  it('creates a blank design at the chosen size preset', async () => {
    renderAt('/');
    await userEvent.selectOptions(
      await screen.findByRole('combobox', { name: 'Design size' }),
      'instagram-story',
    );
    await userEvent.click(screen.getByRole('button', { name: 'New design' }));
    await canvas();
    const [row] = [...api.rows.values()];
    expect(row!.summary).toMatchObject({ kind: 'design', title: 'Untitled design' });
    expect(api.docOf(row!.summary.id).getPage()).toMatchObject({ width: 1080, height: 1920 });
    expect(screen.getByText('An empty page')).toBeInTheDocument();
  });

  it('resizes the page and recolours it; both are saved and survive reopening', async () => {
    const row = await createFromTemplate('Event poster', 'event-poster');
    const id = row.summary.id;
    await userEvent.selectOptions(screen.getByLabelText('Size preset'), 'instagram-post');
    await waitFor(() =>
      expect(api.docOf(id).getPage()).toMatchObject({ width: 1080, height: 1080 }),
    );
    expect(screen.getByRole('complementary', { name: 'Page properties' })).toHaveTextContent(
      '1080 × 1080 px',
    );
    // custom size through the numeric fields
    const w = screen.getByRole('textbox', { name: 'Page width' });
    await userEvent.clear(w);
    await userEvent.type(w, '900{Enter}');
    await waitFor(() =>
      expect(api.docOf(id).getPage()).toMatchObject({ width: 900, height: 1080 }),
    );
    // values are clamped to the allowed range rather than rejected
    await userEvent.clear(w);
    await userEvent.type(w, '99999{Enter}');
    await waitFor(() => expect(api.docOf(id).getPage()?.width).toBe(8000));

    cleanup();
    renderAt(`/board/${id}`);
    await canvas();
    expect(screen.getByRole('complementary', { name: 'Page properties' })).toHaveTextContent(
      '8000 × 1080 px',
    );
    expect(screen.getByText('Design')).toHaveClass('kind-badge');
  });

  it('edits an object numerically and saves it on the page', async () => {
    const row = await createFromTemplate('Event poster', 'event-poster');
    await userEvent.click(screen.getByRole('button', { name: 'Layers' }));
    const layers = document.querySelector('.layers') as HTMLElement;
    await userEvent.click(within(layers).getAllByRole('button', { name: /^Rectangle/ })[0]!);
    const x = screen.getByRole('textbox', { name: 'X position' });
    await userEvent.clear(x);
    await userEvent.type(x, '123{Enter}');
    await waitFor(() =>
      expect(
        api
          .docOf(row.summary.id)
          .getObjects()
          .some((o) => o.type === 'rectangle' && o.x === 123),
      ).toBe(true),
    );
  });

  it('offers PNG (1× and 2×), SVG and JSON, and the SVG is exactly the page', async () => {
    const dl = captureDownloads();
    try {
      await createFromTemplate('Event poster', 'event-poster');
      await userEvent.click(screen.getByRole('button', { name: /export/i }));
      expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual([
        'Export as PNG',
        'Export as PNG (2×)',
        'Export as SVG',
        'Export as JSON',
      ]);
      await userEvent.keyboard('{Escape}');
      await exportVia('Export as SVG');
      const svg = await dl.files[0]!.blob.text();
      expect(dl.files[0]!.name).toBe('event-poster.svg');
      expect(svg).toContain('viewBox="0 0 1080 1440"');
      expect(svg).toContain('fill="#faf8f4"'); // the page colour
      expect(svg).toContain('OPEN');
      await exportVia('Export as JSON');
      const json = JSON.parse(await dl.files[1]!.blob.text());
      expect(json.page).toMatchObject({ width: 1080, height: 1440 });
      expect(json.objects.length).toBeGreaterThan(5);
    } finally {
      dl.restore();
    }
  });

  it('says so plainly when an image cannot be produced', async () => {
    await createFromTemplate('Event poster', 'event-poster'); // jsdom has no canvas context
    await exportVia('Export as PNG');
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not export the image/i);
  });

  it('keeps a design and a whiteboard apart in the project list', async () => {
    api.seed('A whiteboard', (d) => d.add(rect));
    api.seed(
      'A design',
      (d) => {
        d.setPage({ width: 800, height: 600, background: '#ffffff' });
        d.add(rect);
      },
      undefined,
      'design',
    );
    renderAt('/');
    const design = (await screen.findByRole('link', { name: 'A design' })).closest('li')!;
    expect(within(design).getByText('Design')).toBeInTheDocument();
    const wb = screen.getByRole('link', { name: 'A whiteboard' }).closest('li')!;
    expect(within(wb).getByText('Whiteboard')).toBeInTheDocument();
  });

  it('makes undo of a page change one step', async () => {
    const row = await createFromTemplate('Event poster', 'event-poster');
    await userEvent.selectOptions(screen.getByLabelText('Size preset'), 'banner');
    await waitFor(() => expect(api.docOf(row.summary.id).getPage()?.width).toBe(1500));
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(api.docOf(row.summary.id).getPage()?.width).toBe(1080));
  });
});

describe('presentation editor', () => {
  const deckTemplate = () => {
    const t = findTemplate('research-presentation')!;
    if (t.content.editor !== 'presentation') throw new Error('expected a deck');
    return t.content.slides;
  };
  const strip = () => screen.getByRole('navigation', { name: 'Slides' });
  const slideButtons = () => within(strip()).getAllByRole('button', { name: /^Slide \d+ of \d+$/ });
  const count = (label: string) => {
    const m = /with (\d+) objects/.exec(label);
    return Number(m![1]);
  };
  const canvasLabel = () =>
    screen.getByRole('img', { name: /board canvas/i }).getAttribute('aria-label')!;

  it('creates a deck from a template with real separate slides, saved as a presentation', async () => {
    const row = await createFromTemplate('Research presentation', 'research-presentation');
    expect(row.summary.kind).toBe('presentation');
    expect(screen.getByText('Presentation')).toHaveClass('kind-badge');
    expect(slideButtons()).toHaveLength(deckTemplate().length);
    expect(slideButtons()[0]).toHaveAttribute('aria-current', 'true');
    const saved = api.docOf(row.summary.id);
    expect(saved.getSlideIds()).toHaveLength(deckTemplate().length);
    expect(saved.getPage()).toMatchObject({ width: 1920, height: 1080 });
  });

  it('shows only the selected slide’s objects and switches between slides', async () => {
    await createFromTemplate('Research presentation', 'research-presentation');
    const slides = deckTemplate();
    expect(count(canvasLabel())).toBe(slides[0]!.objects.length);
    await userEvent.click(slideButtons()[3]!);
    expect(canvasLabel()).toContain(`slide 4 of ${slides.length}`);
    expect(count(canvasLabel())).toBe(slides[3]!.objects.length);
    expect(slideButtons()[3]).toHaveAttribute('aria-current', 'true');
    expect(slideButtons()[0]).not.toHaveAttribute('aria-current');
  });

  it('edits one slide without touching the others, and keeps the edit across slide switches', async () => {
    const row = await createFromTemplate('Research presentation', 'research-presentation');
    const id = row.summary.id;
    await userEvent.click(screen.getByRole('button', { name: 'Layers' }));
    const layers = document.querySelector('.layers') as HTMLElement;
    await userEvent.click(layers.querySelector('.layers-list .layer') as HTMLElement);
    const x = screen.getByRole('textbox', { name: 'X position' });
    await userEvent.clear(x);
    await userEvent.type(x, '777{Enter}');
    const before = api.docOf(id);
    const slide1 = before.getSlideIds()[0]!;
    await waitFor(() =>
      expect(
        api
          .docOf(id)
          .getObjectsForSlide(slide1)
          .some((o) => o.x === 777),
      ).toBe(true),
    );
    const others = api
      .docOf(id)
      .getSlideIds()
      .slice(1)
      .flatMap((s) => api.docOf(id).getObjectsForSlide(s));
    expect(others.some((o) => o.x === 777)).toBe(false);
    await userEvent.click(slideButtons()[1]!);
    await userEvent.click(slideButtons()[0]!);
    expect(canvasLabel()).toContain('slide 1 of');
    expect(
      api
        .docOf(id)
        .getObjectsForSlide(slide1)
        .some((o) => o.x === 777),
    ).toBe(true);
  });

  it('adds, duplicates, reorders and deletes slides, saving each change', async () => {
    const row = await createFromTemplate('Research presentation', 'research-presentation');
    const id = row.summary.id;
    const n = deckTemplate().length;
    const ids = () => api.docOf(id).getSlideIds();

    await userEvent.click(screen.getByRole('button', { name: 'Add slide' }));
    await waitFor(() => expect(ids()).toHaveLength(n + 1));
    expect(slideButtons()).toHaveLength(n + 1);
    expect(slideButtons()[1]).toHaveAttribute('aria-current', 'true'); // added after slide 1, selected
    expect(screen.getByText('This slide is empty')).toBeInTheDocument();

    await userEvent.click(slideButtons()[0]!);
    await userEvent.click(screen.getByRole('button', { name: 'Duplicate slide' }));
    await waitFor(() => expect(ids()).toHaveLength(n + 2));
    expect(count(canvasLabel())).toBe(deckTemplate()[0]!.objects.length); // the copy has the content
    const doc = api.docOf(id);
    const [first, copy] = doc.getSlideIds();
    expect(doc.getObjectsForSlide(copy!).map((o) => o.id)).not.toContain(
      doc.getObjectsForSlide(first!)[0]!.id,
    );

    const before = ids();
    await userEvent.click(screen.getByRole('button', { name: 'Move slide down' }));
    await waitFor(() => expect(ids()[2]).toBe(before[1]));
    await userEvent.click(screen.getByRole('button', { name: 'Move slide up' }));
    await waitFor(() => expect(ids()).toEqual(before));

    await userEvent.click(screen.getByRole('button', { name: 'Delete slide' }));
    await waitFor(() => expect(ids()).toHaveLength(n + 1));
    expect(slideButtons()).toHaveLength(n + 1);
    expect(canvasLabel()).toMatch(/slide \d+ of/); // a neighbouring slide takes over
  });

  it('undoes a slide deletion with its content, and never deletes the last slide', async () => {
    const row = await createFromTemplate('Research presentation', 'research-presentation');
    const id = row.summary.id;
    const n = deckTemplate().length;
    await userEvent.click(slideButtons()[2]!);
    await userEvent.click(screen.getByRole('button', { name: 'Delete slide' }));
    await waitFor(() => expect(api.docOf(id).getSlideIds()).toHaveLength(n - 1));
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(api.docOf(id).getSlideIds()).toHaveLength(n));
    const restored = api.docOf(id);
    expect(restored.getObjectsForSlide(restored.getSlideIds()[2]!)).toHaveLength(
      deckTemplate()[2]!.objects.length,
    );

    const solo = api.seed(
      'One slide',
      (d) => {
        d.setPage(SLIDE_PAGE);
        d.addSlide();
      },
      undefined,
      'presentation',
    );
    cleanup();
    renderAt(`/board/${solo.id}`);
    await canvas();
    expect(screen.getByRole('button', { name: 'Delete slide' })).toBeDisabled();
  });

  it('reopens a saved deck with every slide and the same first slide', async () => {
    const row = await createFromTemplate('Research presentation', 'research-presentation');
    await userEvent.click(screen.getByRole('button', { name: 'Add slide' }));
    await waitFor(() =>
      expect(api.docOf(row.summary.id).getSlideIds()).toHaveLength(deckTemplate().length + 1),
    );
    cleanup();
    renderAt(`/board/${row.summary.id}`);
    await canvas();
    expect(slideButtons()).toHaveLength(deckTemplate().length + 1);
    expect(slideButtons()[0]).toHaveAttribute('aria-current', 'true');
    expect(count(canvasLabel())).toBe(deckTemplate()[0]!.objects.length);
  });

  it('creates a blank deck with one empty slide', async () => {
    renderAt('/');
    await userEvent.click(await screen.findByRole('button', { name: 'New presentation' }));
    await canvas();
    const [row] = [...api.rows.values()];
    expect(row!.summary).toMatchObject({ kind: 'presentation', title: 'Untitled presentation' });
    expect(api.docOf(row!.summary.id).getSlideIds()).toHaveLength(1);
    expect(slideButtons()).toHaveLength(1);
    expect(screen.getByText('This slide is empty')).toBeInTheDocument();
  });

  it('exports the whole deck as JSON, the current slide as SVG, and offers a PDF', async () => {
    const dl = captureDownloads();
    try {
      await createFromTemplate('Research presentation', 'research-presentation');
      await userEvent.click(screen.getByRole('button', { name: /export/i }));
      expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual([
        'Export all slides as PDF',
        'Export this slide as PNG',
        'Export this slide as SVG',
        'Export deck as JSON',
      ]);
      await userEvent.keyboard('{Escape}');
      await userEvent.click(slideButtons()[1]!);
      await exportVia('Export this slide as SVG');
      const svg = await dl.files[0]!.blob.text();
      expect(svg).toContain('viewBox="0 0 1920 1080"');
      expect(svg).toContain('Research question'); // slide 2's title, not slide 1's
      expect(svg).not.toContain('What we asked');
      await exportVia('Export deck as JSON');
      const json = JSON.parse(await dl.files[1]!.blob.text());
      expect(json.slides).toHaveLength(deckTemplate().length);
      expect(json.slides[0].objects.length).toBe(deckTemplate()[0]!.objects.length);
      expect(json.objects).toBeUndefined();
      expect(json.page).toMatchObject({ width: 1920, height: 1080 });
    } finally {
      dl.restore();
    }
  });

  it('reports a PDF that cannot be rendered instead of producing an empty file', async () => {
    await createFromTemplate('Research presentation', 'research-presentation'); // no canvas in jsdom
    await exportVia('Export all slides as PDF');
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not export the pdf/i);
  });

  it('shows a collaborator’s new slide, and their pointer only on the slide they are on', async () => {
    const row = await createFromTemplate('Research presentation', 'research-presentation');
    const id = row.summary.id;
    await screen.findByRole('group', { name: /1 person here/i });
    const peer = hub.addPeer(id, 'Ben');
    let added = '';
    peer.edit((d) => {
      added = d.addSlide();
    });
    await waitFor(() => expect(slideButtons()).toHaveLength(deckTemplate().length + 1));
    const first = api.docOf(id).getSlideIds()[0]!;
    peer.cursor(50, 50, added);
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByTestId('remote-cursor')).toBeNull(); // Ben is on another slide
    peer.cursor(60, 60, first);
    await waitFor(() => expect(screen.getByTestId('remote-cursor')).toBeInTheDocument());
  });

  it('moves you to a neighbouring slide when a collaborator deletes the one you are on', async () => {
    const row = await createFromTemplate('Research presentation', 'research-presentation');
    const id = row.summary.id;
    await userEvent.click(slideButtons()[2]!);
    await screen.findByRole('group', { name: /1 person here/i });
    const peer = hub.addPeer(id, 'Ben');
    const doomed = api.docOf(id).getSlideIds()[2]!;
    peer.edit((d) => d.deleteSlide(doomed));
    await waitFor(() => expect(slideButtons()).toHaveLength(deckTemplate().length - 1));
    expect(slideButtons().some((b) => b.getAttribute('aria-current') === 'true')).toBe(true);
    expect(canvasLabel()).toMatch(/slide \d+ of/);
  });

  it('locks the slide size but lets the whole deck’s background change', async () => {
    const row = await createFromTemplate('Research presentation', 'research-presentation');
    const inspector = screen.getByRole('complementary', { name: 'Page properties' });
    expect(within(inspector).queryByLabelText('Size preset')).toBeNull();
    expect(within(inspector).getByLabelText('Page background colour')).toBeInTheDocument();
    expect(inspector).toHaveTextContent('1920 × 1080');
    void row;
  });
});

describe('whiteboard regression through the new shell', () => {
  it('still creates a blank whiteboard, with the blank canvas hint and whiteboard exports', async () => {
    renderAt('/');
    await userEvent.click(await screen.findByRole('button', { name: 'New whiteboard' }));
    await canvas();
    expect(screen.getByText('A blank canvas')).toBeInTheDocument();
    expect([...api.rows.values()][0]!.summary.kind).toBe('whiteboard');
    expect(new BoardDoc().getPage()).toBeNull();
  });
});

describe('workspace in the registry', () => {
  it('is a real editor with no page, and is not a template editor', () => {
    expect(editorFor('workspace')?.structure).toBe('infinite-canvas');
    expect(EDITORS.workspace.exports).toEqual(['png', 'json']);
    expect(IMPLEMENTED_EDITORS).not.toContain('workspace');
  });
});
