import { test, expect, joinRoom } from './fixtures';

test('host creates a room, starts a quiz and watches answers arrive', async ({ page, browser }) => {
  await page.goto('/host');
  await page.getByTestId('create-room').click();
  const code = (await page.getByTestId('host-room').textContent())!.replace('ROOM ', '').trim();
  expect(code).toMatch(/^[A-Z]{5}$/);
  await expect(page.getByTestId('join-url')).toContainText(`/play?room=${code}`);

  const player = await (await browser.newContext()).newPage();
  await joinRoom(player, code);
  await expect(page.getByTestId('host-viewers')).toHaveText('1');

  await page.getByTestId('start-quiz').click();
  await expect(page.getByTestId('host-phase')).toHaveText('question');
  await player.getByTestId('choice-0').click();
  await expect(page.getByTestId('host-answered')).toContainText('1 answered');
  await expect(page.getByTestId('start-quiz')).toBeDisabled();

  await expect(page.getByTestId('host-phase')).toHaveText('idle', { timeout: 20_000 });
  await page.getByTestId('start-buzz').click();
  await expect(player.getByTestId('buzz')).toBeVisible();
  await page.getByTestId('reset-show').click();
});
