import { test, expect } from '@playwright/test';

test('dashboard loads and displays existing boards', async ({ page }) => {
  await page.route('**/api/v1/boards**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items: [
          {
            id: 'roadmap01',
            title: 'Quarterly Roadmap',
            kind: 'whiteboard',
            createdAt: '2026-11-05T09:00:00.000Z',
            updatedAt: '2026-11-05T09:00:00.000Z',
            revision: 1,
            objectCount: 5,
          },
        ],
        nextCursor: null,
      }),
    });
  });

  await page.goto('/');

  await expect(
    page.getByRole('heading', { name: 'What will you create today?' }),
  ).toBeVisible();

  await expect(page.getByText('Quarterly Roadmap')).toBeVisible();
});

test('creates a blank board and opens its editor', async ({ page }) => {
  const board = {
    id: 'newboard01',
    title: 'Untitled board',
    kind: 'whiteboard',
    createdAt: '2026-11-05T09:00:00.000Z',
    updatedAt: '2026-11-05T09:00:00.000Z',
    revision: 0,
    objectCount: 0,
  };

  await page.route('**/api/v1/boards**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (request.method() === 'POST' && url.pathname === '/api/v1/boards') {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ board, editorToken: 'fake-editor-token-123456789012345678901234' }),
      });
      return;
    }

    if (request.method() === 'GET' && url.pathname === `/api/v1/boards/${board.id}`) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          board,
          document: { format: 'yjs-v1', schemaVersion: 1, state: 'AAA=' },
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [], nextCursor: null }),
    });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Create a design' }).click();

  await expect(page).toHaveURL(/\/board\/newboard01$/);
  await expect(page.getByRole('heading', { name: 'Untitled board' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'A blank canvas' })).toBeVisible();
});

test('previews a template and cancels without creating a board', async ({ page }) => {
  let createRequests = 0;

  await page.route('**/api/v1/boards**', async (route) => {
    if (route.request().method() === 'POST') {
      createRequests += 1;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [], nextCursor: null }),
    });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Use template Title slide' }).click();

  const dialog = page.getByRole('dialog');

  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Title slide' })).toBeVisible();

  await dialog.getByRole('button', { name: 'Cancel' }).click();

  await expect(dialog).not.toBeVisible();
  expect(createRequests).toBe(0);
});

test('creates a board from a template and opens its editor', async ({ page }) => {
  const board = {
    id: 'template01',
    title: 'Title slide',
    kind: 'whiteboard',
    createdAt: '2026-11-05T09:00:00.000Z',
    updatedAt: '2026-11-05T09:00:00.000Z',
    revision: 0,
    objectCount: 0,
  };

  let createBody: Record<string, unknown> | undefined;

  await page.route('**/api/v1/boards**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (request.method() === 'POST' && url.pathname === '/api/v1/boards') {
      createBody = request.postDataJSON();

      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ board, editorToken: 'fake-editor-token-123456789012345678901234' }),
      });
      return;
    }

    if (request.method() === 'GET' && url.pathname === `/api/v1/boards/${board.id}`) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          board,
          document: { format: 'yjs-v1', schemaVersion: 1, state: 'AAA=' },
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [], nextCursor: null }),
    });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Use template Title slide' }).click();

  await page.getByRole('dialog').getByRole('button', { name: 'Use this template' }).click();

  await expect(page).toHaveURL(/\/board\/template01$/);
  await expect(page.getByRole('heading', { name: 'A blank canvas' })).toBeVisible();

  expect(createBody?.title).toBe('Title slide');
  expect(createBody?.document).toBeTruthy();
});
