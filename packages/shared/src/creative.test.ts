import { describe, expect, it } from 'vitest';
import { creativeBriefSchema, PROPOSAL_LIMITS, validateProposal } from './creative';

const good = () => ({
  schemaVersion: 1,
  id: 'generated-plan',
  version: 1,
  title: 'Generated plan',
  description: 'A proposal.',
  category: 'whiteboard',
  tags: [],
  theme: { background: '#ffffff', ink: '#111111', accent: '#3366ff' },
  content: {
    editor: 'whiteboard',
    objects: [
      {
        type: 'rectangle',
        x: 0,
        y: 0,
        width: 50,
        height: 50,
        fill: 'transparent',
        stroke: 'auto',
        strokeWidth: 2,
      },
    ],
  },
  assets: [],
  license: { kind: 'original' },
});

describe('creative brief and proposal contract', () => {
  it('accepts a bounded brief and rejects empty, oversized or unknown fields', () => {
    expect(
      creativeBriefSchema.safeParse({ schemaVersion: 1, prompt: 'a retro board' }).success,
    ).toBe(true);
    expect(creativeBriefSchema.safeParse({ schemaVersion: 1, prompt: '  ' }).success).toBe(false);
    expect(
      creativeBriefSchema.safeParse({ schemaVersion: 1, prompt: 'x'.repeat(501) }).success,
    ).toBe(false);
    expect(
      creativeBriefSchema.safeParse({ schemaVersion: 1, prompt: 'x', apiKey: 'k' }).success,
    ).toBe(false);
  });

  it('accepts a proposal only when it is a valid template', () => {
    expect(validateProposal(good()).ok).toBe(true);
  });

  it('rejects malformed, unversioned and non-JSON model output without repairing it', () => {
    expect(validateProposal('not an object').ok).toBe(false);
    expect(validateProposal({ ...good(), schemaVersion: 2 }).ok).toBe(false);
    expect(validateProposal({ ...good(), title: '' }).ok).toBe(false);
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(validateProposal(cyclic)).toEqual({ ok: false, message: 'Proposal is not plain JSON.' });
  });

  it('rejects objects that carry identity or break the board schema', () => {
    const bad = good();
    (bad.content.objects[0] as Record<string, unknown>).id = 'x';
    expect(validateProposal(bad).ok).toBe(false);
    const broken = good();
    (broken.content.objects[0] as Record<string, unknown>).width = -5;
    expect(validateProposal(broken).ok).toBe(false);
  });

  it('enforces size limits and refuses asset references', () => {
    const many = good();
    many.content.objects = Array.from({ length: PROPOSAL_LIMITS.maxObjects + 1 }, () => ({
      ...good().content.objects[0]!,
    }));
    expect(validateProposal(many)).toMatchObject({ ok: false });
    const withAsset = {
      ...good(),
      assets: [{ id: 'a', kind: 'image', src: 'x.png', license: 'original' }],
    };
    expect(validateProposal(withAsset).ok).toBe(false);
  });
});
