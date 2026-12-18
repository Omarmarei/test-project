import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { loadCatalog } from '../apps/mock-provider/src/config';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { ARABIC_FACE, LATIN_FACE, renderedFontsUnder } from './fonts';
import { ONBOARDING_LOAD, loadSeen, recordLoad } from './load-looks';
import { agree, fromLanguage, toStartButton } from './onboard';
import { RemoteDriver } from './remote-driver';
import { answersOnTv } from './tv-answers';

/**
 * Onboarding (RELAY steps 13a and 13b), the start screen of the dev app, by keys only: the
 * language, the terms (agreement.spec.ts walks them), "New here", "Your choices", the source type, the form typed on the
 * keyboard (OK opens a field, Enter ends it), then loading and done. The source loads from the
 * mock provider, in-process on a socket, through the app's data workers; its test logins come
 * from the mock's fixtures. A relaunch with a source stored skips onboarding. The `RemoteDriver`
 * presses the keys and reads the focus from the focus engine (step 14b); keys aimed at a field
 * being edited (Backspace, the caret's arrows) go to the keyboard.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const catalog = loadCatalog();

let app: MockServer;
/** The mock's `host:port`, typed the way a user would (no `http://`). */
let host: string;

test.beforeAll(async () => {
  // The real clock: the panel's guide is around today, so the guide phase keeps programmes and
  // its status counts them (S9, step 96g3); the pinned day is weeks behind the browser's.
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

interface StoredProfile {
  v: number;
  sources: Array<{ id: string; type: string; name: string }>;
  onboarding: Record<string, unknown>;
  guides: Array<{ id: string; url: string }>;
}

/** The stored profile document (`null`: none). Only once the app has opened its database. */
function storedProfile(page: Page): Promise<StoredProfile | null> {
  return page.evaluate(
    () =>
      new Promise<StoredProfile | null>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('profile').objectStore('profile').get('current');
          req.onsuccess = () => {
            db.close();
            const record = req.result as { doc: unknown } | undefined;
            resolve(record === undefined ? null : (record.doc as StoredProfile));
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

/** The 1920x1080 canvas less its 5% title-safe margins. */
const SAFE = { left: 96, top: 54, right: 1824, bottom: 1026 };

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

async function open(page: Page, locale: string): Promise<Locator> {
  await page.goto(`/?locale=${locale}`);
  const root = page.getByTestId('onboarding');
  await expect(root).toHaveAttribute('data-ready', 'true');
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  return root;
}

/** OK on the focused field, type, Enter: the remote's way, with the desktop keyboard. */
async function typeInto(page: Page, root: Locator, field: string, text: string): Promise<void> {
  await page.keyboard.press('Enter');
  await expect(root).toHaveAttribute('data-editing', `onboarding-${field}`);
  expect(await page.evaluate(() => document.activeElement?.id)).toBe(`onboarding-${field}`);
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
  await expect(root).toHaveAttribute('data-editing', '');
}

interface Layout {
  readonly scroll: readonly [number, number];
  readonly outside: string[];
  readonly cut: string[];
}

/** Every box inside the safe area, no page scroll, no label of ours cut. */
function layout(page: Page): Promise<Layout> {
  return page.evaluate((safe) => {
    const name = (el: Element): string => `${el.className}: ${(el.textContent ?? '').slice(0, 40)}`;
    const boxes = '.z-button, .onboarding__type, .z-field, .z-progress, .z-spinner, .onboarding__title, .onboarding__text, .onboarding__note, .onboarding__counts, .onboarding__steps, .onboarding__mark';
    const outside: string[] = [];
    for (const el of Array.from(document.querySelectorAll(boxes))) {
      const r = el.getBoundingClientRect();
      if (r.left < safe.left || r.top < safe.top || r.right > safe.right + 0.5 || r.bottom > safe.bottom + 0.5) outside.push(name(el));
    }
    // tools/engines/src/onboarding.ts measures the same boxes and labels in Chromium 68.
    const labels = '.z-button__label, .onboarding__type-label, .onboarding__title, .z-field__label, .z-field__note';
    const cut = Array.from(document.querySelectorAll(labels))
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map(name);
    return { scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight] as const, outside, cut };
  }, SAFE);
}

/** In en-XA every string of ours is bracketed: any other text with letters is hard-coded. */
function untranslated(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const root = document.querySelector('[data-testid=onboarding]');
    if (root === null) return ['no onboarding'];
    const out: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const text = (node.nodeValue ?? '').trim();
      if (!/\p{L}/u.test(text) || node.parentElement?.closest('[translate="no"]') != null) continue;
      if (!(text.startsWith('[') && text.endsWith(']'))) out.push(text);
    }
    return out;
  });
}

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: path.join(SHOTS, `onboarding-${name}.png`), animations: 'disabled' });
}

async function checkScreen(page: Page, name: string): Promise<void> {
  expect(await layout(page), name).toEqual({ scroll: [1920, 1080], outside: [], cut: [] });
  await shot(page, name);
}

