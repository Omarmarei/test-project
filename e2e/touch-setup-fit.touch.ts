import path from 'node:path';
import type { Locator } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { trackErrors } from './onboard';
import type { Misfit } from './text-fit';
import { misfits } from './text-fit';

const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');

/**
 * Text-fit for setup in the touch app (RELAY step 103a3b): every setup screen by taps on a 360 px
 * phone, in Arabic, English, French and Spanish, at the system's default font size and at its
 * largest (`fontScale=2`, 32 px at the root). On each screen every line of text lies in its box
 * (`misfits`, as the TV's text-fit spec), nothing is wider than the screen, and each button and row
 * is a touch target. The screens: language, the terms, the data's country where asked, "New here",
 * the trial where asked, the choices, the sources, the backup code's screen and its problem, the
 * Xtream form, its failure, done with "Set a PIN now", and the PIN pad over it.
 */

const LOCALES = [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
  { locale: 'fr-CA', tag: 'fr' },
  { locale: 'es-US', tag: 'es' },
] as const;
const SCALES = [
  { scale: 1, name: 'default' },
  { scale: 2, name: 'largest' },
] as const;
const PHONE = { width: 360, height: 800 } as const;

let app: MockServer;
let host: string;

test.beforeAll(async () => {
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

for (const { locale, tag } of LOCALES) {
  for (const { scale, name } of SCALES) {
    test(`setup's text fits on a phone (${locale}, ${name} font size)`, async ({ page }) => {
      test.setTimeout(120_000);
      const errors = trackErrors(page);
      await page.setViewportSize(PHONE);
      const onboarding = page.getByTestId('onboarding');
      const found: Record<string, Misfit[]> = {};
      const wide: string[] = [];
      const small: string[] = [];
      const look = async (screen: string): Promise<void> => {
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        // Past the rows' and buttons' short transitions.
        await page.waitForTimeout(250);
        // A phone's screen scrolls (setup's column, the pad's dialog); misfits reads text out of a
        // scrolling box's view as cut, so the window is made as tall as what scrolls, then back.
        const tall = await page.evaluate(() => {
          let most = window.innerHeight;
          for (const el of document.querySelectorAll('[data-testid=onboarding], .pin .z-dialog')) most = Math.max(most, el.scrollHeight + el.getBoundingClientRect().top);
          return Math.ceil(most);
        });
        await page.setViewportSize({ width: PHONE.width, height: tall });
        await page.waitForTimeout(100);
        const list = await misfits(page);
        // The whole screen in one picture, as tall as it scrolls.
        await page.screenshot({ path: path.join(SHOTS, `touch-fit-${tag}-${name}-${screen}.png`), animations: 'disabled' });
        await page.setViewportSize(PHONE);
        if (list.length > 0) found[screen] = list;
        const box = await page.evaluate(() => {
          const root = document.querySelector('[data-testid=pin]') ?? document.querySelector('[data-testid=onboarding]');
          return root === null ? null : { scroll: root.scrollWidth, client: root.clientWidth };
        });
        if (box === null || box.scroll > box.client) wide.push(screen);
        // The pad's boxes and keys inside its panel (an empty box has no text for misfits to see).
        const outside = await page.evaluate(() => {
          const panel = document.querySelector('.pin .z-dialog__panel');
          if (panel === null) return 0;
          const p = panel.getBoundingClientRect();
          return Array.from(document.querySelectorAll('.pin__box, .pin__cell .z-button')).filter((el) => {
            const r = el.getBoundingClientRect();
            return r.left < p.left - 1 || r.right > p.right + 1;
          }).length;
        });
        if (outside > 0) wide.push(`${screen}: ${outside} of the pad's boxes or keys out of its panel`);
        const heights = await page.locator('.z-button, .onboarding__type').evaluateAll((els) => els.filter((el) => (el as HTMLElement).offsetParent !== null).map((el) => el.getBoundingClientRect().height));
        if (heights.some((h) => h < 48)) small.push(screen);
      };
      const at = async (screen: string): Promise<void> => {
        await expect(onboarding).toHaveAttribute('data-screen', screen, { timeout: 20_000 });
        await look(screen);
      };
      const open = async (): Promise<void> => {
        await page.goto(`/?ui=touch&locale=${locale}&fontScale=${scale}`);
        await expect(onboarding).toHaveAttribute('data-ready', 'true');
      };
      /** From the language screen to the sources by taps, looking at each screen on the way when `looking`. */
      const toSources = async (looking: boolean): Promise<void> => {
        await expect(onboarding).toHaveAttribute('data-screen', 'language');
        if (looking) await look('language');
        await page.getByTestId(`language-${tag}`).tap();
        await expect(onboarding).toHaveAttribute('data-screen', /^(agree|abroad|used)$/);
        if ((await onboarding.getAttribute('data-screen')) === 'agree') {
          if (looking) await look('agree');
          await page.getByTestId('agree-agree').tap();
        }
        await expect(onboarding).toHaveAttribute('data-screen', /^(abroad|used)$/);
        if ((await onboarding.getAttribute('data-screen')) === 'abroad') {
          if (looking) await look('abroad');
          await page.getByTestId('action-0').tap();
        }
        await expect(onboarding).toHaveAttribute('data-screen', 'used');
        if (looking) await look('used');
        await page.getByTestId('used-new').tap();
        await expect(onboarding).toHaveAttribute('data-screen', /^(trial|choices)$/, { timeout: 10_000 });
        if ((await onboarding.getAttribute('data-screen')) === 'trial') {
          if (looking) await look('trial');
          await page.getByTestId('action-0').tap();
        }
        await expect(onboarding).toHaveAttribute('data-screen', 'choices');
        if (looking) await look('choices');
        await page.getByTestId('action-0').tap();
        await expect(onboarding).toHaveAttribute('data-screen', 'source');
        if (looking) await look('source');
      };
      const type = async (field: string, text: string): Promise<void> => {
        await page.getByTestId(`field-${field}`).tap();
        await expect(page.locator(`#onboarding-${field}`)).toBeFocused();
        await page.locator(`#onboarding-${field}`).fill(text);
      };

      await open();
      await toSources(true);
      // The backup code's screen, then a code too short: its problem under the field.
      await page.getByTestId('type-restore').tap();
      const code: Locator = page.getByTestId('restore-code');
      await expect(code).toHaveAttribute('data-phase', 'typing');
      await look('code');
      await type('code', 'ABCD');
      await page.getByTestId('action-0').tap();
      await expect(code).toHaveAttribute('data-problem', 'length');
      await look('code-problem');

      // Again from the start (a new page: the code's screen is a dead end without a backup), to the Xtream form.
      await open();
      await toSources(false);
      await page.getByTestId('type-xtream').tap();
      await at('form');
      await type('server', host);
      await type('username', U);
      await type('password', 'wrong');
      await page.getByTestId('action-0').tap();
      await expect(page.getByTestId('load-error')).toHaveAttribute('data-code', 'auth', { timeout: 20_000 });
      await look('failed');
      await page.getByTestId('action-0').tap();
      await expect(onboarding).toHaveAttribute('data-screen', 'form');
      await type('password', P);
      await page.getByTestId('action-0').tap();
      await at('done');
      await expect(page.getByTestId('done-pin')).toBeVisible();
      await page.getByTestId('action-1').tap();
      await expect(page.getByTestId('pin')).toHaveAttribute('data-purpose', 'set');
      await look('pin');

      expect(found).toEqual({});
      expect(wide, 'wider than the screen').toEqual([]);
      expect(small, 'a button or row under 48 px').toEqual([]);
      expect(errors).toEqual([]);
    });
  }
}
