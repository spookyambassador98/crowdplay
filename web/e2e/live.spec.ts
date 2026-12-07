import { test, expect, createRoom, startRound, joinRoom } from './fixtures';

test('quiz round: correct answer scores, ranks #1 and unlocks an achievement', async ({ page, request }) => {
  const room = await createRoom(request);
  await joinRoom(page, room.code);
  await startRound(request, room, { kind: 'quiz', questionId: 'q2' }); // hexagon → "6"
  await expect(page.getByTestId('question')).toHaveText('How many sides does a hexagon have?');
  await page.getByTestId('choice-1').click();
  await expect(page.getByTestId('ack')).toContainText('Correct');
  await expect(page.getByTestId('you-rank')).toHaveText('#1');
  await expect(page.getByTestId('toast').first()).toContainText('In the game');
  await expect(page.getByTestId('leaderboard')).toContainText('(you)');
  // After the window closes the reveal marks the right answer.
  await expect(page.getByTestId('correct-choice')).toContainText('6', { timeout: 15_000 });
});

test('wrong answer gives no points and resets the streak', async ({ page, request }) => {
  const room = await createRoom(request);
  await joinRoom(page, room.code);
  await startRound(request, room, { kind: 'quiz', questionId: 'q8' }); // Tokyo is index 2
  await page.getByTestId('choice-0').click();
  await expect(page.getByTestId('ack')).toContainText('Not this time');
  await expect(page.getByTestId('you-score')).toHaveText('0');
  await expect(page.getByTestId('you-streak')).toHaveText('0');
});

test('press-first: tapping before GO is a false start', async ({ page, request }) => {
  const room = await createRoom(request);
  await joinRoom(page, room.code);
  await startRound(request, room, { kind: 'buzz' });
  const buzz = page.getByTestId('buzz');
  await expect(buzz).toHaveAttribute('data-go', '0');
  await buzz.dispatchEvent('pointerdown');
  await expect(buzz).toHaveText('TOO EARLY');
  await expect(page.getByTestId('ack')).toContainText('False start');
});

test('press-first: tapping after GO scores by reaction time', async ({ page, request }) => {
  const room = await createRoom(request);
  await joinRoom(page, room.code);
  await startRound(request, room, { kind: 'buzz' });
  const buzz = page.getByTestId('buzz');
  await expect(buzz).toHaveAttribute('data-go', '1', { timeout: 6_000 });
  await page.keyboard.press('Space');
  await expect(buzz).toHaveText(/\d+ ms/);
  await expect(page.getByTestId('ack')).toContainText('points');
});

test('two viewers: one answers, the other sees the leaderboard change live', async ({ browser, request }) => {
  const room = await createRoom(request);
  const alice = await (await browser.newContext()).newPage();
  const bob = await (await browser.newContext()).newPage();
  await joinRoom(alice, room.code);
  await joinRoom(bob, room.code);
  await expect(bob.getByTestId('viewers')).toHaveText('2');
  const aliceName = await alice.getByTestId('player-name').textContent();
  await startRound(request, room, { kind: 'quiz', questionId: 'q13' }); // gold → Au (2)
  await alice.getByTestId('choice-2').click();
  const t0 = Date.now();
  await expect(bob.getByTestId('leaderboard')).toContainText(aliceName!);
  expect(Date.now() - t0).toBeLessThan(2_000);
  await expect(bob.getByTestId('answers-in')).toContainText('1 answers in');
});
