import { describe, expect, it } from 'vitest';
import { formatRelative } from './formatTime';

const now = Date.parse('2026-10-10T12:00:00Z');
const ago = (s: number) => new Date(now - s * 1000).toISOString();

describe('formatRelative', () => {
  it.each([
    [10, 'just now'],
    [60, '1 minute ago'],
    [5 * 60, '5 minutes ago'],
    [3 * 3600, '3 hours ago'],
    [24 * 3600, 'yesterday'],
    [3 * 24 * 3600, '3 days ago'],
    [90 * 24 * 3600, '3 months ago'],
  ])('%s seconds ago -> %s', (s, text) => {
    expect(formatRelative(ago(s), now)).toBe(text);
  });
  it('tolerates garbage', () => expect(formatRelative('nope', now)).toBe(''));
});
