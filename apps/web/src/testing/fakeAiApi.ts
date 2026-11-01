import type {
  AiStatus,
  BoardActionRequest,
  BoardActionResponse,
  DesignRequest,
  DesignResponse,
  GenerateRequest,
  GenerateResponse,
  WritingRequest,
  WritingResponse,
} from '@collabspace/shared';
import type { AiApi } from '../api/aiApi';

export const ENABLED_STATUS: AiStatus = {
  enabled: true,
  provider: 'openai',
  model: 'fake-model',
  capabilities: { generate: true, writing: true, design: true, boardActions: true, images: false },
  limits: { maxPromptChars: 500, maxTextChars: 2000, requestsPerMinute: 20 },
};
export const DISABLED_STATUS: AiStatus = {
  enabled: false,
  provider: 'none',
  reason: 'disabled',
  capabilities: {
    generate: false,
    writing: false,
    design: false,
    boardActions: false,
    images: false,
  },
  limits: { maxPromptChars: 500, maxTextChars: 2000, requestsPerMinute: 20 },
};

type Handler<Req, Res> = (req: Req, signal?: AbortSignal) => Promise<Res> | Res;

function abortable<T>(signal: AbortSignal | undefined, work: Promise<T>): Promise<T> {
  if (!signal) return work;
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('aborted', 'AbortError'));
    signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    work.then(resolve, reject);
  });
}

/** A scripted AI service for UI tests. Records calls; replies come from handlers you queue. */
export class FakeAiApi implements AiApi {
  statusValue: AiStatus = ENABLED_STATUS;
  statusError: Error | null = null;
  readonly calls = {
    generate: [] as GenerateRequest[],
    writing: [] as WritingRequest[],
    design: [] as DesignRequest[],
    boardAction: [] as BoardActionRequest[],
  };
  private generateQ: Array<Handler<GenerateRequest, GenerateResponse>> = [];
  private writingQ: Array<Handler<WritingRequest, WritingResponse>> = [];
  private designQ: Array<Handler<DesignRequest, DesignResponse>> = [];
  private boardQ: Array<Handler<BoardActionRequest, BoardActionResponse>> = [];

  static disabled(): FakeAiApi {
    const f = new FakeAiApi();
    f.statusValue = DISABLED_STATUS;
    return f;
  }

  onGenerate(h: Handler<GenerateRequest, GenerateResponse>) {
    this.generateQ.push(h);
    return this;
  }
  onWriting(h: Handler<WritingRequest, WritingResponse>) {
    this.writingQ.push(h);
    return this;
  }
  onDesign(h: Handler<DesignRequest, DesignResponse>) {
    this.designQ.push(h);
    return this;
  }

  onBoardAction(h: Handler<BoardActionRequest, BoardActionResponse>) {
    this.boardQ.push(h);
    return this;
  }

  async status(): Promise<AiStatus> {
    if (this.statusError) throw this.statusError;
    return this.statusValue;
  }
  generate(request: GenerateRequest, signal?: AbortSignal) {
    this.calls.generate.push(request);
    const h = this.generateQ.shift();
    if (!h) return Promise.reject(new Error('FakeAiApi: no generate reply queued'));
    return abortable(signal, Promise.resolve(h(request, signal)));
  }
  writing(request: WritingRequest, signal?: AbortSignal) {
    this.calls.writing.push(request);
    const h = this.writingQ.shift();
    if (!h) return Promise.reject(new Error('FakeAiApi: no writing reply queued'));
    return abortable(signal, Promise.resolve(h(request, signal)));
  }
  boardAction(request: BoardActionRequest, signal?: AbortSignal) {
    this.calls.boardAction.push(request);
    const h = this.boardQ.shift();
    if (!h) return Promise.reject(new Error('FakeAiApi: no boardAction reply queued'));
    return abortable(signal, Promise.resolve(h(request, signal)));
  }
  design(request: DesignRequest, signal?: AbortSignal) {
    this.calls.design.push(request);
    const h = this.designQ.shift();
    if (!h) return Promise.reject(new Error('FakeAiApi: no design reply queued'));
    return abortable(signal, Promise.resolve(h(request, signal)));
  }
}

/** A promise you resolve by hand, to hold a request "in flight". */
export function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
