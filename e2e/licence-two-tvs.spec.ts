import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { deriveHouseholdKey, householdKeys, sealSeatLabel, toBase64Url } from '@lablo/crypto';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { devSignedAnswer } from '../tools/engines/src/config';
import { LICENCE_CHECK_PATH, LICENCE_HOUSEHOLD_PATH, LICENCE_SEATS_PATH, LICENCE_SEAT_PATH, LICENCE_SEAT_REMOVE_PATH, lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { leaks } from './no-plaintext';
import { addXtreamAndWatch, settled } from './onboard';
import { checkNow, focus, licence, linkFromCard, makeCode, openTvs, removeRow, secondContext, sendTo, shownLinkCode, text, tvOn, tvRows } from './two-tvs';
import { answerShare } from './tv-answers';

/**
 * RELAY step 73c: two TVs, each in a browser context of its own (its own IndexedDB, so its own TV
 * key), against one e2e config server: a config whose rule locks every TV, its licence stand-in
 * (households as the server keeps them, a household's licence answered to its seated TVs, as the
 * server's `tokenFor`) and its pairing stand-in. Twice: TV A in English with TV B in Arabic, and
 * the other way round.
 *
 * - **A** makes a Lablo code (73a). Its household gets a Home licence and four other TVs (the
 *   test seals their labels): five seats. From here the checks say a TV's own trial is over, and A
 *   is licensed by its household.
 * - **B**, its trial over, is on the lock card. "I already have a licence": a link code.
 * - **A sixth TV is refused:** A's Your TVs › "Add a TV" sends the code to B's link session; B's
 *   join is a sixth seat (409): B says the code has 5 TVs, A says so in its own words.
 * - **The two link:** A removes one of the others; B shows a new code; A sends again: B joins, its
 *   card closes, licensed by the household; A says "TV added" and lists five TVs, B last.
 * - **A removed TV locks at its next check:** A removes B. B's token holds until its next check,
 *   which answers its own lock: the card again. A's next check: still licensed, four TVs.
 * - **No plaintext:** the code, its key, its label key and every label are in no licence request
 *   and no pairing payload.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const DAY = 86_400_000;
/** The household's four other TVs (their labels sealed by the test); the first is removed to make room. */
const OTHERS = ['Living room TV', 'غرفة النوم', 'Kitchen TV', 'Office TV'];
/** Both TVs' label (the desktop's model). */
const LABEL = 'Desktop browser';

let app: MockServer;
let host: string;
let config: ConfigServer;

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
  config = await startConfigServer('');
  config.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));
});
test.afterAll(async () => {
  await app.close();
  await config.close();
});
test.afterEach(() => {
  config.licence.next = null;
  config.licence.household = null;
  config.licence.join = null;
  config.licence.households.clear();
});

