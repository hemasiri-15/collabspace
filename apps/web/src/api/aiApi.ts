import {
  aiStatusSchema,
  boardActionResponseSchema,
  designResponseSchema,
  generateResponseSchema,
  writingResponseSchema,
  type AiStatus,
  type BoardActionRequest,
  type BoardActionResponse,
  type DesignRequest,
  type DesignResponse,
  type GenerateRequest,
  type GenerateResponse,
  type WritingRequest,
  type WritingResponse,
} from '@collabspace/shared';
import { createRequester } from './boardsApi';

/** What the UI needs from the AI service. Components depend on this, never on fetch. */
export interface AiApi {
  status(signal?: AbortSignal): Promise<AiStatus>;
  /** The proposal is UNTRUSTED: callers must run `validateProposal` before using it. */
  generate(request: GenerateRequest, signal?: AbortSignal): Promise<GenerateResponse>;
  writing(request: WritingRequest, signal?: AbortSignal): Promise<WritingResponse>;
  design(request: DesignRequest, signal?: AbortSignal): Promise<DesignResponse>;
  /** Summarize / group / chart board text. The reply is validated here and again before use. */
  boardAction(request: BoardActionRequest, signal?: AbortSignal): Promise<BoardActionResponse>;
}

/** The server's own provider timeout is shorter; this is only a backstop for a hung connection. */
const AI_CLIENT_TIMEOUT_MS = 120_000;

export function createHttpAiApi(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
  baseUrl = '',
): AiApi {
  const request = createRequester(fetchImpl, baseUrl, AI_CLIENT_TIMEOUT_MS);
  return {
    status: (signal) => request('GET', '/ai/status', aiStatusSchema, { signal }),
    generate: (body, signal) =>
      request('POST', '/ai/generate', generateResponseSchema, { body, signal }),
    writing: (body, signal) =>
      request('POST', '/ai/writing', writingResponseSchema, { body, signal }),
    design: (body, signal) => request('POST', '/ai/design', designResponseSchema, { body, signal }),
    boardAction: (body, signal) =>
      request('POST', '/ai/board-action', boardActionResponseSchema, { body, signal }),
  };
}
