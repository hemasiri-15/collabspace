import { render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';

// Regression guard for the flaky project-search test: failed queries must stay cheap.
describe('test setup', () => {
  it('does not serialise the whole DOM into failed-query errors', () => {
    render(createElement('main', null, createElement('p', null, 'x'.repeat(200))));
    let message = '';
    try {
      screen.getByText('not here');
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toMatch(/unable to find an element with the text: not here/i);
    expect(message).not.toContain('<body');
    expect(message).not.toContain('xxxxxxxxxx');
  });
});
