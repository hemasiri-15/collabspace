import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { buildThumb, generateCatalog } from '@collabspace/shared';
import { TemplatesApiProvider } from '../api/TemplatesApiContext';
import { FakeTemplatesApi } from '../testing/fakeTemplatesApi';
import { CatalogThumb } from './CatalogThumb';
import { CollectionStrip } from './CollectionStrip';
import { TemplateLibrary } from './TemplateLibrary';

function withApi(api: FakeTemplatesApi, ui: React.ReactNode) {
  return render(<TemplatesApiProvider api={api}>{ui}</TemplatesApiProvider>);
}

describe('CollectionStrip', () => {
  it('shows one collection and opens a template', async () => {
    const api = new FakeTemplatesApi();
    const onOpen = vi.fn();
    withApi(
      api,
      <CollectionStrip
        collection="cinematic-poster"
        blurb="Posters"
        onOpen={onOpen}
        opening={null}
      />,
    );
    const first = (await screen.findAllByRole('button', { name: /^Preview / }))[0]!;
    await userEvent.click(first);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(api.calls[0]).toMatchObject({ collection: 'cinematic-poster' });
  });

  it('shows only flagship templates when asked', async () => {
    const api = new FakeTemplatesApi();
    withApi(
      api,
      <CollectionStrip
        flagship
        title="Flagship templates"
        blurb="Best"
        onOpen={() => {}}
        opening={null}
      />,
    );
    await screen.findByRole('heading', { name: 'Flagship templates' });
    expect(api.calls[0]).toMatchObject({ flagship: true });
    const cards = await screen.findAllByRole('button', { name: /^Preview / });
    expect(cards.length).toBeGreaterThan(5);
  });

  it('renders nothing when the library fails to load', async () => {
    const api = new FakeTemplatesApi();
    api.offline = true;
    const { container } = withApi(
      api,
      <CollectionStrip collection="resume" blurb="x" onOpen={() => {}} opening={null} />,
    );
    await waitFor(() => expect(container.querySelector('.strip-skeleton')).toBeNull());
    expect(container.querySelector('section')).toBeNull();
  });
});

describe('TemplateLibrary flagship filter', () => {
  it('toggles the flagship chip and queries the server with it', async () => {
    const api = new FakeTemplatesApi();
    withApi(api, <TemplateLibrary externalQuery="" onOpen={() => {}} opening={null} />);
    const chip = await screen.findByRole('button', { name: 'Flagship only' });
    await userEvent.click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(api.calls.some((c) => c.flagship === true)).toBe(true));
  });
});

describe('CatalogThumb', () => {
  it('draws gradient and picture items from flagship templates', () => {
    const rec = generateCatalog().records.find(
      (r) => r.source === 'flagship' && r.collection === 'cinematic-poster',
    )!;
    const { container } = render(<CatalogThumb thumb={buildThumb(rec.template)} />);
    expect(container.querySelector('linearGradient, radialGradient')).not.toBeNull();
    expect(container.querySelector('image')).not.toBeNull();
    expect(container.innerHTML).not.toMatch(/<script|https?:\/\//);
  });
});
