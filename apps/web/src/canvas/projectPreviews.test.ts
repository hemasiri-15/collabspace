import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  STALE_MS,
  clearProjectPreviews,
  configureProjectPreviews,
  getProjectPreview,
  onProjectPreview,
  refreshProjectPreviews,
  type LoadedProject,
} from './projectPreviews';

const project = (title: string): LoadedProject => ({
  title,
  kind: 'design',
  image: null,
  width: 100,
  height: 50,
});
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => {
  vi.useRealTimers();
  configureProjectPreviews(null);
  clearProjectPreviews();
});

describe('project previews', () => {
  it('does nothing until a loader is configured', () => {
    expect(getProjectPreview('abcdefgh')).toBeNull();
  });

  it('starts loading on first use, then becomes ready and notifies listeners once', async () => {
    const load = vi.fn(async () => project('Roadmap'));
    configureProjectPreviews(load);
    const seen = vi.fn();
    onProjectPreview(seen);
    expect(getProjectPreview('abcdefgh')?.status).toBe('loading');
    // Asking again while the first request is in flight must not start a second one.
    getProjectPreview('abcdefgh');
    await flush();
    expect(load).toHaveBeenCalledTimes(1);
    expect(getProjectPreview('abcdefgh')).toMatchObject({ status: 'ready', title: 'Roadmap' });
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('reports a project that no longer exists', async () => {
    configureProjectPreviews(async () => null);
    getProjectPreview('abcdefgh');
    await flush();
    expect(getProjectPreview('abcdefgh')?.status).toBe('missing');
  });

  it('shows an error on a failed first load but keeps the last good preview on a failed refresh', async () => {
    let fail = true;
    configureProjectPreviews(async () => {
      if (fail) throw new Error('offline');
      return project('Poster');
    });
    getProjectPreview('abcdefgh');
    await flush();
    expect(getProjectPreview('abcdefgh')?.status).toBe('error');
    fail = false;
    refreshProjectPreviews(['abcdefgh']);
    await flush();
    expect(getProjectPreview('abcdefgh')).toMatchObject({ status: 'ready', title: 'Poster' });
    fail = true;
    refreshProjectPreviews(['abcdefgh']);
    await flush();
    expect(getProjectPreview('abcdefgh')).toMatchObject({ status: 'ready', title: 'Poster' });
  });

  it('refreshes a stale preview when it is drawn again, and picks up the new title', async () => {
    let title = 'Old name';
    const load = vi.fn(async () => project(title));
    configureProjectPreviews(load);
    getProjectPreview('abcdefgh');
    await flush();
    vi.setSystemTime(Date.now() + STALE_MS + 1);
    title = 'New name';
    expect(getProjectPreview('abcdefgh')?.title).toBe('Old name'); // old picture stays up meanwhile
    await flush();
    expect(load).toHaveBeenCalledTimes(2);
    expect(getProjectPreview('abcdefgh')?.title).toBe('New name');
  });

  it('cancels in-flight loads when reconfigured, so a late answer cannot land', async () => {
    let release: (p: LoadedProject) => void = () => {};
    let signal: AbortSignal | undefined;
    configureProjectPreviews((_id, s) => {
      signal = s;
      return new Promise((r) => (release = r));
    });
    getProjectPreview('abcdefgh');
    configureProjectPreviews(null);
    expect(signal?.aborted).toBe(true);
    release(project('Late'));
    await flush();
    expect(getProjectPreview('abcdefgh')).toBeNull();
  });
});
