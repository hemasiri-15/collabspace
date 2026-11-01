import { describe, expect, it } from 'vitest';
import { wrapLines } from './text';

// Fixed-width font: every character is 10 units wide.
const measure = (s: string) => s.length * 10;

describe('wrapLines', () => {
  it('wraps at word boundaries', () => {
    expect(wrapLines(measure, 'aaa bbb ccc', 70)).toEqual(['aaa bbb', 'ccc']);
  });

  it('keeps explicit newlines and blank lines', () => {
    expect(wrapLines(measure, 'one\n\ntwo', 100)).toEqual(['one', '', 'two']);
  });

  it('breaks words longer than the line', () => {
    const lines = wrapLines(measure, 'abcdefghij', 40);
    expect(lines.join('')).toBe('abcdefghij');
    expect(lines.every((l) => measure(l) <= 40)).toBe(true);
  });

  it('returns a single empty line for empty text', () => {
    expect(wrapLines(measure, '', 100)).toEqual(['']);
  });
});
