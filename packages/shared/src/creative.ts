import { z } from 'zod';
import { CATEGORY_IDS, objectCount, parseTemplate, type Template } from './templates';

/**
 * Contract for a FUTURE creative-AI service. Nothing implements it: there is no endpoint, provider
 * or key in this repository. It exists so that when a service is added, its output has exactly one
 * way into the app: through the same validation as a shipped template.
 *
 * The service (server side only, keys never in the browser) receives a brief and returns a proposal.
 * A proposal is untrusted data. `validateProposal` rejects anything that is not a valid template,
 * and the client then creates a project from it the same way it does for any template.
 */

export const BRIEF_SCHEMA_VERSION = 1;

export const creativeBriefSchema = z
  .object({
    schemaVersion: z.literal(BRIEF_SCHEMA_VERSION),
    prompt: z.string().trim().min(1).max(500),
    category: z.enum(CATEGORY_IDS).optional(),
    /** Prefer adapting a known template: the service may be given its id to restyle or refill. */
    baseTemplateId: z.string().max(64).optional(),
  })
  .strict();
export type CreativeBrief = z.infer<typeof creativeBriefSchema>;

export const PROPOSAL_LIMITS = { maxObjects: 300, maxBytes: 512 * 1024 } as const;

export type ProposalResult = { ok: true; template: Template } | { ok: false; message: string };

/** Validates an untrusted model output. Never repairs: invalid output is rejected as it is. */
export function validateProposal(raw: unknown): ProposalResult {
  let size: number;
  try {
    size = JSON.stringify(raw)?.length ?? Infinity;
  } catch {
    return { ok: false, message: 'Proposal is not plain JSON.' };
  }
  if (size > PROPOSAL_LIMITS.maxBytes) return { ok: false, message: 'Proposal is too large.' };
  const parsed = parseTemplate(raw);
  if (!parsed.ok) return { ok: false, message: parsed.message };
  const t = parsed.template;
  if (objectCount(t) > PROPOSAL_LIMITS.maxObjects)
    return { ok: false, message: 'Proposal has too many objects.' };
  if (t.assets.length > 0)
    return { ok: false, message: 'Generated proposals cannot reference assets yet.' };
  return { ok: true, template: t };
}

/** The shape a future provider adapter implements. Not wired to anything. */
export interface CreativeService {
  propose(brief: CreativeBrief, signal?: AbortSignal): Promise<unknown>;
}
