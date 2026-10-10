import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(cleanup);

// jsdom has no canvas implementation. Return null so drawing code takes its "no context" path.
vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null);
