import { devices, expect, test, type Page } from '@playwright/test';
import { ui } from './i18n/uk.js';

/**
 * QR flow smoke: projector opens a lobby -> phone follows the QR URL
 * (`/play/<PIN>`) -> one screen with a ready name -> "Play" -> lobby; after a
 * reload the same lobby with no screen; one question; final -> portal under
 * the same profile.
 *
 * The host needs the admin cookie (`ADMIN_COOKIE`, the `hgmk_session` value);
 * without it only portal entry is checked. SHOTS is the screenshot dir.
 */

const SHOTS = process.env.SHOTS;
const shot = (page: Page, name: string) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : Promise.resolve());
const phone = devices['iPhone 13'];

test('portal without sign-in: a random name, then home', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ ...phone, baseURL });
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: ui.welcomeHeading })).toBeVisible();
  await shot(page, '01-welcome');
  const name = await page.getByLabel(ui.nameLabel).inputValue();
  expect(name.length).toBeGreaterThan(3);
  await page.getByRole('button', { name: ui.nextExact }).click();
  await expect(page.getByRole('heading', { name: ui.hello(name) })).toBeVisible();
  await shot(page, '02-home');
  await page.reload();
  await expect(page.getByRole('heading', { name: ui.hello(name) })).toBeVisible();
  await ctx.close();
});

test('QR to a game without sign-in, a reload keeps the same lobby', async ({ browser, baseURL }) => {
  const cookie = process.env.ADMIN_COOKIE;
  test.skip(!cookie, 'no ADMIN_COOKIE: the host cannot start a game'); // skip-ok: the host part needs an admin session
  const host = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  await host.addCookies([{ name: 'hgmk_session', value: cookie!, url: baseURL! }]);
  // Someone scanned the QR before the host opened the lobby: the page waits by itself.
  const early = await browser.newContext({ ...phone, baseURL });
  const earlyPage = await early.newPage();
  await earlyPage.goto('/play');
  await expect(earlyPage.getByText(ui.gameSoon)).toBeVisible();
  await shot(earlyPage, '00-waiting');

  const projector = await host.newPage();
  await projector.goto('/arena');
  await projector.locator('select').first().selectOption({ index: 1 });
  await projector.getByRole('button', { name: ui.openLobby }).click();
  await projector.waitForURL(/\/host\//);
  const pin = (await projector.locator('p.text-8xl').textContent())!.trim();
  expect(pin).toMatch(/^\d{6}$/);
  await expect(earlyPage.getByText(ui.joining)).toBeVisible({ timeout: 8000 });
  await early.close();

  const ctx = await browser.newContext({ ...phone, baseURL });
  const page = await ctx.newPage();
  await page.goto(`/play/${pin}`);
  await expect(page.getByText(ui.joining)).toBeVisible();
  await shot(page, '03-qr-welcome');
  const name = await page.getByLabel(ui.nameLabel).inputValue();
  await page.getByRole('button', { name: ui.play }).click();
  await expect(page.getByText(ui.inGame)).toBeVisible();
  await shot(page, '04-lobby');

  // Reload: key in localStorage, no screen, straight to the lobby.
  await page.reload();
  await expect(page.getByText(ui.inGame)).toBeVisible();
  await expect(page.getByText(ui.joining)).toHaveCount(0);

  await expect(projector.getByText(name)).toBeVisible();
  await shot(projector, '05-projector-lobby');

  // QR in the video points to root: with one game, a newcomer lands on its screen.
  const root = await browser.newContext({ ...phone, baseURL });
  const rootPage = await root.newPage();
  await rootPage.goto('/');
  await expect(rootPage.getByText(ui.joining)).toBeVisible();
  await rootPage.getByRole('button', { name: ui.play }).click();
  await expect(rootPage.getByText(ui.inGame)).toBeVisible();
  await root.close();

  // QR to `/play` without PIN: the same single game, the same screen.
  const bare = await browser.newContext({ ...phone, baseURL });
  const barePage = await bare.newPage();
  await barePage.goto('/play');
  await expect(barePage.getByText(ui.joining)).toBeVisible();
  await bare.close();

  await projector.keyboard.press('Space'); // start -> intro
  await projector.waitForTimeout(500);
  await projector.keyboard.press('Space'); // options
  const first = page.locator('main button').first();
  await expect(first).toBeVisible({ timeout: 10_000 });
  await shot(page, '06-question');
  await first.click();
  await expect(page.getByText(ui.answerTaken).or(page.getByText(ui.verdict))).toBeVisible();
  await expect(page.getByText(ui.verdict)).toBeVisible({ timeout: 20_000 });
  await shot(page, '07-result');
  await shot(projector, '08-projector-reveal');

  projector.on('dialog', (d) => void d.accept());
  await projector.getByRole('button', { name: ui.finish }).click();
  await expect(page.getByText(ui.gameOver)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(ui.correctAnswers)).toBeVisible();
  await expect(page.getByRole('link', { name: ui.overallRanking })).toBeVisible();
  await shot(page, '09-finished');

  // The card back to the portal (its name is the site's own).
  await page.locator('main a[href="/"]').first().click();
  await expect(page.getByRole('heading', { name: ui.hello(name) })).toBeVisible();
  await expect(page.getByText(ui.mySeason)).toBeVisible();
  await shot(page, '10-home-after-game');
  await ctx.close();
  await host.close();
});
