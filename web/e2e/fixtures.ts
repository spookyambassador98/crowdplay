import { test as base, expect, type Page, type APIRequestContext } from '@playwright/test';
import { addCoverageReport } from './coverage';

export const API = 'http://localhost:8788';

/** Collects Chromium JS coverage for every page so the E2E run reports web coverage too. */
export const test = base.extend<{ autoCoverage: void }>({
  autoCoverage: [
    async ({ page, browserName }, use) => {
      const on = process.env.E2E_COVERAGE === '1' && browserName === 'chromium';
      if (on) await page.coverage.startJSCoverage({ resetOnNavigation: false });
      await use();
      if (on) addCoverageReport(await page.coverage.stopJSCoverage());
    },
    { auto: true },
  ],
});

export { expect };

export async function createRoom(request: APIRequestContext) {
  const r = await request.post(`${API}/api/rooms`);
  expect(r.ok()).toBeTruthy();
  return (await r.json()) as { code: string; hostKey: string };
}

export async function startRound(request: APIRequestContext, room: { code: string; hostKey: string }, body: object) {
  const r = await request.post(`${API}/api/rooms/${room.code}/round`, { data: body, headers: { 'x-host-key': room.hostKey } });
  expect(r.ok(), await r.text()).toBeTruthy();
  return r.json();
}

/** Opens /play for a room and waits until the socket says hello. */
export async function joinRoom(page: Page, code: string) {
  await page.goto(`/play?room=${code}`);
  await expect(page.getByTestId('room-code')).toHaveText(code);
  await expect(page.getByTestId('stage')).toHaveAttribute('data-phase', 'idle');
}

export async function token(page: Page) {
  return page.evaluate(() => localStorage.getItem('crowdplay.token'));
}