interface Dots {
  readonly step: string | null;
  /** Each dot's centre, left to right on the screen as the DOM orders them. */
  readonly centres: number[];
  readonly current: number;
  /** The current dot's fill against `--color-accent`, both as computed colours. */
  readonly fill: readonly [string, string];
  /** The dots' row above the screen's first box. */
  readonly above: boolean;
}

/** Setup's step dots as drawn (S7, step 96g4). */
function dots(page: Page): Promise<Dots> {
  return page.evaluate(() => {
    const row = document.querySelector('[data-testid=step-dots]')!;
    const all = Array.from(row.children);
    const current = all.findIndex((dot) => dot.classList.contains('is-current'));
    const probe = document.createElement('div');
    probe.style.background = 'var(--color-accent)';
    document.body.appendChild(probe);
    const accent = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const first = row.nextElementSibling!.getBoundingClientRect();
    return {
      step: row.getAttribute('data-step'),
      centres: all.map((dot) => {
        const r = dot.getBoundingClientRect();
        return Math.round(r.left + r.width / 2);
      }),
      current,
      fill: [getComputedStyle(all[current]!).backgroundColor, accent] as const,
      above: row.getBoundingClientRect().bottom <= first.top,
    };
  });
}

/** The dots show `step` of five, the current one filled with the accent, above the screen. */
async function expectStep(page: Page, step: number): Promise<Dots> {
  await expect(page.getByTestId('step-dots')).toHaveAttribute('data-step', String(step));
  const drawn = await dots(page);
  expect(drawn.centres).toHaveLength(6);
  expect(drawn.current).toBe(step - 1);
  expect(drawn.fill[0]).toBe(drawn.fill[1]);
  expect(drawn.above).toBe(true);
  return drawn;
}

/** From the language screen to the source types, "New here" and both choices left off. */
async function toSource(remote: RemoteDriver, rtl = false): Promise<void> {
  await fromLanguage(remote, rtl, 'not-now');
}

