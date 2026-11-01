import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup, configure } from '@testing-library/react';

afterEach(cleanup);

// Every failed query (`findBy*`/`waitFor` retry on each DOM change until they succeed) normally
// builds its error by serialising the whole document. The dashboard has thousands of SVG nodes, so
// each retry blocked the main thread for tens of milliseconds, which delayed the very timers
// (debounce, fetches) the test was waiting for and made slow runs time out. The message still names
// the query and the role/text that was missing; set RTL_DUMP_DOM=1 to get the full DOM dump back
// when debugging a failure.
if (!process.env.RTL_DUMP_DOM) {
  configure({
    getElementError: (message) => {
      const error = new Error(message ?? '');
      error.name = 'TestingLibraryElementError';
      return error;
    },
  });
}

// jsdom has no canvas implementation. Return null so drawing code takes its "no context" path.
vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null);

// jsdom lacks <dialog>.showModal()/close(). Minimal stand-ins so dialog contents become visible and
// `close` events fire. Escape-to-close is native browser behaviour and is verified in a real browser.
if (typeof HTMLDialogElement !== 'undefined') {
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}
