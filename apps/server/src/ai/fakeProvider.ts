import { AiProviderError, type TextProvider, type TextRequest, type TextResult } from './provider';

/** A scripted provider for tests. Records every request; replies come from a queue or a function. */
export class FakeProvider implements TextProvider {
  readonly name = 'fake';
  readonly model = 'fake-model';
  readonly requests: TextRequest[] = [];
  private queue: Array<string | AiProviderError | ((r: TextRequest) => Promise<TextResult>)> = [];
  usage: TextResult['usage'] = { inputTokens: 100, outputTokens: 50, totalTokens: 150 };

  reply(...items: Array<string | object | AiProviderError>): this {
    for (const i of items)
      this.queue.push(
        typeof i === 'string' || i instanceof AiProviderError ? i : JSON.stringify(i),
      );
    return this;
  }
  replyWith(fn: (r: TextRequest) => Promise<TextResult>): this {
    this.queue.push(fn);
    return this;
  }

  async generateText(request: TextRequest): Promise<TextResult> {
    this.requests.push(request);
    const next = this.queue.shift();
    if (next === undefined) throw new Error('FakeProvider: no reply queued');
    if (typeof next === 'function') return next(request);
    if (next instanceof AiProviderError) throw next;
    return { text: next, model: this.model, usage: this.usage };
  }
}

/** Minimal valid model drafts, one per editor. */
export const theme = { background: '#ffffff', ink: '#111111', accent: '#0f766e' };
export const textObj = (text = 'Hello', over: object = {}) => ({
  type: 'text',
  x: 80,
  y: 80,
  width: 600,
  height: 80,
  text,
  fontSize: 48,
  color: 'auto',
  ...over,
});
export const rectObj = (over: object = {}) => ({
  type: 'rectangle',
  x: 0,
  y: 0,
  width: 400,
  height: 200,
  fill: '#0f766e',
  stroke: 'transparent',
  strokeWidth: 0,
  ...over,
});
export const designDraft = (over: object = {}) => ({
  title: 'Spring Sale',
  description: 'A bold poster for a spring sale.',
  category: 'poster',
  tags: ['Sale', 'spring'],
  editor: 'design',
  page: { width: 1080, height: 1350, label: 'Poster', background: '#fff7ed' },
  theme,
  objects: [rectObj(), textObj('SPRING SALE')],
  ...over,
});
export const deckDraft = (over: object = {}) => ({
  title: 'Quarterly review',
  description: 'A short deck for a quarterly review.',
  category: 'presentation',
  tags: ['review'],
  editor: 'presentation',
  theme,
  slides: [{ objects: [textObj('Q3 review')] }, { objects: [textObj('Highlights', { y: 200 })] }],
  ...over,
});
export const boardDraft = (over: object = {}) => ({
  title: 'Retro board',
  description: 'Columns for a team retrospective.',
  category: 'whiteboard',
  tags: [],
  editor: 'whiteboard',
  theme,
  objects: [textObj('Went well'), textObj('To improve', { x: 700 })],
  ...over,
});
