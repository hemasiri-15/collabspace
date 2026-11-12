import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { LearnHome, LearnLesson, LearnTrace } from './Learn';
import { LEARN_KEY, loadProgress } from './progress';

function mount(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/learn" element={<LearnHome />} />
        <Route path="/learn/trace" element={<LearnTrace />} />
        <Route path="/learn/:lessonId" element={<LearnLesson />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => localStorage.clear());

describe('Learn', () => {
  it('says progress is local to this device and lists the lessons', () => {
    mount('/learn');
    expect(screen.getByRole('note')).toHaveTextContent(/this browser on this device only/i);
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThanOrEqual(7);
    expect(screen.getByLabelText('Your progress')).toHaveTextContent(/0 of \d+ steps done/);
    expect(screen.getByRole('link', { name: /Start: Confident lines/ })).toBeInTheDocument();
  });

  it('marking a step done saves progress, advances, and the home page offers to resume', async () => {
    const user = userEvent.setup();
    mount('/learn/lines');
    expect(screen.getByRole('heading', { name: 'Straight lines' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mark done and continue' }));
    expect(screen.getByRole('heading', { name: 'Parallel lines' })).toBeInTheDocument();
    expect(loadProgress().done.lines).toEqual(['straight']);
    expect(localStorage.getItem(LEARN_KEY)).toContain('straight');
  });

  it('a fresh mount of the home page shows the saved progress and a Continue link', () => {
    localStorage.setItem(
      LEARN_KEY,
      JSON.stringify({
        done: { lines: ['straight'] },
        last: { lessonId: 'lines', stepId: 'straight' },
        days: [],
      }),
    );
    mount('/learn');
    expect(screen.getByLabelText('Your progress')).toHaveTextContent(/1 of \d+ steps done/);
    const link = screen.getByRole('link', { name: /Continue: Confident lines/ });
    expect(link).toHaveAttribute('href', '/learn/lines?step=parallel');
  });

  it('the guide strength slider and tools are real controls; undo and clear start disabled', () => {
    mount('/learn/shapes');
    const tools = screen.getByRole('toolbar', { name: 'Drawing tools' });
    expect(within(tools).getByRole('slider', { name: 'Guide strength' })).toBeInTheDocument();
    expect(within(tools).getByRole('button', { name: 'Undo' })).toBeDisabled();
    expect(within(tools).getByRole('button', { name: 'Clear' })).toBeDisabled();
  });

  it('a free exercise has no guide slider', () => {
    mount('/learn/rhythm?step=free');
    expect(screen.getByRole('heading', { name: 'Free flow' })).toBeInTheDocument();
    expect(screen.queryByRole('slider')).toBeNull();
  });

  it('unknown lessons say so', () => {
    mount('/learn/nothing');
    expect(screen.getByRole('heading', { name: 'Lesson not found' })).toBeInTheDocument();
  });

  it('the tracing page explains the artwork is only an underlay', () => {
    mount('/learn/trace');
    expect(screen.getByText(/never saved or exported/)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Artwork' })).toBeInTheDocument();
  });
});
