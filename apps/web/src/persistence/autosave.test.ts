import { BoardDoc, REMOTE_ORIGIN } from '@collabspace/collaboration';
import type { BoardSummary, NewBoardObject, SaveDocumentRequest } from '@collabspace/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { base64ToBytes } from '../api/base64';
import { ApiError, NetworkError } from '../api/boardsApi';
import { AutosaveController } from './autosave';

const rect = (x: number): NewBoardObject => ({
  type: 'rectangle',
  x,
  y: 0,
  width: 10,
  height: 10,
  fill: 'transparent',
  stroke: 'auto',
  strokeWidth: 2,
});

interface Call {
  request: SaveDocumentRequest;
  resolve: (revision?: number) => void;
  reject: (error: unknown) => void;
}

/** A fake server whose responses the test releases by hand. */
function fakeApi() {
  const calls: Call[] = [];
  let revision = 0;
  return {
    calls,
    api: {
      saveDocument: (id: string, request: SaveDocumentRequest) =>
        new Promise<BoardSummary>((resolve, reject) => {
          calls.push({
            request,
            resolve: (r) => {
              revision = r ?? revision + 1;
              resolve({
                id,
                title: 't',
                kind: 'whiteboard',
                createdAt: '',
                updatedAt: '',
                revision,
                objectCount: 0,
              });
            },
            reject,
          });
        }),
    },
  };
}

let doc: BoardDoc;
beforeEach(() => {
  vi.useFakeTimers();
  doc = new BoardDoc();
});
afterEach(() => {
  vi.useRealTimers();
});

function setup(options: Partial<ConstructorParameters<typeof AutosaveController>[0]> = {}) {
  const server = fakeApi();
  const controller = new AutosaveController({
    doc,
    boardId: 'board-12345',
    accessToken: 'fake-editor-token-123456789012345678901234',
    revision: 0,
    api: server.api,
    debounceMs: 800,
    maxWaitMs: 5000,
    ...options,
  });
  controller.start();
  return { controller, ...server };
}
const settle = () => vi.advanceTimersByTimeAsync(0);

