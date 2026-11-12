import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, describe, expect, it } from 'vitest';
import { VideoWorkspace } from './VideoWorkspace';

beforeAll(() => {
  URL.createObjectURL = () => 'blob:test';
  URL.revokeObjectURL = () => {};
});

const mount = () =>
  render(
    <MemoryRouter>
      <VideoWorkspace />
    </MemoryRouter>,
  );

describe('Video workspace', () => {
  it('says plainly that it does not render or export and keeps files in the tab', () => {
    mount();
    expect(screen.getByRole('note')).toHaveTextContent(/not.*render or export/i);
    expect(screen.getByRole('note')).toHaveTextContent(/nothing is uploaded or saved/i);
    expect(screen.getByText(/Not available: rendering, MP4\/WebM export/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /export|render/i })).toBeNull();
  });

  it('adds an image to the library and timeline, edits it, and removes it', async () => {
    const user = userEvent.setup();
    mount();
    const file = new File(['x'], 'cat.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Add media files'), file);
    await user.click(await screen.findByRole('button', { name: 'Add cat.png to timeline' }));
    const clip = within(screen.getByRole('group', { name: 'Video track' })).getByRole('button', {
      name: 'cat.png',
    });
    await user.click(clip);
    const len = screen.getByLabelText('Clip length in milliseconds');
    expect(len).toHaveValue(3000);
    expect(screen.getByText(/0:00.0 \/ 0:03.0/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete clip' }));
    expect(
      within(screen.getByRole('group', { name: 'Video track' })).queryByRole('button', {
        name: 'cat.png',
      }),
    ).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Remove cat.png' }));
    await waitFor(() => expect(screen.getByText(/No media yet/)).toBeInTheDocument());
  });

  it('skips files that are not images, video or audio, and says so', async () => {
    const user = userEvent.setup({ applyAccept: false });
    mount();
    await user.upload(
      screen.getByLabelText('Add media files'),
      new File(['x'], 'notes.txt', { type: 'text/plain' }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(/skipped/);
  });
});