for (const [localeA, localeB] of [
  ['en-US', 'ar-SA'],
  ['ar-SA', 'en-US'],
] as const) {
  test(`two TVs: a sixth refused, then linked; removed, it locks at its next check (A ${localeA}, B ${localeB})`, async ({ page, browser }) => {
    test.setTimeout(420_000);
    const a = tvOn('A', page, localeA);
    const context = await secondContext(browser);
    try {
      const b = tvOn('B', await context.newPage(), localeB);
      const shot = (tv: typeof a, what: string) => tv.page.screenshot({ path: path.join(SHOTS, `licence-two-tvs-${a.tag}${b.tag}-${tv.name.toLowerCase()}-${what}.png`) });
      const from = config.licence.requests.length;
      const sessions = config.pair.sessions.length;
      const query = (tv: typeof a) => `locale=${tv.locale}&api=${encodeURIComponent(config.origin)}`;
      config.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
      let code = '';
      let key: Uint8Array = new Uint8Array();
      let keys = householdKeys(new Uint8Array(32));
      let first = '';

      await test.step('A makes a Lablo code; its household gets a Home licence and four other TVs: A licensed, five TVs', async () => {
        const live = await addXtreamAndWatch(a.remote, { host, username: U, password: P }, query(a));
        await settled(live);
        await expect.poll(() => licence(a.page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);
        code = await makeCode(a);
        key = await deriveHouseholdKey(code);
        keys = householdKeys(key);
        config.licence.licensed(keys.householdId, { kind: 'home' });
        OTHERS.forEach((label) => config.licence.seat(keys.householdId, keys.auth, sealSeatLabel(label, keys.labelKey)));
        // From here a check says the TV's own trial is over: a TV with no seat is locked.
        config.licence.next = { state: 'locked' };
        expect(await checkNow(a.page)).toMatchObject({ state: 'licensed', seats: 5, household: true });
        await expect.poll(() => text(a.page, 'licence-heading')).toBe(a.words['licence.home']);
      });

      await test.step('B, its trial over, is on the lock card; "I already have a licence": a link code', async () => {
        // (No answer while it starts: a lock that came before the live list painted would race the onboarding's last checks.)
        config.licence.next = null;
        const live = await addXtreamAndWatch(b.remote, { host, username: U, password: P }, query(b));
        await settled(live);
        await expect.poll(() => licence(b.page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
        config.licence.next = { state: 'locked' };
        await expect.poll(() => checkNow(b.page).then((v) => v?.state ?? null), { timeout: 15_000 }).toBe('locked');
        await expect.poll(() => focus(b.page), { timeout: 15_000 }).toBe('licence-lock/actions/0');
        first = await linkFromCard(b);
        expect(config.pair.sessions.find((s) => s.code === first)?.purpose).toBe('link');
      });

      await test.step('A sends the code to B: a sixth TV, refused; each TV says so in its own words', async () => {
        await openTvs(a, 5);
        expect(await tvRows(a.page)).toEqual([[LABEL, true], ...OTHERS.map((label): [string, boolean] => [label, false])]);
        await sendTo(a, first);
        const link = b.page.getByTestId('licence-link');
        await expect(link).toHaveAttribute('data-notice', 'full', { timeout: 60_000 });
        expect(await text(b.page, 'licence-link-notice')).toBe(b.words['licence.joinFull']);
        await expect(link).toHaveAttribute('data-sent', 'full', { timeout: 15_000 });
        await expect(a.page.getByTestId('licence-add-tv')).toHaveAttribute('data-notice', 'full', { timeout: 30_000 });
        expect(await text(a.page, 'licence-add-tv-notice')).toBe(a.words['licence.addTvFull']);
        // The stand-in refused B's join (409): five seats still, none of them B's.
        expect(config.licence.requests.slice(from).filter((r) => r.path === LICENCE_SEAT_PATH).map((r) => r.status)).toEqual([409]);
        expect(config.licence.households.get(keys.householdId)?.seats.length).toBe(5);
        expect(await licence(b.page)).toMatchObject({ state: 'locked', seats: 0, household: false });
        await shot(a, 'full');
        await shot(b, 'full');
      });

      await test.step('A frees a seat; B shows a new code; A sends again: B joins and its card closes; A: "TV added", five TVs', async () => {
        await a.remote.press('BACK');
        await expect.poll(() => focus(a.page)).toMatch(/^licence-tvs\//);
        await removeRow(a, 1, 4);
        expect((await tvRows(a.page)).map(([name]) => name)).toEqual([LABEL, ...OTHERS.slice(1)]);
        await b.remote.expectFocus('licence-link/actions/0');
        await b.remote.go(b.next, 'licence-link/actions/1');
        expect(await text(b.page, 'licence-link-new-code')).toBe(b.words['licence.newLinkCode']);
        await b.remote.press('OK');
        const second = await shownLinkCode(b);
        expect(second).not.toBe(first);
        await sendTo(a, second);
        // B: joined, licensed by the household; the link screen closes, the question shows over the card, which goes after it.
        await b.remote.expectFocus('licence-share/actions/0', 60_000);
        await shot(b, 'share');
        await answerShare(b.remote, false, b.next);
        await expect.poll(() => focus(b.page)).toMatch(/^live\//);
        await expect(b.page.getByTestId('channels')).toBeVisible();
        expect(await licence(b.page)).toMatchObject({ state: 'licensed', seats: 5, household: true });
        // A: "TV added"; the licence ran.
        const added = a.page.getByTestId('licence-add-tv');
        await expect(added).toHaveAttribute('data-phase', 'added', { timeout: 30_000 });
        expect(await text(a.page, 'licence-add-tv-title')).toBe(a.words['licence.addTvAdded']);
        await expect.poll(() => licence(a.page).then((v) => (v === null ? null : [v.state, v.seats])), { timeout: 15_000 }).toEqual(['licensed', 5]);
        await shot(a, 'added');
        await a.remote.press('OK');
        await expect.poll(() => focus(a.page)).toMatch(/^licence-tvs\//);
        await expect(a.page.getByTestId('licence-tvs')).toHaveAttribute('data-count', '5', { timeout: 15_000 });
        expect(await tvRows(a.page)).toEqual([[LABEL, true], ...OTHERS.slice(1).map((label): [string, boolean] => [label, false]), [LABEL, false]]);
        expect(config.pair.sessions.find((s) => s.code === second)?.status).toBe('joined');
      });

      await test.step('A removes B: B locks at its next check, A stays licensed', async () => {
        await removeRow(a, 4, 4);
        expect(await tvRows(a.page)).toEqual([[LABEL, true], ...OTHERS.slice(1).map((label): [string, boolean] => [label, false])]);
        await expect.poll(() => licence(a.page).then((v) => (v === null ? null : [v.state, v.seats])), { timeout: 15_000 }).toEqual(['licensed', 4]);
        // B's token holds until its next check.
        expect(await licence(b.page)).toMatchObject({ state: 'licensed' });
        expect(await checkNow(b.page)).toMatchObject({ state: 'locked', seats: 0 });
        await expect.poll(() => focus(b.page), { timeout: 15_000 }).toBe('licence-lock/actions/0');
        await expect(b.page.getByTestId('licence-lock')).toHaveAttribute('data-reason', 'over');
        expect(await text(b.page, 'licence-lock-title')).toBe(b.words['licence.locked']);
        await expect(b.page.getByTestId('channels')).toHaveCount(0);
        await shot(b, 'locked');
        // A's next check: still licensed.
        expect(await checkNow(a.page)).toMatchObject({ state: 'licensed', seats: 4 });
      });

      await test.step('no plaintext: the code, its key, its label key and every label in no licence request and no pairing payload', async () => {
        const groups = code.replace(/(.{4})(?=.)/g, '$1 ');
        const needles = [code, code.toLowerCase(), groups, toBase64Url(key), toBase64Url(keys.labelKey), LABEL, ...OTHERS];
        const mine = config.pair.sessions.slice(sessions);
        expect(mine.map((s) => [s.purpose, s.posted.length, s.status])).toEqual([
          ['link', 1, 'full'],
          ['link', 1, 'joined'],
        ]);
        for (const session of mine) expect(leaks(JSON.stringify(session.posted), needles)).toEqual([]);
        const requests = config.licence.requests.slice(from);
        expect(new Set(requests.map((r) => r.path))).toEqual(new Set([LICENCE_CHECK_PATH, LICENCE_HOUSEHOLD_PATH, LICENCE_SEATS_PATH, LICENCE_SEAT_REMOVE_PATH, LICENCE_SEAT_PATH]));
        for (const request of requests) expect(leaks(JSON.stringify(request.body), needles), request.path).toEqual([]);
      });
      expect(a.errors).toEqual([]);
      expect(b.errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
