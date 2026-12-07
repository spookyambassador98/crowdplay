import { test, expect, createRoom, startRound, joinRoom } from './fixtures';

test('rename shows everywhere and progress is saved to the account', async ({ page, request }) => {
  await page.goto('/account');
  await expect(page.getByTestId('coins')).toHaveText('250');
  await page.getByTestId('name-edit').click();
  await page.getByTestId('name-input').fill('Speedy Tester');
  await page.getByTestId('name-save').click();
  await expect(page.getByTestId('account-name')).toHaveText('Speedy Tester');

  const room = await createRoom(request);
  await joinRoom(page, room.code);
  await expect(page.getByTestId('player-name')).toHaveText('Speedy Tester');
  await startRound(request, room, { kind: 'quiz', questionId: 'q1' }); // Saturn (2)
  await page.getByTestId('choice-2').click();
  await expect(page.getByTestId('ack')).toContainText('Correct');

  // Accounts flush to SQLite once a second; give it a beat, then reload the account page.
  await page.waitForTimeout(1200);
  await page.goto('/account');
  await expect(page.getByTestId('accuracy')).toHaveText('100%');
  await expect(page.locator('[data-id="first_answer"]')).toHaveAttribute('data-unlocked', '1');
  await expect(page.getByTestId('day-streak')).toContainText('1');
  expect(Number((await page.getByTestId('coins').textContent())!.replace(',', ''))).toBeGreaterThan(250);
});

test('rejects a one-letter name', async ({ page }) => {
  await page.goto('/account');
  await page.getByTestId('name-edit').click();
  await page.getByTestId('name-input').fill('x');
  await page.getByTestId('name-save').click();
  await expect(page.getByText('name too short')).toBeVisible();
});
