import { Link } from 'react-router-dom';
import { BLANK_BOARD, SAMPLE_BOARDS } from '../board/sampleBoards';
import { BoardThumbnail } from './BoardThumbnail';
import { BrandMark } from './BrandMark';
import { ThemeToggle } from './ThemeToggle';
import { icons } from './icons';

export function Dashboard() {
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
          <h1>Boards</h1>
          <p className="muted">
            Open a sample to explore the canvas, or start from a blank board. Boards open locally in
            this browser; accounts, saving and sharing come with the backend.
          </p>
        </section>

        <ul className="board-grid">
          <li>
            <Link to={`/board/${BLANK_BOARD.id}`} className="card card-new">
              <span className="card-new-icon">{icons.plus}</span>
              <span className="card-title">New blank board</span>
              <span className="muted small">Start with an empty canvas</span>
            </Link>
          </li>
          {SAMPLE_BOARDS.map((board) => (
            <li key={board.id}>
              <Link to={`/board/${board.id}`} className="card">
                <BoardThumbnail board={board} />
                <span className="card-body">
                  <span className="card-title">{board.title}</span>
                  <span className="muted small">{board.description}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
