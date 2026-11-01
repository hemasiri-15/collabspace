import { z } from 'zod';
import { creativeBriefSchema } from './creative';
import { LIMITS } from './objects';

/**
 * Stage 8: wire contracts for the AI Creative Copilot.
 *
 * Everything the model returns is untrusted. Responses cross the network as plain JSON that is
 * validated here (and again on the client), and nothing in this file ever executes or applies
 * anything: a result is always a PROPOSAL the user must accept.
 */

export const AI_LIMITS = {
  /** Selected text sent for rewriting. */
  maxTextChars: 2_000,
  /** Free-text instruction accompanying a request. */
  maxInstructionChars: 200,
  /** Objects summarised for a design review (the rest is ignored by the client). */
  maxDesignObjects: 60,
  /** Characters of an object's text sent for a design review. */
  maxObjectTextChars: 120,
  maxSuggestions: 4,
  maxChangesPerSuggestion: 30,
} as const;

export const AI_PROVIDERS = ['none', 'openai', 'gemini'] as const;
export type AiProviderName = (typeof AI_PROVIDERS)[number];

/** What the browser may learn about AI: availability and limits, never credentials. */
export const aiStatusSchema = z.object({
  enabled: z.boolean(),
  provider: z.enum(AI_PROVIDERS),
  model: z.string().max(100).optional(),
  /** Why AI is off, in a form the UI can show. */
  reason: z.enum(['disabled', 'missing_key']).optional(),
  capabilities: z.object({
    generate: z.boolean(),
    writing: z.boolean(),
    design: z.boolean(),
    /** Summarize / group / flowchart actions on board items. */
    boardActions: z.boolean().default(false),
    /** There is no image provider; this is always false rather than faked. */
    images: z.literal(false),
  }),
  limits: z.object({
    maxPromptChars: z.number().int(),
    maxTextChars: z.number().int(),
    requestsPerMinute: z.number().int(),
  }),
});
export type AiStatus = z.infer<typeof aiStatusSchema>;

/** Token usage as reported by the provider. Absent fields are unknown, never guessed. */
export const aiUsageSchema = z.object({
  inputTokens: z.number().int().nonnegative().optional(),
  outputTokens: z.number().int().nonnegative().optional(),
  totalTokens: z.number().int().nonnegative().optional(),
  /** Only present when an operator configured per-token rates AND the provider reported tokens. */
  estimatedCostUsd: z.number().nonnegative().optional(),
});
export type AiUsage = z.infer<typeof aiUsageSchema>;

export const EDITOR_CHOICES = ['whiteboard', 'design', 'presentation'] as const;

// ---------------------------------------------------------------- prompt to project

export const generateRequestSchema = z
  .object({
    brief: creativeBriefSchema,
    /** Which editor the result should open in. When omitted the model chooses among the three. */
    editor: z.enum(EDITOR_CHOICES).optional(),
  })
  .strict();
export type GenerateRequest = z.infer<typeof generateRequestSchema>;

/** `proposal` is a template (re-validated with `validateProposal` by both server and client). */
export const generateResponseSchema = z.object({
  proposal: z.unknown(),
  usage: aiUsageSchema.optional(),
});
export type GenerateResponse = z.infer<typeof generateResponseSchema>;

// ---------------------------------------------------------------- writing tools

export const WRITING_OPERATIONS = [
  'rewrite',
  'fix',
  'tone',
  'shorten',
  'expand',
  'headline',
] as const;
export type WritingOperation = (typeof WRITING_OPERATIONS)[number];
export const WRITING_TONES = [
  'professional',
  'friendly',
  'confident',
  'playful',
  'formal',
] as const;

export const WRITING_LABELS: Record<WritingOperation, string> = {
  rewrite: 'Rewrite',
  fix: 'Fix grammar and clarity',
  tone: 'Change tone',
  shorten: 'Shorten',
  expand: 'Expand',
  headline: 'Suggest a headline',
};

export const writingRequestSchema = z
  .object({
    operation: z.enum(WRITING_OPERATIONS),
    text: z.string().trim().min(1).max(AI_LIMITS.maxTextChars),
    tone: z.enum(WRITING_TONES).optional(),
    instruction: z.string().trim().max(AI_LIMITS.maxInstructionChars).optional(),
  })
  .strict()
  .superRefine((r, ctx) => {
    if (r.operation === 'tone' && !r.tone)
      ctx.addIssue({ code: 'custom', path: ['tone'], message: 'Choose a tone.' });
  });
