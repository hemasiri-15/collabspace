import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DOCUMENT_FORMAT } from '@collabspace/shared';
import { BoardDoc } from '@collabspace/collaboration';
import { bytesToBase64 } from '../api/base64';
import { useBoardsApi } from '../api/BoardsApiContext';
import { SAMPLE_BOARDS, type SampleBoard } from '../board/sampleBoards';
import { describeError, useBoards } from '../persistence/useBoards';
import { BoardCard } from './BoardCard';
import { BoardThumbnail } from './BoardThumbnail';
import { BrandMark } from './BrandMark';
import { ThemeToggle } from './ThemeToggle';
import { icons } from './icons';

export function Dashboard() {
  const api = useBoardsApi();
  const navigate = useNavigate();
  const { state, reload, loadMore, rename, remove } = useBoards();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const guarded = async (work: () => Promise<void>) => {
    setBusy(true);
    setNotice(null);
    try {
      await work();
    } catch (err) {
      setNotice(describeError(err));
    } finally {
      setBusy(false);
    }
  };

  const createBlank = () =>
    guarded(async () => {
      const board = await api.create({});
      navigate(`/board/${board.id}`);
    });

  /** Explicit seeding: builds the sample in memory and saves it as a real, editable board. */
  const createFromSample = (sample: SampleBoard) =>
    guarded(async () => {
      const board = await api.create({ title: sample.title, document: sampleDocument(sample) });
      navigate(`/board/${board.id}`);
    });

  const addAllSamples = () =>
    guarded(async () => {
      for (const sample of SAMPLE_BOARDS) {
        await api.create({ title: sample.title, document: sampleDocument(sample) });
      }
      reload();
    });

  return (
    <div className="dashboard">
      <header className="dash-nav">
        <div className="brand">
          <BrandMark />
          <span className="brand-name">CollabSpace</span>
        </div>
        <ThemeToggle />
      </header>

      <main className="dash-main">
        <section className="dash-head">
          <div>
            <h1>Boards</h1>
            <p className="muted">
              Boards are saved to the server as you edit. Open one to keep working, or start a new
              one.
            </p>
          </div>
          <div className="dash-actions">
            <button type="button" className="btn" onClick={addAllSamples} disabled={busy}>
              Add sample boards
            </button>
            <button type="button" className="btn btn-primary" onClick={createBlank} disabled={busy}>
              {icons.plus} New board
            </button>
          </div>
        </section>

        {notice && (
          <div className="banner banner-error" role="alert">
            <span>{notice}</span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setNotice(null)}>
              Dismiss
            </button>
          </div>
        )}

        {state.status === 'loading' && (
          <p className="muted" role="status">
            Loading boards…
          </p>
        )}

        {state.status === 'error' && (
          <div className="banner banner-error" role="alert">
            <span>Could not load your boards. {state.message}</span>
            <button type="button" className="btn btn-sm" onClick={reload}>
              Retry
            </button>
          </div>
        )}

        {state.status === 'ready' && state.items.length === 0 && (
          <section className="empty-state" aria-labelledby="empty-title">
            <h2 id="empty-title">No boards yet</h2>
            <p className="muted">
              Create a blank board, or start from a sample. Samples are copied into your boards, so
              you can edit them freely.
            </p>
            <ul className="board-grid">
              {SAMPLE_BOARDS.map((sample) => (
                <li key={sample.id}>
                  <button
                    type="button"
                    className="card card-button"
                    onClick={() => createFromSample(sample)}
                    disabled={busy}
                  >
                    <BoardThumbnail board={sample} />
                    <span className="card-body">
                      <span className="card-title">{sample.title}</span>
                      <span className="muted small">{sample.description}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {state.status === 'ready' && state.items.length > 0 && (
          <>
            <ul className="board-grid">
              {state.items.map((board) => (
                <BoardCard key={board.id} board={board} onRename={rename} onDelete={remove} />
              ))}
            </ul>
            {state.nextCursor && (
              <div className="load-more">
                <button
                  type="button"
                  className="btn"
                  disabled={state.loadingMore}
                  onClick={() => loadMore().catch((e) => setNotice(describeError(e)))}
                >
                  {state.loadingMore ? 'Loading…' : 'Load more'}
                </button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

function sampleDocument(sample: SampleBoard) {
  const doc = new BoardDoc();
  sample.build(doc);
  const state = bytesToBase64(doc.encodeState());
  doc.destroy();
  return { format: DOCUMENT_FORMAT, state } as const;
}
