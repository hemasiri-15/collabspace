import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PaletteMenu } from '../components/PaletteMenu';
import { ThemeToggle } from '../components/ThemeToggle';
import { ThemeProvider, useTheme } from './ThemeContext';

beforeEach(() => {
  localStorage.clear();
  document.documentElement.dataset.theme = 'dark';
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function Probe() {
  const { theme, palette } = useTheme();
  return <output aria-label="state">{`${theme}|${palette}`}</output>;
}
const state = () => screen.getByLabelText('state').textContent;

function renderApp() {
  return render(
    <ThemeProvider>
      <Probe />
      <ThemeToggle />
      <PaletteMenu />
    </ThemeProvider>,
  );
}

describe('theme: default and persistence', () => {
  it('is dark with the classic palette when nothing has been saved, and saves nothing by itself', () => {
    renderApp();
    expect(state()).toBe('dark|default');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('collabspace.theme')).toBeNull();
    expect(localStorage.getItem('collabspace.palette')).toBeNull();
  });

  it('stays dark even when the operating system prefers light (dark-first product contract)', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((q: string) => ({
        matches: q.includes('light'),
        media: q,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    renderApp();
    expect(state()).toBe('dark|default');
  });

  it('restores a saved theme and palette after a reload', async () => {
    const first = renderApp();
    await userEvent.click(screen.getByRole('button', { name: /switch to light theme/i }));
    await userEvent.click(screen.getByRole('button', { name: /colour palette/i }));
    await userEvent.click(screen.getByRole('radio', { name: /mint/i }));
    expect(localStorage.getItem('collabspace.theme')).toBe('light');
    expect(localStorage.getItem('collabspace.palette')).toBe('mint');
    first.unmount();

    document.documentElement.dataset.theme = 'dark'; // a fresh page before the app starts
    renderApp();
    expect(state()).toBe('light|mint');
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it.each([
    ['theme', 'collabspace.theme', 'purple', 'dark|default'],
    ['palette', 'collabspace.palette', 'neon', 'dark|default'],
  ])('ignores a corrupt saved %s', (_n, key, value, expected) => {
    localStorage.setItem(key, value);
    renderApp();
    expect(state()).toBe(expected);
  });

  it('keeps working when storage is unavailable', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    renderApp();
    expect(state()).toBe('dark|default');
    await userEvent.click(screen.getByRole('button', { name: /switch to light theme/i }));
    expect(state()).toBe('light|default');
  });

  it('theme and palette are independent: changing one never changes the other', async () => {
    renderApp();
    await userEvent.click(screen.getByRole('button', { name: /colour palette/i }));
    await userEvent.click(screen.getByRole('radio', { name: /lavender/i }));
    expect(state()).toBe('dark|lavender');
    await userEvent.click(screen.getByRole('button', { name: /switch to light theme/i }));
    expect(state()).toBe('light|lavender');
    await userEvent.click(screen.getByRole('button', { name: /switch to dark theme/i }));
    expect(state()).toBe('dark|lavender');
  });
});

describe('theme: no flash before React starts (index.html pre-paint script)', () => {
  const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!;
  const run = () => new Function(script)();

  it('ships dark in the markup, so the first paint is dark with no script at all', () => {
    expect(html).toMatch(/<html[^>]*data-theme="dark"/);
  });

  it('applies a saved light theme synchronously', () => {
    localStorage.setItem('collabspace.theme', 'light');
    run();
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('leaves dark when nothing or garbage is saved, and survives blocked storage', () => {
    run();
    expect(document.documentElement.dataset.theme).toBe('dark');
    localStorage.setItem('collabspace.theme', 'hotpink');
    run();
    expect(document.documentElement.dataset.theme).toBe('dark');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(run).not.toThrow();
  });

  it('paints the right background before any stylesheet loads, matching the --bg tokens', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/global.css'), 'utf8');
    const token = (block: string) =>
      new RegExp(`${block}\\s*\\{[^}]*?--bg:\\s*(#[0-9a-f]{6})`, 'i').exec(css)![1]!.toLowerCase();
    const inline = /<style>([\s\S]*?)<\/style>/.exec(html)![1]!;
    const dark = /html\s*\{\s*background:\s*(#[0-9a-f]{6})/i.exec(inline)![1]!.toLowerCase();
    const light = /html\[data-theme='light'\]\s*\{\s*background:\s*(#[0-9a-f]{6})/i
      .exec(inline)![1]!
      .toLowerCase();
    expect(dark).toBe(token(':root'));
    expect(light).toBe(token(":root\\[data-theme='light'\\]"));
  });

  it('the script and the provider agree on the storage key', () => {
    expect(script).toContain("'collabspace.theme'");
  });
});

describe('palette menu: keyboard operation', () => {
  it('opens from the keyboard, moves between palettes with the arrow keys, and Escape returns focus', async () => {
    renderApp();
    const trigger = screen.getByRole('button', { name: 'Colour palette: Classic' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    // focus lands on the current choice, which is visibly and programmatically selected
    const classic = screen.getByRole('radio', { name: /classic/i });
    expect(classic).toBeChecked();
    expect(classic).toHaveFocus();

    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('radio', { name: /lavender/i })).toBeChecked();
    expect(screen.getByRole('radio', { name: /lavender/i })).toHaveFocus();
    expect(state()).toBe('dark|lavender');
    expect(trigger).toHaveAccessibleName('Colour palette: Lavender');

    await userEvent.keyboard('{Escape}');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });

  it('is a labelled group of fifteen options and says what a palette affects', async () => {
    renderApp();
    await userEvent.click(screen.getByRole('button', { name: /colour palette/i }));
    const group = screen.getByRole('group', { name: 'Colour palette' });
    expect(group).toBeInTheDocument();
    expect(screen.getAllByRole('radio').map((r) => r.closest('label')!.textContent)).toEqual([
      'Classic',
      'Lavender',
      'Powder blue',
      'Blush pink',
      'Mint',
      'Peach',
      'Warm neutral',
      'Midnight Studio',
      'Violet Aurora',
      'Oceanic',
      'Warm Editorial',
      'Minimal Monochrome',
      'Soft Pastel',
      'Sunset',
      'Botanical',
    ]);
    expect(
      screen.getByText(/applies to new objects\. existing objects keep their colours/i),
    ).toBeVisible();
  });

  it('closes on an outside click without changing the choice', async () => {
    renderApp();
    await userEvent.click(screen.getByRole('button', { name: /colour palette/i }));
    await userEvent.click(document.body);
    expect(screen.queryByRole('group', { name: 'Colour palette' })).toBeNull();
    expect(state()).toBe('dark|default');
  });
});