export type WritingRequest = z.infer<typeof writingRequestSchema>;

export const writingResponseSchema = z.object({
  suggestion: z.string().min(1).max(LIMITS.maxTextLength),
  usage: aiUsageSchema.optional(),
});
export type WritingResponse = z.infer<typeof writingResponseSchema>;

// ---------------------------------------------------------------- design suggestions

const colourValue = z.string().regex(/^(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3}|auto|transparent)$/);

export const designObjectSummarySchema = z
  .object({
    id: z.string().min(1).max(64),
    type: z.enum([
      'rectangle',
      'ellipse',
      'line',
      'arrow',
      'freehand',
      'text',
      'sticky',
      'image',
      'projectRef',
    ]),
    x: z.number().finite(),
    y: z.number().finite(),
    width: z.number().finite().optional(),
    height: z.number().finite().optional(),
    fill: z.string().max(32).optional(),
    stroke: z.string().max(32).optional(),
    color: z.string().max(32).optional(),
    fontSize: z.number().finite().optional(),
    text: z.string().max(AI_LIMITS.maxObjectTextChars).optional(),
  })
  .strict();
export type DesignObjectSummary = z.infer<typeof designObjectSummarySchema>;

export const designRequestSchema = z
  .object({
    kind: z.enum(EDITOR_CHOICES),
    page: z
      .object({
        width: z.number().int().min(1).max(20_000),
        height: z.number().int().min(1).max(20_000),
        background: z.string().max(16),
      })
      .strict()
      .optional(),
    objects: z.array(designObjectSummarySchema).min(1).max(AI_LIMITS.maxDesignObjects),
    goal: z.string().trim().max(AI_LIMITS.maxInstructionChars).optional(),
  })
  .strict();
export type DesignRequest = z.infer<typeof designRequestSchema>;

/**
 * The only fields a suggestion may change. Geometry, colour and size: nothing that creates,
 * deletes, retypes or reparents an object, and no text (the writing tools cover text).
 */
export const designChangeSchema = z
  .object({
    x: z.number().finite().min(-LIMITS.maxCoordinate).max(LIMITS.maxCoordinate),
    y: z.number().finite().min(-LIMITS.maxCoordinate).max(LIMITS.maxCoordinate),
    width: z.number().finite().min(1).max(LIMITS.maxSize),
    height: z.number().finite().min(1).max(LIMITS.maxSize),
    fill: colourValue,
    stroke: colourValue,
    color: colourValue,
    fontSize: z.number().finite().min(6).max(512),
  })
  .partial()
  .strict()
  .refine((c) => Object.keys(c).length > 0, 'A change must set at least one field.');
export type DesignChange = z.infer<typeof designChangeSchema>;

export const designSuggestionSchema = z
  .object({
    title: z.string().trim().min(1).max(80),
    rationale: z.string().trim().min(1).max(300),
    changes: z
      .array(z.object({ objectId: z.string().min(1).max(64), set: designChangeSchema }).strict())
      .min(1)
      .max(AI_LIMITS.maxChangesPerSuggestion),
  })
  .strict();
export type DesignSuggestion = z.infer<typeof designSuggestionSchema>;

export const designResponseSchema = z.object({
  suggestions: z.array(designSuggestionSchema).max(AI_LIMITS.maxSuggestions),
  /** Things the model was asked about that the current document model cannot do. */
  unsupported: z.array(z.string().max(200)).max(5).default([]),
  usage: aiUsageSchema.optional(),
});
export type DesignResponse = z.infer<typeof designResponseSchema>;

// ---------------------------------------------------------------- usage summary

export const aiUsageSummarySchema = z.object({
  scope: z.literal('process'),
  note: z.string(),
  since: z.string(),
  requests: z.number().int(),
  outcomes: z.record(z.string(), z.number().int()),
  tokens: z.object({
    input: z.number().int(),
    output: z.number().int(),
    /** How many requests reported no token usage (their cost is unknown). */
    unreported: z.number().int(),
  }),
  estimatedCostUsd: z.number().nonnegative().nullable(),
  costNote: z.string(),
});
export type AiUsageSummary = z.infer<typeof aiUsageSummarySchema>;
