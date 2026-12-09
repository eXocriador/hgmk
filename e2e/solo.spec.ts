import { devices, expect, test, type Page } from '@playwright/test';
import { ui } from './i18n/uk.js';

/**
 * Solo quiz by QR (`/play` without PIN). Only when stage has a `play_event`
 * (SOLO=1): QR -> "Start" -> all questions -> final with place -> reopening
 * shows the same final, not a new attempt -> `/play/top`.
 */

const SHOTS = process.env.SHOTS;
const shot = (page: Page, name: string) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : Promise.resolve());

test('solo: QR, quiz, final, one attempt', async ({ browser, baseURL }) => {
  test.skip(!process.env.SOLO, 'the stage has no play_event'); // skip-ok: runs only once the stage has a solo event
  const ctx = await browser.newContext({ ...devices['iPhone 13'], baseURL });
  const page = await ctx.newPage();
  await page.goto('/play');
  await expect(page.getByRole('button', { name: ui.start })).toBeEnabled();
  await shot(page, 's1-intro');
  await page.getByRole('button', { name: ui.start }).click();
  for (let i = 0; i < 8; i++) {
    await expect(page.getByText(ui.questionOf(i + 1, 8))).toBeVisible();
    if (i === 0) await shot(page, 's2-question');
    if (i === 3) {
      // Reload mid-question: same question, timer not reset.
      await page.reload();
      await expect(page.getByText(ui.questionOf(i + 1, 8))).toBeVisible();
    }
    await page.locator('main button').first().click();
    await expect(page.getByText(ui.verdictOrTimeout)).toBeVisible();
    if (i === 0) await shot(page, 's3-result');
    await page.getByRole('button', { name: i === 7 ? ui.myResult : ui.next }).click();
  }
  await expect(page.getByText(ui.place)).toBeVisible();
  await expect(page.getByText(ui.correctCount)).toBeVisible();
  await shot(page, 's4-final');

  await page.goto('/play');
  await expect(page.getByText(ui.place)).toBeVisible();
  await expect(page.getByRole('button', { name: ui.start })).toHaveCount(0);

  await page.goto('/');
  await expect(page.getByText(ui.quizNow)).toBeVisible();

  const fresh = await browser.newContext({ ...devices['iPhone 13'], baseURL });
  const root = await fresh.newPage();
  await root.goto('/');
  await expect(root.getByRole('button', { name: ui.start })).toBeVisible();
  await fresh.close();

  const proj = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  const top = await proj.newPage();
  await top.goto('/play/top');
  await expect(top.getByText(ui.oneParticipant)).toBeVisible();
  await shot(top, 's5-top');
  await ctx.close();
  await proj.close();
});
