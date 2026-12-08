import { test, expect, createRoom, startRound, joinRoom } from './fixtures';

test('mobile: answer a live question with a tap', async ({ page, request }) => {
  const room = await createRoom(request);
  await joinRoom(page, room.code);
  await startRound(request, room, { kind: 'quiz', questionId: 'q15' }); // Mars (1)
  await page.getByTestId('choice-1').tap();
  await expect(page.getByTestId('ack')).toContainText('Correct');
  await expect(page.getByTestId('you-rank')).toHaveText('#1');
});

test('mobile: nav fits and links work', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('press').click({ timeout: 10_000 });
  await page.getByRole('navigation').getByRole('link', { name: 'BUILD', exact: true }).click();
  await expect(page).toHaveURL(/\/how/);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});
