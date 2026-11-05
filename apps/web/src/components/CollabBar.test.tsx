import type {
  CollabSnapshot,
  Connection,
  SyncState,
} from '@collabspace/collaboration';
import { describe, expect, it } from 'vitest';
import { describeStatus } from './CollabBar';

function snapshot(connection: Connection, sync: SyncState): CollabSnapshot {
  return {
    connection,
    sync,
    you: null,
    participants: [],
    title: null,
    message: null,
  };
}

describe('describeStatus', () => {
  it('shows the connecting state', () => {
    expect(describeStatus(snapshot('connecting', 'saved'))).toEqual({
      label: 'Connecting…',
      tone: 'pending',
    });
  });

  it('shows reconnecting states', () => {
    expect(describeStatus(snapshot('reconnecting', 'pending'))).toEqual({
      label: 'Reconnecting · edits waiting',
      tone: 'bad',
    });

    expect(describeStatus(snapshot('reconnecting', 'saved'))).toEqual({
      label: 'Reconnecting…',
      tone: 'bad',
    });
  });

  it('shows offline states', () => {
    expect(describeStatus(snapshot('offline', 'pending'))).toEqual({
      label: 'Offline · edits waiting',
      tone: 'bad',
    });

    expect(describeStatus(snapshot('offline', 'saved'))).toEqual({
      label: 'Offline · retrying',
      tone: 'bad',
    });
  });

  it('shows access and board errors', () => {
    expect(describeStatus(snapshot('denied', 'saved'))).toEqual({
      label: 'No access',
      tone: 'bad',
    });

    expect(describeStatus(snapshot('not-found', 'saved'))).toEqual({
      label: 'Board deleted',
      tone: 'bad',
    });

    expect(describeStatus(snapshot('deleted', 'saved'))).toEqual({
      label: 'Board deleted',
      tone: 'bad',
    });

    expect(describeStatus(snapshot('error', 'saved'))).toEqual({
      label: 'Sync problem',
      tone: 'bad',
    });
  });

  it('shows connected save states', () => {
    expect(describeStatus(snapshot('connected', 'saved'))).toEqual({
      label: 'Saved',
      tone: 'ok',
    });

    expect(describeStatus(snapshot('connected', 'saving'))).toEqual({
      label: 'Saving…',
      tone: 'pending',
    });

    expect(describeStatus(snapshot('connected', 'pending'))).toEqual({
      label: 'Saving…',
      tone: 'pending',
    });

    expect(describeStatus(snapshot('connected', 'delayed'))).toEqual({
      label: "Server can't save yet · retrying",
      tone: 'bad',
    });
  });
});