test.describe('onboarding by keys (pnpm dev, the start screen)', () => {
  test.beforeAll(() => {
    mkdirSync(SHOTS, { recursive: true });
  });

  for (const [locale, language, dir] of [
    ['en-US', 'en', 'ltr'],
    ['ar-SA', 'ar', 'rtl'],
  ] as const) {
    test(`walks the whole flow in ${language}, typing the login on the keyboard (${locale})`, async ({ page }) => {
      const errors = trackErrors(page);
      const remote = new RemoteDriver(page);
      const root = await open(page, locale);
      const ar = language === 'ar';
      // The TV's language is focused first; both languages offer themselves in their own words, the
      // TV's title first (step 84a2).
      await remote.expectFocus(`language/languages/${ar ? 1 : 0}`);
      // Laid out the TV's way from the first screen: its language's file loads behind the spinner.
      await expect(page.locator('html')).toHaveAttribute('dir', dir);
      await expect(root).toHaveAttribute('data-language', language);
      // The TV's language's title first, then the others in the screen's order (French: step 84c;
      // Spanish: 84d).
      const titles = ar ? ['اختر لغتك', 'Choose your language'] : ['Choose your language', 'اختر لغتك'];
      await expect(page.locator('[data-testid^="choose-"]')).toHaveText([...titles, 'Choisissez votre langue', 'Elija su idioma']);
      await expect(page.getByTestId('language-en')).toHaveText('English');
      await expect(page.getByTestId('language-ar')).toHaveText('العربية');
      await expect(page.getByTestId('language-fr')).toHaveText('Français');
      await expect(page.getByTestId('language-es')).toHaveText('Español');
      // S7 (step 96g4): "this is Lablo" over the titles, the Latin name in both languages, and the
      // first of six step dots, which in Arabic sits on the right (the dots are in flow).
      const mark = page.getByTestId('onboarding-mark');
      await expect(mark).toBeVisible();
      await expect(mark).toHaveText('Lablo');
      expect(await mark.evaluate((el) => el.getBoundingClientRect().bottom <= document.querySelector('[data-testid^="choose-"]')!.getBoundingClientRect().top)).toBe(true);
      const first = await expectStep(page, 1);
      const centres = [...first.centres].sort((a, b) => a - b);
      expect(first.centres).toEqual(ar ? centres.reverse() : centres);
      await checkScreen(page, `${locale}-language`);

      await remote.press('OK');
      await expect(page.locator('html')).toHaveAttribute('dir', dir);
      await expect(root).toHaveAttribute('data-language', language);
      // The terms in ten points, the first one focused; "I agree" beside them.
      await remote.expectFocus('agree/points/0');
      await expectStep(page, 2);
      await expect(page.getByTestId('onboarding-mark')).toHaveCount(0);
      await expect(page.getByTestId('onboarding-title')).toHaveText(ar ? AR['agree.title'] : 'The terms of use in ten points');
      await expect(page.getByTestId('agree-point')).toHaveCount(10);
      await checkScreen(page, `${locale}-agree`);
      await agree(remote, ar);

      // "New here" or "I used Lablo on this TV before": each row says what it does.
      await remote.expectFocus('used/rows/0');
      await expectStep(page, 3);
      await expect(page.getByTestId('onboarding-title')).toHaveText(ar ? AR['used.title'] : 'Is Lablo new on this TV?');
      await expect(page.getByTestId('used-before-hint')).toHaveText(ar ? AR['used.beforeHint'] : "Looks for this TV's backup. For this search only, Lablo makes a number from the TV's ID and sends that number, not the ID.");
      await checkScreen(page, `${locale}-used`);

      await remote.press('OK');
      // This start has no config, so no free trial is at stake: "Your choices" comes next (licence-no-trial.spec walks the trial's question).
      await remote.expectFocus('choices/actions/0');
      await expectStep(page, 4);
      const words = ar ? AR : ENGLISH;
      await expect(page.getByTestId('onboarding-title')).toHaveText(words['choices.title']);
      for (const id of ['choice-backup', 'choice-reports']) {
        await expect(page.getByTestId(id)).toHaveAttribute('aria-checked', 'false');
        await expect(page.getByTestId(`${id}-value`)).toHaveText(words['choices.off']);
      }
      // One note, under the button: where the privacy policy is (steps 40d and 96y).
      await expect(page.locator('.onboarding__note')).toHaveText([words['onboarding.policyNote']]);
      const below = await page.evaluate(() => {
        const note = document.querySelector('[data-testid=choices-policy]')!.getBoundingClientRect();
        const buttons = document.querySelector('.onboarding__actions')!.getBoundingClientRect();
        return note.top - buttons.bottom;
      });
      expect(below).toBeGreaterThan(0);
      await checkScreen(page, `${locale}-choices`);
      // The value sits at the row's end: the right in English, the left in Arabic.
      const gap = await page.getByTestId('choice-backup').evaluate((row) => {
        const box = row.getBoundingClientRect();
        const value = row.querySelector('[data-testid=choice-backup-value]')!.getBoundingClientRect();
        return { left: value.left - box.left, right: box.right - value.right };
      });
      expect(ar ? gap.left : gap.right).toBeLessThan(60);
      await remote.go('UP', 'choices/rows/1');
      await remote.go('UP', 'choices/rows/0');
      await remote.press('OK');
      await expect(page.getByTestId('choice-backup')).toHaveAttribute('aria-checked', 'true');
      await expect(page.getByTestId('choice-backup-value')).toHaveText(words['choices.on']);
      await expect(page.getByTestId('choice-reports')).toHaveAttribute('aria-checked', 'false');
      await checkScreen(page, `${locale}-choices-on`);
      await remote.press('DOWN', 'DOWN', 'OK');

      // Step 96f1 (S1, S2): "Use your phone" first, focused and "Easiest" (the one badge); every
      // row shows its own hint, whichever has the focus; the body says what the details look like.
      await remote.expectFocus('source/types/0');
      await expectStep(page, 5);
      await expect(page.getByTestId('type-phone')).toHaveAttribute('data-state', 'focused');
      await expect(page.getByTestId('type-phone-easiest')).toHaveText(ar ? 'الأسهل' : 'Easiest');
      await expect(page.locator('[data-testid$="-easiest"]')).toHaveCount(1);
      await expect(page.getByTestId('source-body')).toContainText(ar ? 'غالبًا في بريد إلكتروني أو رسالة' : 'often by email or message');
      await checkScreen(page, `${locale}-source`);
      await remote.press('DOWN');
      await remote.expectFocus('source/types/1');
      await expect(page.getByTestId('type-phone-hint')).toHaveText(ar ? 'امسح رمزًا، ثم اكتب البيانات على هاتفك' : 'Scan a code, then type the details on your phone');
      await expect(page.getByTestId('type-phone-hint')).toBeVisible();
      await expect(page.getByTestId('type-xtream-hint')).toHaveText(ar ? 'عنوان خادم واسم مستخدم وكلمة مرور' : 'A server address, a username and a password');
      await expect(page.getByTestId('type-m3u-hint')).toHaveText(ar ? 'رابط إلى ملف قائمة تشغيل' : 'A link to a playlist file');
      await remote.press('OK');

      // The Xtream form: OK opens a field (DOM focus: the TV's keyboard), Enter ends it and moves on.
      await remote.expectFocus('form/fields/0');
      // Step 96f1 (S2): the server's note gives an example address.
      await expect(page.getByTestId('field-server').locator('.z-field__note')).toContainText('tv.example.com:8080');
      // Step 96f2 (S3): three fields at first start (the panel brings its own guide; the name is
      // the host), and no XMLTV anywhere. The guide link and the name are on the M3U form (below).
      await expect(page.locator('.z-field')).toHaveCount(3);
      await expect(root).not.toContainText('XMLTV');
      // The mock provider's address and its test login (apps/mock-provider/fixtures).
      await typeInto(page, root, 'server', host);
      await remote.expectFocus('form/fields/1');
      await typeInto(page, root, 'username', U);
      await typeInto(page, root, 'password', P);
      await remote.expectFocus('form/actions/0');
      // S4: the password shows as typed at first start; the input still names itself a password
      // (the app keyboard's layout, the phone remote: keyboard.spec.ts, phone-text.test.ts).
      await expect(page.locator('#onboarding-password')).toHaveAttribute('type', 'text');
      await expect(page.locator('#onboarding-password')).toHaveAttribute('data-kind', 'password');
      await expect(page.locator('#onboarding-password')).toHaveValue(P);
      await expect(page.locator('#onboarding-server')).toHaveAttribute('dir', 'ltr');
      // The form counts as the source step still.
      await expectStep(page, 5);
      await checkScreen(page, `${locale}-form`);
      await recordLoad(page, ONBOARDING_LOAD);
      await remote.press('OK');

      // The login is checked, the catalog downloaded and saved, the panel's own guide read: then
      // the mock's own counts. The source's name (the host) is isolated.
      await expect(root).toHaveAttribute('data-screen', /loading|done/);
      await expect(root).toHaveAttribute('data-screen', 'done', { timeout: 20_000 });
      // S9 (step 96g3): the guide starts with no length, so its bar moves; it never sits empty;
      // "Big lists can take a minute." shows in both long phases; the status counts the programmes.
      const { phases, looks, kept } = await loadSeen(page);
      expect(phases).toEqual(expect.arrayContaining(['download', 'guide']));
      expect(looks).toEqual(expect.arrayContaining(['download:slow', 'guide:moving', 'guide:slow']));
      expect(looks).not.toContain('guide:empty');
      expect(kept.n).toBeGreaterThan(0);
      expect(stripIsolates(kept.text)).toMatch(ar ? /^جارٍ تحميل الدليل: .*(برنامج|برامج)/ : /^Loading the guide: [\d,]+ programmes?$/);
      await remote.expectFocus('done/actions/0');
      await expectStep(page, 6);
      // The mock's 18+ group is locked and no PIN is set: the screen offers one (step 38c3; parental-first-pin.spec.ts sets it).
      await expect(page.getByTestId('done-pin')).toBeVisible();
      // No name typed: "your source", not the server's address (S8, step 96g2).
      const title = stripIsolates((await page.locator('.onboarding__text').first().textContent()) ?? '');
      expect(title).toBe(ar ? 'تمت إضافة مصدرك.' : 'Your source is ready.');
      expect(title).not.toContain(host.split(':')[0]!);
      const counts = { live: catalog.live.length, movies: catalog.movies.length, series: catalog.series.length };
      for (const [kind, n] of Object.entries(counts)) await expect(page.getByTestId(`done-${kind}`)).toHaveAttribute('data-n', String(n));
      if (ar) {
        for (const kind of Object.keys(counts)) await expect(page.getByTestId(`done-${kind}`)).toHaveText(/^[^A-Za-z]*\p{Script=Arabic}+[^A-Za-z]*$/u);
      } else {
        await expect(page.getByTestId('done-live')).toHaveText(`${counts.live} channels`);
        await expect(page.getByTestId('done-movies')).toHaveText(`${counts.movies} films`);
        await expect(page.getByTestId('done-series')).toHaveText(`${counts.series} series`);
      }
      // "Good to know" (step 96j1, ux-pass L1): OK, Green and Blue under the counts, each dot in its key's own colour
      // (the token's), the symbol at the line's start side (the right in Arabic).
      const tips = page.getByTestId('done-tips');
      await expect(tips).toBeVisible();
      expect(await tips.locator('li').evaluateAll((items) => items.map((li) => li.getAttribute('data-key')))).toEqual(['ok', 'green', 'blue']);
      await expect(tips.locator('li').nth(1)).toHaveText(ar ? 'فتح دليل البرامج' : 'Open the guide');
      const dots = await tips.evaluate((root) => {
        const probe = document.createElement('span');
        probe.style.background = 'var(--color-key-green)';
        root.appendChild(probe);
        const token = getComputedStyle(probe).backgroundColor;
        probe.remove();
        const colour = (key: string): string => getComputedStyle(root.querySelector(`[data-key=${key}] .z-key-hint__dot`)!).backgroundColor;
        const box = (key: string, part: string): DOMRect => root.querySelector(`[data-key=${key}] .z-key-hint__${part}`)!.getBoundingClientRect();
        const cap = root.querySelector<HTMLElement>('.z-key-hint__cap')!;
        // The words' start edges, one per line: they line up (Arabic's keycap word is the widest symbol).
        const starts = Array.from(root.querySelectorAll('.z-key-hint__label'), (label) => {
          const rect = label.getBoundingClientRect();
          return Math.round(document.dir === 'rtl' ? rect.right : rect.left);
        });
        return {
          token,
          green: colour('green'),
          blue: colour('blue'),
          keyLeft: box('green', 'key').left,
          labelLeft: box('green', 'label').left,
          // The keycap's word inside its padding (a 72 px column squeezed Arabic's into it).
          capFits: (() => {
            const range = document.createRange();
            range.selectNodeContents(cap);
            const style = getComputedStyle(cap);
            const inner = cap.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
            return range.getBoundingClientRect().width <= inner + 0.5;
          })(),
          starts,
        };
      });
      expect(dots.capFits).toBe(true);
      expect(new Set(dots.starts).size).toBe(1);
      expect(dots.green).toBe(dots.token);
      expect(dots.green).toMatch(/^rgb\(/);
      expect(dots.blue).not.toBe(dots.green);
      expect(ar ? dots.keyLeft > dots.labelLeft : dots.keyLeft < dots.labelLeft).toBe(true);
      await checkScreen(page, `${locale}-done`);
      // Saved: the answers and the source (its login stays in IndexedDB; not printed here).
      const saved = await storedProfile(page);
      expect(saved?.onboarding).toEqual({ language, disclaimerAt: null, consent: null });
      // What this TV allows is its own answer, never the profile's. (No trial was at stake, so none was asked about.)
      await expect.poll(() => answersOnTv(page)).toEqual({ backup: true, reports: false });
      // (Stored under the host: the titles only say "your source".)
      expect(saved?.sources.map((s) => [s.id, s.type, s.name])).toEqual([['s1', 'xtream', host.split(':')[0]]]);
      // No guide link typed: the guide list is empty (the panel's own guide comes with the login;
      // a typed one is in the list, the M3U test below).
      expect(saved?.v).toBeGreaterThanOrEqual(4);
      expect(saved?.guides).toEqual([]);
      expect(saved?.sources[0]).not.toHaveProperty('epgUrl');
      // Every glyph from the bundled faces (the Arabic face in English: the M3U test's Arabic name).
      const faces = (await renderedFontsUnder(page, '[data-testid=onboarding]')).map((f) => [f.familyName, f.isCustomFont]);
      expect(faces).toContainEqual([LATIN_FACE, true]);
      if (ar) expect(faces).toContainEqual([ARABIC_FACE, true]);
      expect(faces.every(([, custom]) => custom)).toBe(true);

      // Done is the new root: Back offers to exit instead of going back into onboarding.
      await remote.press('BACK');
      await remote.expectFocus('exit/actions/0');
      await remote.press('OK');
      await remote.expectFocus('done/actions/0');
      // "Later": the live screen (step 14a; e2e/live.spec.ts walks it), in the language picked.
      await toStartButton(remote, root);
      await remote.press('OK');
      await expect(page.getByTestId('live')).toHaveAttribute('data-status', 'ready');
      await expect(page.getByTestId('live')).toHaveAttribute('data-language', language);
      // (All but the 18+ channel, locked by default: step 38.)
      await expect(page.locator('[data-testid=rail] .z-chip').first().locator('.z-chip__count')).toHaveText(String(counts.live - 1));
      // A relaunch: the source is stored, so onboarding is skipped.
      await page.reload();
      await expect(page.getByTestId('live')).toHaveAttribute('data-status', 'ready');
      await expect(page.getByTestId('onboarding')).toHaveCount(0);
      await expect(page.getByTestId('live')).toHaveAttribute('data-pending', '0', { timeout: 10_000 });
      expect(errors).toEqual([]);
    });

    test(`a wrong password shows the auth error; Edit details keeps the form, and the fixed login loads (${locale})`, async ({ page }) => {
      const errors = trackErrors(page);
      const remote = new RemoteDriver(page);
      const root = await open(page, locale);
      const ar = language === 'ar';
      await toSource(remote, ar);
      await remote.press('DOWN', 'OK');
      await typeInto(page, root, 'server', host);
      await typeInto(page, root, 'username', U);
      await typeInto(page, root, 'password', 'wrong');
      await remote.expectFocus('form/actions/0');
      await remote.press('OK');
      await expect(page.getByTestId('load-error')).toHaveAttribute('data-code', 'auth', { timeout: 20_000 });
      // What to do next (S8, step 96g2): check the login against the provider's message; Edit details leads.
      await expect(page.getByTestId('load-error')).toHaveText(
        ar
          ? 'لم يقبل مزوّد الخدمة اسم المستخدم وكلمة المرور هذين. طابِقهما مع رسالة مزوّد الخدمة، مع مراعاة الأحرف الكبيرة والصغيرة.'
          : "The provider didn't accept this username and password. Check them against your provider's message; capital letters matter.",
      );
      await remote.expectFocus('loading/actions/0');
      await expect(page.getByTestId('action-0')).toHaveClass(/z-button--primary/);
      await expect(page.getByTestId('action-1')).toHaveClass(/z-button--secondary/);
      // No name typed: "your source".
      expect(stripIsolates((await page.getByTestId('onboarding-title').textContent()) ?? '')).toBe(ar ? 'تعذّرت إضافة مصدرك' : "Couldn't add your source");
      // A failure is still the source step (S7, step 96g4).
      await expectStep(page, 5);
      await checkScreen(page, `${locale}-failed`);
      // Edit details: back on the form, everything typed still there.
      await remote.press('OK');
      await remote.expectFocus('form/actions/0');
      await expect(page.locator('#onboarding-server')).toHaveValue(host);
      await expect(page.locator('#onboarding-password')).toHaveValue('wrong');
      await remote.press('UP');
      await remote.expectFocus('form/fields/2');
      await remote.press('OK');
      await expect(root).toHaveAttribute('data-editing', 'onboarding-password');
      for (let i = 0; i < 'wrong'.length; i++) await page.keyboard.press('Backspace');
      await page.keyboard.type(P);
      await remote.press('OK');
      await remote.expectFocus('form/actions/0');
      await remote.press('OK');
      await expect(root).toHaveAttribute('data-screen', 'done', { timeout: 20_000 });
      await expect(page.getByTestId('done-live')).toHaveAttribute('data-n', String(catalog.live.length));
      // The failed try saved nothing; the second is source s1.
      expect((await storedProfile(page))?.sources.map((s) => s.id)).toEqual(['s1']);
      expect(errors).toEqual([]);
    });

    test(`a server that can't be reached leads with Try again, focused and primary; a typed name titles it (S8, ${locale})`, async ({ page }) => {
      const errors = trackErrors(page);
      const remote = new RemoteDriver(page);
      const root = await open(page, locale);
      const ar = language === 'ar';
      // The M3U form, a link nothing answers on (port 9), and a name.
      await toSource(remote, ar);
      await remote.press('DOWN', 'DOWN', 'OK');
      await remote.expectFocus('form/fields/0');
      await typeInto(page, root, 'playlist', 'http://127.0.0.1:9/list.m3u');
      await remote.go('DOWN', 'form/fields/2');
      await typeInto(page, root, 'name', 'Den');
      await remote.expectFocus('form/actions/0');
      await remote.press('OK');
      await expect(page.getByTestId('load-error')).toHaveAttribute('data-code', 'network', { timeout: 20_000 });
      await remote.expectFocus('loading/actions/1');
      await expect(page.getByTestId('action-1')).toHaveClass(/z-button--primary/);
      await expect(page.getByTestId('action-0')).toHaveClass(/z-button--secondary/);
      expect(stripIsolates((await page.getByTestId('onboarding-title').textContent()) ?? '')).toBe(ar ? 'تعذّرت إضافة Den' : "Couldn't add Den");
      // OK tries again at once: the same link fails the same way, with the focus back on Try again.
      await remote.press('OK');
      await expect(root).toHaveAttribute('data-screen', 'loading');
      await expect(page.getByTestId('load-error')).toHaveAttribute('data-code', 'network', { timeout: 20_000 });
      await remote.expectFocus('loading/actions/1');
      expect(errors).toEqual([]);
    });

    test(`the M3U form: a guide link with a space is refused on the TV, Backspace fixes it, an Arabic name reads right to left (${locale})`, async ({ page }) => {
      const errors = trackErrors(page);
      const remote = new RemoteDriver(page);
      const root = await open(page, locale);
      const ar = language === 'ar';
      // The rows: the phone, Xtream, M3U (step 96f1).
      await toSource(remote, ar);
      await remote.press('DOWN', 'DOWN', 'OK');
      await remote.expectFocus('form/fields/0');
      await expect(page.locator('.z-field')).toHaveCount(3);
      // Step 96f2 (S3): "TV guide link", and no XMLTV in its note.
      await expect(page.getByTestId('field-epg').locator('.z-field__label')).toHaveText(ar ? 'رابط دليل البرامج (اختياري)' : 'TV guide link (optional)');
      await expect(page.getByTestId('field-epg').locator('.z-field__note')).toHaveText(ar ? 'إن أعطاك إياه مزوّد الخدمة' : 'If your provider gave you one');
      await expect(root).not.toContainText('XMLTV');
      // The panel's own M3U link (the mock's test login in it).
      await typeInto(page, root, 'playlist', `${host}/get.php?username=${U}&password=${P}&type=m3u_plus`);
      await remote.expectFocus('form/fields/1');
      // A guide link with a space: refused on the TV, before anything is fetched.
      await typeInto(page, root, 'epg', `${host}/xml tv.php`);
      await remote.expectFocus('form/fields/2');
      await remote.press('DOWN', 'OK');
      await remote.expectFocus('form/fields/1');
      await expect(page.getByTestId('field-epg')).toHaveClass(/is-invalid/);
      await expect(page.getByTestId('field-epg').locator('.z-field__note')).toHaveText(ar ? 'لا يمكن أن يحتوي الرابط على مسافات' : "A link can't contain spaces");
      await checkScreen(page, `${locale}-form-error`);

      // Backspace deletes inside the field (it is Back elsewhere): the form stays.
      await remote.press('OK');
      for (let i = 0; i < 'xml tv.php'.length; i++) await page.keyboard.press('Backspace');
      await page.keyboard.type(`xmltv.php?username=${U}&password=${P}`);
      await remote.press('OK');
      await remote.expectFocus('form/fields/2');
      await expect(page.locator('#onboarding-epg')).toHaveValue(`${host}/xmltv.php?username=${U}&password=${P}`);
      await expect(page.getByTestId('field-epg')).not.toHaveClass(/is-invalid/);
      // A name in Arabic reads right to left in its own field.
      await typeInto(page, root, 'name', 'البيت');
      await expect(page.locator('#onboarding-name')).toHaveAttribute('dir', 'auto');
      await expect(page.locator('#onboarding-playlist')).toHaveAttribute('dir', 'ltr');
      await remote.expectFocus('form/actions/0');
      await remote.press('OK');

      // The source's name is isolated; the guide link is in the guide list (profile version 4 on,
      // step 22b), under the source's id.
      await expect(root).toHaveAttribute('data-screen', 'done', { timeout: 20_000 });
      const title = stripIsolates((await page.locator('.onboarding__text').first().textContent()) ?? '');
      expect(title).toBe(ar ? 'تمت إضافة البيت.' : 'البيت is ready.');
      // Both faces, whatever the language: an Arabic name in the sentence.
      const faces = (await renderedFontsUnder(page, '[data-testid=onboarding]')).map((f) => [f.familyName, f.isCustomFont]);
      expect(faces).toContainEqual([LATIN_FACE, true]);
      expect(faces).toContainEqual([ARABIC_FACE, true]);
      expect(faces.every(([, custom]) => custom)).toBe(true);
      // A panel's get.php link is read through its login and saved as one (step 37a), the name
      // and the guide link the M3U form gave.
      const saved = await storedProfile(page);
      expect(saved?.sources.map((s) => [s.id, s.type, s.name])).toEqual([['s1', 'xtream', 'البيت']]);
      expect(saved?.guides).toEqual([{ id: 's1', url: `http://${host}/xmltv.php?username=${U}&password=${P}` }]);
      expect(errors).toEqual([]);
    });
  }

  test("an expired or a banned account says so: the panel lets them in but serves them nothing", async ({ page }) => {
    const remote = new RemoteDriver(page);
    const root = await open(page, 'en-US');
    await toSource(remote);
    await remote.press('DOWN', 'OK');
    await typeInto(page, root, 'server', host);
    // The mock's test accounts in those states (apps/mock-provider/fixtures/server.yaml).
    await typeInto(page, root, 'username', 'banned');
    await typeInto(page, root, 'password', 'banned-test');
    await remote.expectFocus('form/actions/0');
    await remote.press('OK');
    await expect(page.getByTestId('load-error')).toHaveAttribute('data-code', 'blocked', { timeout: 20_000 });
    await expect(page.getByTestId('load-error')).toHaveText('Your provider has blocked or turned off this account. Contact your provider.');
    // Edit details, then the expired account (three fields: "Add source" is two below the username).
    await remote.press('OK', 'UP', 'UP');
    await remote.expectFocus('form/fields/1');
    await remote.press('OK');
    for (let i = 0; i < 'banned'.length; i++) await page.keyboard.press('Backspace');
    await page.keyboard.type('expired');
    await remote.press('OK', 'OK');
    for (let i = 0; i < 'banned-test'.length; i++) await page.keyboard.press('Backspace');
    await page.keyboard.type('expired-test');
    await remote.press('OK');
    await remote.expectFocus('form/actions/0');
    await remote.press('OK');
    await expect(page.getByTestId('load-error')).toHaveAttribute('data-code', 'expired', { timeout: 20_000 });
    await expect(page.getByTestId('load-error')).toHaveText('This account has expired. Contact your provider.');
    // "Try again" asks the panel again: still expired.
    await remote.press('RIGHT', 'OK');
    await expect(page.getByTestId('load-error')).toHaveAttribute('data-code', 'expired', { timeout: 20_000 });
  });

  test('the language picked comes back after a relaunch before a source is added', async ({ page }) => {
    const remote = new RemoteDriver(page);
    const root = await open(page, 'en-US');
    // Arabic, then "I agree"; the app is closed on "Your choices". (The pick waits for
    // ar.js before the next screen, step 84a2: an OK while it loads picks Arabic again.)
    await remote.press('RIGHT', 'OK');
    await agree(remote, true);
    await remote.expectFocus('used/rows/0');
    await remote.go('OK', 'choices/actions/0');
    await expect.poll(async () => (await storedProfile(page))?.onboarding).toEqual({ language: 'ar', disclaimerAt: null, consent: null });
    await page.reload();
    await expect(root).toHaveAttribute('data-ready', 'true');
    // Onboarding again (no source yet), in Arabic, with العربية focused.
    await remote.expectFocus('language/languages/1');
    await expect(root).toHaveAttribute('data-language', 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar-US');
    // Every title still offers itself: Arabic is the app's language now (its file loaded at the
    // start, step 84a2), English the TV's, so first; then the others in the screen's order.
    await expect(page.locator('[data-testid^="choose-"]')).toHaveText(['Choose your language', 'اختر لغتك', 'Choisissez votre langue', 'Elija su idioma']);
    // The terms were agreed to: they aren't asked about again.
    await remote.go('OK', 'used/rows/0');
    await expect(page.getByTestId('onboarding-title')).toHaveText(AR['used.title']);
  });

  test('picking the other language switches the app live, and Back keeps the choice', async ({ page }) => {
    const remote = new RemoteDriver(page);
    const root = await open(page, 'en-US');
    await remote.press('RIGHT', 'OK');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar-US');
    await expect(root).toHaveAttribute('data-language', 'ar');
    await expect(page.getByTestId('onboarding-title')).toHaveText(AR['agree.title']);
    await remote.press('BACK');
    await remote.expectFocus('language/languages/1');
    // Back on the language screen keeps Arabic until another language is picked.
    await expect(root).toHaveAttribute('data-language', 'ar');
    // In Arabic RIGHT goes back to the start of the row: English.
    await remote.press('RIGHT', 'OK');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
    await expect(page.getByTestId('onboarding-title')).toHaveText('The terms of use in ten points');
  });

  test('Back goes one screen back, through every screen to the exit dialog', async ({ page }) => {
    const remote = new RemoteDriver(page);
    await open(page, 'en-US');
    await toSource(remote);
    await remote.press('DOWN', 'DOWN', 'OK');
    await remote.expectFocus('form/fields/0');
    await expect(page.locator('.z-field')).toHaveCount(3);
    for (const path of ['source/types/2', 'choices/actions/0', 'used/rows/0', 'agree/actions/0', 'language/languages/0', 'exit/actions/0']) {
      await remote.go('BACK', path);
    }
    await expect(page.getByTestId('exit-dialog')).toBeVisible();
  });

  test('a field holds the keys while it is edited: Escape ends the edit and keeps the text', async ({ page }) => {
    const remote = new RemoteDriver(page);
    const root = await open(page, 'en-US');
    await toSource(remote);
    await remote.press('DOWN', 'DOWN', 'OK');
    await remote.press('OK');
    await page.keyboard.type('p.example/a');
    // Arrows left and right move the caret, not the focus; Backspace deletes.
    for (const key of ['ArrowLeft', 'ArrowLeft', 'Backspace', 'ArrowRight']) await page.keyboard.press(key);
    await expect(page.locator('#onboarding-playlist')).toHaveValue('p.exampl/a');
    await remote.expectFocus('form/fields/0');
    await expect(root).toHaveAttribute('data-editing', 'onboarding-playlist');
    await remote.press('BACK');
    await remote.expectFocus('form/fields/0');
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BODY');
    await expect(page.locator('#onboarding-playlist')).toHaveValue('p.exampl/a');
    // ArrowDown ends an edit too, and moves on.
    await remote.press('OK', 'DOWN');
    await remote.expectFocus('form/fields/1');
  });

  test('a pointer click opens a field, and its twin OK key is the same press', async ({ page }) => {
    const remote = new RemoteDriver(page);
    const root = await open(page, 'en-US');
    await toSource(remote);
    await remote.press('DOWN', 'OK');
    // A click within 500 ms of the last OK key would be that key's twin (step 11b).
    await page.waitForTimeout(600);
    await page.getByTestId('field-username').click();
    await remote.expectFocus('form/fields/1');
    await expect(root).toHaveAttribute('data-editing', 'onboarding-username');
    // webOS sends key 13 with the Magic Remote's click: it must not end the edit just opened.
    await remote.press('OK');
    await remote.expectFocus('form/fields/1');
    await expect(root).toHaveAttribute('data-editing', 'onboarding-username');
    await page.keyboard.type('u');
    await remote.press('OK');
    await remote.expectFocus('form/fields/2');
  });

  test('marks every string of ours in en-XA, on every screen, which catches hard-coded text', async ({ page }) => {
    const remote = new RemoteDriver(page);
    const root = await open(page, 'en-XA');
    const check = async (name: string): Promise<void> => {
      expect(await untranslated(page), name).toEqual([]);
      expect(await layout(page), name).toEqual({ scroll: [1920, 1080], outside: [], cut: [] });
    };
    await check('language');
    await shot(page, 'en-XA-language');
    await remote.go('OK', 'agree/points/0');
    await check('agree');
    await shot(page, 'en-XA-agree');
    // The whole text opens over it, its words marked too.
    await remote.go('RIGHT', 'agree/actions/0');
    await remote.go('DOWN', 'agree/actions/1');
    await remote.go('OK', 'about-doc/actions/1');
    await check('the terms');
    await remote.go('BACK', 'agree/actions/1');
    await remote.go('UP', 'agree/actions/0');
    await remote.go('OK', 'used/rows/0');
    await check('used');
    // This browser gives no ID: the notice under the rows.
    await remote.go('DOWN', 'used/rows/1');
    await remote.press('OK');
    await expect(page.getByTestId('used-notice')).toHaveAttribute('data-notice', 'no-id');
    await remote.expectFocus('used/rows/0');
    await check('used-notice');
    await shot(page, 'en-XA-used');
    await remote.go('OK', 'choices/actions/0');
    await check('choices');
    await shot(page, 'en-XA-choices');
    await remote.go('OK', 'source/types/0');
    await check('source');
    await remote.press('DOWN', 'OK');
    await remote.press('DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'OK');
    await expect(page.getByTestId('field-server')).toHaveClass(/is-invalid/);
    await check('form');
    await shot(page, 'en-XA-form-error');
    // The backup code's screen (step 32d3c), the source screen's last row, with a problem under its field.
    await remote.go('BACK', 'source/types/1');
    await remote.press('DOWN', 'DOWN');
    await remote.go('OK', 'restore-code/field/0');
    await remote.go('DOWN', 'restore-code/actions/0');
    await remote.go('OK', 'restore-code/field/0');
    await expect(page.getByTestId('restore-code')).toHaveAttribute('data-problem', 'required');
    await check('restore-code');
    await shot(page, 'en-XA-restore-code');
    // The same check in English finds our strings, so it can fail.
    await open(page, 'en-US');
    // (The terms were agreed to above: "New here" comes next.)
    await remote.go('OK', 'used/rows/0');
    expect(await untranslated(page)).toEqual(expect.arrayContaining(['Is Lablo new on this TV?']));
    await expect(root).toHaveAttribute('data-language', 'en');
  });
});
