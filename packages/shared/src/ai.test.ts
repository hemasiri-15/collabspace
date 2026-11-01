import { describe, expect, it } from 'vitest';
import {
  AI_LIMITS,
  aiStatusSchema,
  designChangeSchema,
  designRequestSchema,
  designSuggestionSchema,
  generateRequestSchema,
  writingRequestSchema,
} from './ai';

describe('writing request', () => {
  it('accepts a valid request and requires a tone for tone changes', () => {
    expect(writingRequestSchema.safeParse({ operation: 'fix', text: ' hi ' }).data?.text).toBe(
      'hi',
    );
    expect(writingRequestSchema.safeParse({ operation: 'tone', text: 'x' }).success).toBe(false);
    expect(
      writingRequestSchema.safeParse({ operation: 'tone', tone: 'playful', text: 'x' }).success,
    ).toBe(true);
  });
  it('rejects unknown fields, empty and oversized text', () => {
    expect(
      writingRequestSchema.safeParse({ operation: 'fix', text: 'x', model: 'm' }).success,
    ).toBe(false);
    expect(writingRequestSchema.safeParse({ operation: 'fix', text: '  ' }).success).toBe(false);
    expect(
      writingRequestSchema.safeParse({
        operation: 'fix',
        text: 'x'.repeat(AI_LIMITS.maxTextChars + 1),
      }).success,
    ).toBe(false);
  });
});

describe('generate request', () => {
  it('reuses the brief schema and stays strict', () => {
    const brief = { schemaVersion: 1, prompt: 'a poster' };
    expect(generateRequestSchema.safeParse({ brief }).success).toBe(true);
    expect(generateRequestSchema.safeParse({ brief, editor: 'website' }).success).toBe(false);
    expect(generateRequestSchema.safeParse({ brief, x: 1 }).success).toBe(false);
  });
});

describe('design contracts', () => {
  it('only allows whitelisted, bounded fields, and at least one', () => {
    expect(designChangeSchema.safeParse({ fontSize: 40 }).success).toBe(true);
    expect(designChangeSchema.safeParse({}).success).toBe(false);
    expect(designChangeSchema.safeParse({ text: 'x' }).success).toBe(false);
    expect(designChangeSchema.safeParse({ type: 'ellipse' }).success).toBe(false);
    expect(designChangeSchema.safeParse({ fontSize: 2 }).success).toBe(false);
    expect(designChangeSchema.safeParse({ width: 0 }).success).toBe(false);
    expect(designChangeSchema.safeParse({ x: Number.NaN }).success).toBe(false);
    expect(designChangeSchema.safeParse({ fill: 'url(x)' }).success).toBe(false);
    expect(designChangeSchema.safeParse({ fill: '#abc' }).success).toBe(true);
    expect(designChangeSchema.safeParse({ stroke: 'auto' }).success).toBe(true);
  });
  it('bounds suggestions and requests', () => {
    const change = { objectId: 'a', set: { x: 1 } };
    const ok = { title: 't', rationale: 'r', changes: [change] };
    expect(designSuggestionSchema.safeParse(ok).success).toBe(true);
    expect(designSuggestionSchema.safeParse({ ...ok, changes: [] }).success).toBe(false);
    expect(designSuggestionSchema.safeParse({ ...ok, extra: 1 }).success).toBe(false);
    const obj = { id: 'a', type: 'text', x: 0, y: 0 };
    expect(designRequestSchema.safeParse({ kind: 'design', objects: [obj] }).success).toBe(true);
    expect(designRequestSchema.safeParse({ kind: 'design', objects: [] }).success).toBe(false);
    expect(designRequestSchema.safeParse({ kind: 'document', objects: [obj] }).success).toBe(false);
  });
});

describe('status', () => {
  it('can never claim image generation', () => {
    const base = {
      enabled: true,
      provider: 'openai',
      capabilities: { generate: true, writing: true, design: true, images: true },
      limits: { maxPromptChars: 1, maxTextChars: 1, requestsPerMinute: 1 },
    };
    expect(aiStatusSchema.safeParse(base).success).toBe(false);
    expect(
      aiStatusSchema.safeParse({ ...base, capabilities: { ...base.capabilities, images: false } })
        .success,
    ).toBe(true);
  });
});
