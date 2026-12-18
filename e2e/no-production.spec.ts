import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { PRODUCTION_DOMAIN } from '../tv-defines.config';
import { fromLanguage, toSourceRow } from './onboard';
import { RemoteDriver } from './remote-driver';

/**
 * No test reaches production (RELAY step 95h). A store build (dist/tv) started with no `?api=`
 * asks lablo.net (`PRODUCTION_API_BASE`) for its config at start, and for its licence once the
 * live screen has painted; since step 94c each licence check there writes a production `Trial`
 * and `TvCountry` row, and one CI run made 36 (leg 512). Every Playwright project starts Chromium
 * with `NO_PRODUCTION_FLAGS`, so those requests are made and refused in the browser, before they
 * leave the machine. test/no-production.test.ts checks that every project and the old-engine
 * harness carry the switch.
 */
const DIST = path.resolve(import.meta.dirname, '../dist/tv');

let app: MockServer;
let base: string;

test.beforeAll(async () => {
  app = await mock();
  base = await listen(app);
});
test.afterAll(async () => {
  await app.close();
});

/** lablo.net or a name under it (the relay's, the admin desk's). */
function production(url: string): boolean {
  const host = new URL(url).hostname;
  return host === PRODUCTION_DOMAIN || host.endsWith(`.${PRODUCTION_DOMAIN}`);
}

for (const platform of ['tizen', 'webos'] as const) {
  test(`the ${platform} store build asks lablo.net for its config and its licence, and the browser refuses every request there (step 95h)`, async ({ context, page }) => {
    expect(existsSync(path.join(DIST, platform, 'index.html')), `${DIST} is missing: run pnpm build:tv before pnpm e2e`).toBe(true);
    // The page's and its Blob workers' requests: the config and licence calls run in workers.
    const asked: string[] = [];
    const refused: string[] = [];
    const answered: string[] = [];
    context.on('request', (request) => {
      if (production(request.url())) asked.push(`${request.method()} ${new URL(request.url()).pathname}`);
    });
    context.on('requestfailed', (request) => {
      if (production(request.url())) refused.push(`${new URL(request.url()).pathname} ${request.failure()?.errorText ?? 'no error'}`);
    });
    context.on('response', (response) => {
      if (production(response.url())) answered.push(`${response.status()} ${response.url()}`);
    });

    // No parameters: what a TV opens. Its start asks for the config.
    await page.goto(pathToFileURL(path.join(DIST, platform, 'index.html')).href);
    const root = page.getByTestId('onboarding');
    await expect(root).toHaveAttribute('data-ready', 'true');
    await expect.poll(() => asked).toContain('GET /v1/config');
    // The mock's playlist through onboarding (as in tv-bundle.spec.ts): English and setup's questions
    // (a store build with no config asks about its own trial), M3U link, the link on the app's own
    // keyboard, Next, Later to the PIN, the live screen.
    const remote = new RemoteDriver(page);
    await remote.expectFocus('language/languages/0');
    await fromLanguage(remote, false);
    await toSourceRow(remote, 'm3u');
    await page.keyboard.press('Enter');
    await expect(root).toHaveAttribute('data-screen', 'form');
    await page.keyboard.press('Enter');
    await expect(page.locator('.z-kbd')).toBeVisible();
    await page.keyboard.type(`${base.replace(/^http:\/\//, '')}/get.php?username=${U}&password=${P}&type=m3u_plus`);
    await page.locator('.z-kbd__row:last-child .z-kbd__key').last().click();
    await expect(root).toHaveAttribute('data-editing', '');
    for (const key of ['ArrowDown', 'ArrowDown', 'Enter']) await page.keyboard.press(key);
    await expect(root).toHaveAttribute('data-screen', 'done', { timeout: 20_000 });
    // "Start watching", first (step 96g1).
    await page.keyboard.press('Enter');
    // A store build's setup ends with the one viewer's intro (step 96w): its "Start watching" has the focus.
    await expect(page.getByTestId('who')).toHaveAttribute('data-zone', 'start', { timeout: 10_000 });
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('live')).toHaveAttribute('data-status', 'ready');
    // Once the live screen has painted, the licence check: the call that wrote the production rows.
    await expect.poll(() => asked, { timeout: 20_000 }).toContain('POST /v1/licence/check');
    await expect.poll(() => refused.length).toBe(asked.length);
    // Refused by the browser's resolver: nothing reached production, so nothing was written there.
    expect(answered).toEqual([]);
    expect(refused.filter((line) => !line.endsWith(' net::ERR_NAME_NOT_RESOLVED'))).toEqual([]);
  });
}