describe('AutosaveController', () => {
  it('starts saved and does nothing without edits', async () => {
    const { controller, calls } = setup();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(controller.getSnapshot().status).toBe('saved');
    expect(calls).toHaveLength(0);
  });

  it('coalesces a burst of edits into one debounced save', async () => {
    const { controller, calls } = setup();
    doc.add(rect(1));
    doc.add(rect(2));
    expect(controller.getSnapshot().status).toBe('unsaved');
    await vi.advanceTimersByTimeAsync(700);
    doc.add(rect(3)); // restarts the quiet period
    await vi.advanceTimersByTimeAsync(700);
    expect(calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toHaveLength(1);
    expect(controller.getSnapshot().status).toBe('saving');
  });

  it('only reports saved after the server confirms', async () => {
    const { controller, calls } = setup();
    doc.add(rect(1));
    await vi.advanceTimersByTimeAsync(800);
    expect(controller.getSnapshot().status).toBe('saving');
    expect(controller.getSnapshot().lastSavedAt).toBeNull();
    calls[0]!.resolve();
    await settle();
    expect(controller.getSnapshot()).toMatchObject({ status: 'saved' });
    expect(controller.getSnapshot().lastSavedAt).not.toBeNull();
    expect(controller.getRevision()).toBe(1);
  });

  it('sends a document that reconstructs the edited board', async () => {
    const { calls } = setup();
    doc.add(rect(7));
    await vi.advanceTimersByTimeAsync(800);
    const { baseRevision, document } = calls[0]!.request;
    expect(baseRevision).toBe(0);
    expect(document.format).toBe('yjs-v1');
    const copy = new BoardDoc();
    copy.applyUpdate(base64ToBytes(document.state));
    expect(copy.getObjects()).toEqual(doc.getObjects());
  });

  it('does not mark newer edits as saved when an older save completes', async () => {
    const { controller, calls } = setup();
    doc.add(rect(1));
    await vi.advanceTimersByTimeAsync(800);
    expect(calls).toHaveLength(1);

    doc.add(rect(2)); // edited while the first save is in flight
    await vi.advanceTimersByTimeAsync(800);
    expect(calls).toHaveLength(1); // serialised: no second request yet
    expect(controller.getSnapshot().status).toBe('saving');

    calls[0]!.resolve();
    await settle();
    expect(controller.getSnapshot().status).toBe('unsaved'); // NOT saved
    expect(controller.hasUnsavedChanges).toBe(true);

    await vi.advanceTimersByTimeAsync(800);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.request.baseRevision).toBe(1); // chained on the revision just confirmed
    const copy = new BoardDoc();
    copy.applyUpdate(base64ToBytes(calls[1]!.request.document.state));
    expect(copy.size).toBe(2);

    calls[1]!.resolve();
    await settle();
    expect(controller.getSnapshot().status).toBe('saved');
    expect(controller.getRevision()).toBe(2);
  });

  it('still saves during continuous editing (max wait)', async () => {
    const { calls } = setup({ debounceMs: 1000, maxWaitMs: 3000 });
    for (let i = 0; i < 8; i++) {
      doc.add(rect(i));
      await vi.advanceTimersByTimeAsync(500); // never quiet for a full second
    }
    expect(calls.length).toBeGreaterThanOrEqual(1);
  });

  it('treats undo and redo as edits to save', async () => {
    const { controller, calls } = setup();
    doc.add(rect(1));
    await vi.advanceTimersByTimeAsync(800);
    calls[0]!.resolve();
    await settle();
    doc.undo();
    expect(controller.getSnapshot().status).toBe('unsaved');
    await vi.advanceTimersByTimeAsync(800);
    expect(calls).toHaveLength(2);
  });

  it('ignores updates that came from storage or the network', async () => {
    const { controller, calls } = setup();
    const other = new BoardDoc();
    other.add(rect(1));
    doc.applyUpdate(other.encodeState(), REMOTE_ORIGIN);
    doc.applyUpdate(other.encodeState(), 'storage');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toHaveLength(0);
    expect(controller.getSnapshot().status).toBe('saved');
  });

  describe('failures', () => {
    it('retries transient failures with exponential backoff and recovers', async () => {
      const { controller, calls } = setup({ retryBaseMs: 1000 });
      doc.add(rect(1));
      await vi.advanceTimersByTimeAsync(800);
      calls[0]!.reject(new NetworkError());
      await settle();
      expect(controller.getSnapshot()).toMatchObject({ status: 'retrying' });
      expect(controller.getSnapshot().retryAt).not.toBeNull();

      await vi.advanceTimersByTimeAsync(1000);
      expect(calls).toHaveLength(2);
      calls[1]!.reject(new ApiError(503, 'database_unavailable', 'down'));
      await settle();
      await vi.advanceTimersByTimeAsync(1999);
      expect(calls).toHaveLength(2); // second delay is 2s, not 1s
      await vi.advanceTimersByTimeAsync(1);
      expect(calls).toHaveLength(3);
      calls[2]!.resolve();
      await settle();
      expect(controller.getSnapshot().status).toBe('saved');
    });

    it('keeps edits made while retrying and saves them together', async () => {
      const { controller, calls } = setup();
      doc.add(rect(1));
      await vi.advanceTimersByTimeAsync(800);
      calls[0]!.reject(new NetworkError());
      await settle();
      doc.add(rect(2));
      expect(controller.getSnapshot().status).toBe('retrying');
      await vi.advanceTimersByTimeAsync(1000);
      const copy = new BoardDoc();
      copy.applyUpdate(base64ToBytes(calls[1]!.request.document.state));
      expect(copy.size).toBe(2);
    });

    it('can retry immediately', async () => {
      const { controller, calls } = setup();
      doc.add(rect(1));
      await vi.advanceTimersByTimeAsync(800);
      calls[0]!.reject(new NetworkError());
      await settle();
      void controller.retryNow();
      expect(calls).toHaveLength(2);
    });

    it('stops and asks the user on a revision conflict, then can keep this version', async () => {
      const { controller, calls } = setup();
      doc.add(rect(1));
      await vi.advanceTimersByTimeAsync(800);
      calls[0]!.reject(new ApiError(409, 'revision_conflict', 'stale', { currentRevision: 5 }));
      await settle();
      expect(controller.getSnapshot().status).toBe('conflict');
      await vi.advanceTimersByTimeAsync(60_000);
      expect(calls).toHaveLength(1); // no automatic retries

      doc.add(rect(2)); // edits are still tracked
      void controller.keepMine();
      expect(calls).toHaveLength(2);
      expect(calls[1]!.request.baseRevision).toBe(5);
      calls[1]!.resolve(6);
      await settle();
      expect(controller.getSnapshot().status).toBe('saved');
      expect(controller.getRevision()).toBe(6);
    });

    it('reports a deleted board and stops saving', async () => {
      const { controller, calls } = setup();
      doc.add(rect(1));
      await vi.advanceTimersByTimeAsync(800);
      calls[0]!.reject(new ApiError(404, 'not_found', 'gone'));
      await settle();
      expect(controller.getSnapshot().status).toBe('deleted');
      doc.add(rect(2));
      await vi.advanceTimersByTimeAsync(60_000);
      expect(calls).toHaveLength(1);
    });

    it('treats rejected documents as permanent and offers a manual retry', async () => {
      const { controller, calls } = setup();
      doc.add(rect(1));
      await vi.advanceTimersByTimeAsync(800);
      calls[0]!.reject(new ApiError(422, 'invalid_document', 'bad'));
      await settle();
      expect(controller.getSnapshot()).toMatchObject({ status: 'failed', message: 'bad' });
      await vi.advanceTimersByTimeAsync(60_000);
      expect(calls).toHaveLength(1);
      void controller.retryNow();
      expect(calls).toHaveLength(2);
    });
  });

  describe('lifecycle', () => {
    it('stop() makes one last save of unsaved work and clears timers', async () => {
      const { controller, calls } = setup();
      doc.add(rect(1));
      controller.stop();
      expect(calls).toHaveLength(1);
      expect(vi.getTimerCount()).toBe(0);
      calls[0]!.resolve();
      await settle();
      expect(controller.getSnapshot().status).toBe('saved');
    });

    it('stop() on a clean document saves nothing and leaves no timers', () => {
      const { controller, calls } = setup();
      controller.stop();
      expect(calls).toHaveLength(0);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('does not retry or reschedule after stop', async () => {
      const { controller, calls } = setup();
      doc.add(rect(1));
      controller.stop();
      calls[0]!.reject(new NetworkError());
      await settle();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(calls).toHaveLength(1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('can be restarted (StrictMode) and keeps its revision', async () => {
      const { controller, calls } = setup();
      doc.add(rect(1));
      await vi.advanceTimersByTimeAsync(800);
      calls[0]!.resolve();
      await settle();
      controller.stop();
      controller.start();
      doc.add(rect(2));
      await vi.advanceTimersByTimeAsync(800);
      expect(calls[1]!.request.baseRevision).toBe(1);
    });

    it('flush() saves right away and resolves once everything is confirmed', async () => {
      const { controller, calls } = setup();
      doc.add(rect(1));
      const done = controller.flush();
      expect(calls).toHaveLength(1);
      calls[0]!.resolve();
      await done;
      expect(controller.getSnapshot().status).toBe('saved');
    });

    it('notifies subscribers of every status change', async () => {
      const { controller, calls } = setup();
      const seen: string[] = [];
      controller.subscribe(() => seen.push(controller.getSnapshot().status));
      doc.add(rect(1));
      await vi.advanceTimersByTimeAsync(800);
      calls[0]!.resolve();
      await settle();
      expect(seen).toEqual(['unsaved', 'saving', 'saved']);
    });
  });
});
