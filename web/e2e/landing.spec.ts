import { test, expect } from './fixtures';

test('landing shows the live room and leads to play', async ({ page }) => {
  await page.goto('/');
  // The site waits inside one big button until it is pressed.
  await expect(page.getByTestId('press')).toBeEnabled({ timeout: 10_000 });
  // Fixed layers must stay pinned to the viewport (a transform or transform-style
  // on a wrapper would stretch them over the whole page and hide the button).
  const box = await page.locator('.cpx-loader').boundingBox();
  expect(box?.height).toBe(page.viewportSize()?.height);
  await page.getByTestId('press').click();
  await expect(page.getByTestId('press')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('ONE HOST.');
  await expect(page.getByTestId('hud-live')).toContainText('WATCHING');
  await expect(page.getByTestId('hud-count')).toHaveText('1,000,000');
  await page.getByTestId('cta-play').click();
  await expect(page).toHaveURL(/\/play/);
  await expect(page.getByTestId('room-code')).toHaveText('LIVE');
  await expect(page.getByTestId('player-name')).toHaveText(/fan-/);
});

test('build notes page renders the architecture and protocol', async ({ page }) => {
  await page.goto('/how');
  await expect(page.getByRole('img', { name: 'Architecture diagram' })).toBeVisible();
  await expect(page.getByText('Serialize once, send N times.')).toBeVisible();
  await expect(page.getByText('client → server', { exact: false })).toBeVisible();
});

test('play: pick a game switches to its own live room', async ({ page }) => {
  await page.goto('/play');
  await expect(page.getByTestId('room-code')).toHaveText('LIVE');
  await expect(page.getByTestId('game-LIVE')).toHaveAttribute('aria-current', 'page');
  await page.getByTestId('game-QUIZ').click();
  await expect(page).toHaveURL(/room=QUIZ/);
  await expect(page.getByTestId('room-code')).toHaveText('QUIZ');
  await expect(page.getByTestId('game-QUIZ')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('game-SURVIVE')).toContainText('IN');
});
