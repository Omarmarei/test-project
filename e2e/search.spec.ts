import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { chooseAll } from './search-steps';

/**
 * The search screen (RELAY step 28a; tiles and the kind filter, step 92d) by keys, in English and
 * Arabic, over the mock's panel. The header's "Search" (between "Series" and "Settings") opens it
 * on the field; OK opens the keyboard, and each change of the text searches each kind on its own:
 * - "lablo test", with "All": a row per kind, each titled with its count: Channels (8 logos, six
 *   in view), Movies, Series; two rows in view, the third comes as the focus goes down. OK on
 *   "Lablo Test FR - Mire" plays it, and Back returns to its tile;
 * - the filter buttons at the field's end (All, Live, Movies, Series): OK on one searches the
 *   typed text again in that kind alone, as a grid (6 channels or 8 posters across), the focus
 *   staying on the button; "All" brings the rows back;
 * - "الاخباريه" (no hamza, a final ه): the Arabic news channel "قناة الاختبار الإخبارية";
 * - "اختبار": a channel, a movie and a show, a row each; OK on the show opens its details, Back
 *   returns;
 * - "sintel": the movie alone; OK opens its details;
 * - "zzzz": nothing, and the field's line says so.
 * Back goes from the results or the filters to the field, and from the field to the header's
 * "Search". Every box is inside the title-safe area and none of our words is cut. Screenshots in
 * artifacts/screenshots.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const SAFE = { left: 96, top: 54, right: 1824, bottom: 1026 };

const SAYS = {
  en: {
    open: 'Search',
    field: 'Channels, movies and series',
    hint: 'Part of a name, in any language',
    none: 'Nothing has these words.',
    count: (n: number) => `${n} ${n === 1 ? 'result' : 'results'}`,
    filters: ['All', 'Channels', 'Movies', 'Series'],
    rows: { live: 'Channels', movie: 'Movies', series: 'Series' },
    recent: 'Recent searches',
    recentClear: 'Clear recent searches',
  },
  ar: {
    open: 'البحث',
    field: 'القنوات والأفلام والمسلسلات',
    hint: 'جزء من الاسم، بأي لغة',
    none: 'لا يوجد ما يحتوي هذه الكلمات.',
    count: (n: number) => (n === 0 ? 'لا توجد نتائج' : n === 1 ? 'نتيجة واحدة' : n === 2 ? 'نتيجتان' : n <= 10 ? `${n} نتائج` : `${n} نتيجة`),
    filters: ['الكل', 'القنوات', 'أفلام', 'مسلسلات'],
    rows: { live: 'القنوات', movie: 'الأفلام', series: 'المسلسلات' },
    recent: 'عمليات البحث الأخيرة',
    recentClear: 'مسح عمليات البحث الأخيرة',
  },
} as const;

/** "lablo test"'s channels, as ranked: the names starting with the words, then those holding them as words. */
const CHANNELS = [
  'Lablo Test 1 SMPTE',
  'Lablo Test 2 Clock',
  'Lablo Test FR - Mire',
  'Lablo Test 1 SMPTE',
  'Lablo Kids Test',
  'Lablo Sports Test HD',
  'Lablo Sports Test FHD',
  'Lablo Radio Test',
];
const MOVIE = 'Lablo Test Pattern 4K HEVC';
const SHOW = 'Lablo Test Series';

const WIDE_LOGO = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100"><rect width="400" height="100" fill="#d8dee6"/><rect x="12" y="12" width="76" height="76" fill="#2a9d8f"/></svg>';
const POSTER = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><rect width="300" height="450" fill="#5b4a8a"/><circle cx="150" cy="170" r="80" fill="#e9c46a"/></svg>';

/** The marks and isolates the i18n runtime puts around a message's arguments (core's `isolateText`). */
const MARKS = new RegExp(`[${String.fromCharCode(0x200e, 0x200f, 0x2066, 0x2067, 0x2068, 0x2069)}]`, 'g');

interface Row {
  readonly kind: string;
  readonly name: string;
  readonly n: number;
  readonly tiles: string[];
}

interface Drawn {
  readonly rows: Row[];
  /** One kind's grid: its tiles' names, in order. */
  readonly grid: string[];
  readonly filters: { name: string; selected: boolean }[];
  readonly count: string;
  readonly hint: string;
  /** Each tile's image, drawn or not: `<test id>:<natural width>` (0 until drawn, or none). */
  readonly images: string[];
  readonly outside: string[];
  readonly cut: string[];
}

/** The screen as drawn, read in one go. */
function readSearch(page: Page): Promise<Drawn> {
  return page.evaluate(
    ({ safe, marks }) => {
      const strip = new RegExp(marks, 'g');
      const root = document.querySelector('[data-testid=search-screen]')!;
      const name = (el: Element): string => `${el.className}: ${(el.textContent ?? '').slice(0, 30)}`;
      const outside: string[] = [];
      root.querySelectorAll('.search__header, .search__title, .search__count, .search__field, .z-field__box, .search__filters, .z-chip, .search__shelf, .search__shelf-title, .z-tile').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.left < safe.left - 0.5 || r.top < safe.top - 0.5 || r.right > safe.right + 0.5 || r.bottom > safe.bottom + 0.5) outside.push(name(el));
      });
      const cut = Array.from(root.querySelectorAll('.search__title, .search__count, .z-field__label, .z-field__note, .z-chip__label, .search__shelf-name, .search__shelf-count'))
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map(name);
      const titles = (box: Element): string[] =>
        Array.from(box.querySelectorAll('.z-tile'))
          .sort((a, b) => Number(a.closest('[data-index]')?.getAttribute('data-index')) - Number(b.closest('[data-index]')?.getAttribute('data-index')))
          .map((tile) => tile.querySelector('.z-tile__title')?.textContent ?? '');
      return {
        rows: Array.from(root.querySelectorAll('.search__shelf')).map((shelf) => ({
          kind: (shelf.getAttribute('data-testid') ?? '').replace('search-row-', ''),
          name: shelf.querySelector('.search__shelf-name')?.textContent ?? '',
          n: Number(shelf.querySelector('.search__shelf-count')?.getAttribute('data-n')),
          tiles: titles(shelf),
        })),
        grid: Array.from(root.querySelectorAll('[data-testid=search-results]')).flatMap(titles),
        filters: Array.from(root.querySelectorAll('.search__filters .z-chip')).map((chip) => ({ name: chip.textContent ?? '', selected: chip.classList.contains('is-selected') })),
        count: (root.querySelector('.search__count')?.textContent ?? '').replace(strip, ''),
        hint: root.querySelector('.z-field__note')?.textContent ?? '',
        images: Array.from(root.querySelectorAll('.z-tile')).map((tile) => {
          const img = tile.querySelector<HTMLImageElement>('.z-tile__image');
          return `${tile.getAttribute('data-testid')}:${img === null ? 'none' : img.naturalWidth}`;
        }),
        outside,
        cut,
      };
    },
    { safe: SAFE, marks: MARKS.source },
  );
}

/** OK on the field, its text replaced by `text` on the desktop keyboard, the answer in; then OK (the keyboard's done: down to the first tile, if any). */
async function searchFor(remote: RemoteDriver, root: Locator, text: string, results: number, first: string): Promise<void> {
  await remote.go('OK', 'search/field/0');
  await expect(root).toHaveAttribute('data-editing', 'search-field');
  await remote.page.keyboard.press('Control+A');
  await remote.page.keyboard.press('Backspace');
  await remote.page.keyboard.type(text);
  await expect(root).toHaveAttribute('data-answered', text);
  await expect(root).toHaveAttribute('data-count', String(results));
  await settled(root);
  await remote.press('OK');
  await expect(root).toHaveAttribute('data-editing', '');
  await remote.expectFocus(first);
}

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), animations: 'disabled' });
}

let app: MockServer;
let host: string;

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

test.describe('the search screen by keys (RELAY steps 28a and 92d)', () => {
  for (const [locale, language] of [
    ['en-US', 'en'],
    ['ar-SA', 'ar'],
  ] as const) {
    test(`rows and filters, a channel played, a show's and a movie's details, nothing found, recent searches (${locale})`, async ({ page }) => {
      test.setTimeout(150_000);
      const errors = trackErrors(page);
      const says = SAYS[language];
      const forward = language === 'ar' ? 'LEFT' : 'RIGHT';
      const back = language === 'ar' ? 'RIGHT' : 'LEFT';
      const filters = (selected: number) => says.filters.map((name, i) => ({ name, selected: i === selected }));
      // The images: a wide logo for each channel, a poster for each movie and show (the mock's are 1x1).
      await page.route('**/images/*.png', (route) =>
        route.fulfill({ contentType: 'image/svg+xml', body: /\/channel-/.test(route.request().url()) ? WIDE_LOGO : POSTER }),
      );
      const remote = new RemoteDriver(page);
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
      await settled(live);

      // The header: "Search" (a magnifier since step 28b1, named for screen readers) between "Home" and "Settings", all six buttons inside the header's end.
      await remote.go('UP', 'live/header/0');
      await remote.go(forward, 'live/header/1');
      await remote.go(forward, 'live/header/2');
      await remote.go(forward, 'live/header/3');
      await remote.go(forward, 'live/header/4');
      await expect(page.getByTestId('live-search')).toHaveAttribute('aria-label', says.open);
      await expect(page.getByTestId('live-search').locator('svg')).toBeVisible();
      await expect(page.getByTestId('live-search')).toHaveAttribute('data-state', 'focused');
      // Focused, its name under it on an opaque plate, inside the safe area (step 96n2, W3); the only text it has.
      const caption = page.getByTestId('live-search').locator('.z-button__caption');
      await expect(caption).toHaveText(says.open);
      await expect(page.getByTestId('live-search')).toHaveText(says.open);
      await expect(page.locator('.live__end .z-button__caption')).toHaveCount(1);
      const plate = await caption.evaluate((el) => ({ box: el.getBoundingClientRect().toJSON() as { left: number; right: number; top: number; bottom: number }, button: el.parentElement!.getBoundingClientRect().bottom, background: getComputedStyle(el).backgroundColor }));
      expect(plate.box.top).toBeGreaterThan(plate.button);
      expect(plate.box.left).toBeGreaterThanOrEqual(SAFE.left);
      expect(plate.box.right).toBeLessThanOrEqual(SAFE.right);
      expect(plate.background).toMatch(/^rgb\(/);
      // Drawn over what lies under it (the preview box below the header): the caption is the topmost
      // element at its centre. It ignores pointer events, so it takes them for the probe alone.
      const onTop = await caption.evaluate((el) => {
        const r = el.getBoundingClientRect();
        (el as HTMLElement).style.pointerEvents = 'auto';
        const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
        (el as HTMLElement).style.pointerEvents = '';
        return hit !== null && (hit === el || el.contains(hit)) ? 'caption' : `${hit?.tagName ?? 'none'}.${String(hit?.className ?? '')}`;
      });
      expect(onTop).toBe('caption');
      // In the page's text colour, not the focused button's dark on-focus one (leg 600's shot: dark
      // on the dark plate, as if dimmed).
      const colours = await caption.evaluate((el) => ({ caption: getComputedStyle(el).color, page: getComputedStyle(document.body).color, button: getComputedStyle(el.parentElement!).color }));
      expect(colours.caption).toBe(colours.page);
      expect(colours.caption).not.toBe(colours.button);
      const buttons = await page.locator('.live__end .z-button').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as { left: number; right: number; top: number }));
      expect(buttons).toHaveLength(6);
      for (const b of buttons) {
        expect(b.left).toBeGreaterThanOrEqual(SAFE.left);
        expect(b.right).toBeLessThanOrEqual(SAFE.right);
        expect(b.top).toBe(buttons[0]!.top);
      }
      // In reading order: "Search" after "Series", before "Settings".
      const order = buttons.map((b) => b.left);
      expect(language === 'ar' ? order.slice().sort((a, b) => b - a) : order.slice().sort((a, b) => a - b)).toEqual(order);
      await shot(page, `search-header-${locale}`);

      // The screen opens on the field, nothing typed, "Live" chosen among the filters at the field's end (opened from Live, on
      // "All channels": the kind alone, no category's line; step 92e). Then "All".
      await remote.go('OK', 'search/field/0');
      const root = page.getByTestId('search-screen');
      await expect(root).toHaveAttribute('data-status', 'idle');
      await expect(root).toHaveAttribute('data-language', language);
      await expect(root).toHaveAttribute('data-filter', 'live');
      await expect(root).toHaveAttribute('data-scoped', 'false');
      await expect(page.getByTestId('search-scope')).toHaveCount(0);
      await expect(root.locator('h1')).toHaveText(says.open);
      await expect(page.getByTestId('search-field').locator('label')).toHaveText(says.field);
      let drawn = await readSearch(page);
      expect(drawn.filters).toEqual(filters(1));
      await chooseAll(remote, language === 'ar');
      drawn = await readSearch(page);
      expect(drawn.hint).toBe(says.hint);
      expect(drawn.rows).toEqual([]);
      expect(drawn.grid).toEqual([]);
      expect(drawn.filters).toEqual(filters(0));
      expect(drawn.outside).toEqual([]);
      expect(drawn.cut).toEqual([]);
      // The filters level with the field's box, after it in reading order.
      const box = (await page.getByTestId('search-field').locator('.z-field__box').boundingBox())!;
      const chips = await page.locator('.search__filters .z-chip').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as { left: number; right: number; top: number; height: number }));
      for (const chip of chips) {
        expect(Math.round(chip.top + chip.height / 2)).toBe(Math.round(box.y + box.height / 2));
        if (language === 'ar') expect(chip.right).toBeLessThanOrEqual(box.x);
        else expect(chip.left).toBeGreaterThanOrEqual(box.x + box.width);
      }
      await shot(page, `search-${locale}`);

      // "lablo test": a row per kind, each with its count; two rows in view (Channels and Movies), six logos across.
      await searchFor(remote, root, 'lablo test', CHANNELS.length + 2, 'search/live/0');
      await expect(root).toHaveAttribute('data-total', String(CHANNELS.length + 2));
      await expect(root).toHaveAttribute('data-rows', 'live movie series');
      await expect(root).toHaveAttribute('data-top', '0');
      drawn = await readSearch(page);
      expect(drawn.count).toBe(says.count(CHANNELS.length + 2));
      expect(drawn.rows).toEqual([
        { kind: 'live', name: says.rows.live, n: CHANNELS.length, tiles: CHANNELS.slice(0, 6) },
        { kind: 'movie', name: says.rows.movie, n: 1, tiles: [MOVIE] },
      ]);
      expect(drawn.grid).toEqual([]);
      expect(drawn.outside).toEqual([]);
      expect(drawn.cut).toEqual([]);
      // The logos and the poster drawn (the mock's are 400 and 300 px wide).
      expect(drawn.images).toEqual([...CHANNELS.slice(0, 6).map((_, i) => `result-live-${i}:400`), 'result-movie-0:300']);
      // (Western digits in Arabic too, ADR-011.)
      await expect(page.getByTestId('search-row-live-count')).toHaveText('8');
      // Each channel's number in its badge corner, as the live list's (step 96p2, W7): the two "Lablo Test 1 SMPTE" told apart.
      const numbers = await Promise.all([0, 1, 2, 3, 4, 5].map((i) => page.getByTestId(`result-live-${i}`).locator('.search__number').textContent()));
      expect(numbers).toEqual(['1', '2', '10', '12', '5', '6']);
      // The programme on now under the name: the provider's text, in its own direction.
      const onNow = page.getByTestId('result-live-0').locator('.z-tile__subtitle');
      await expect(onNow).toHaveAttribute('dir', 'auto');
      await expect(onNow).toHaveText(/\S/);
      // The number clear of the logo, and both lines inside the tile.
      const tile0 = await page.getByTestId('result-live-0').evaluate((tile) => {
        const box = (el: Element | null): DOMRect => el!.getBoundingClientRect();
        const t = box(tile);
        const logo = tile.querySelector<HTMLImageElement>('.z-tile__image')!;
        const style = getComputedStyle(logo);
        // The logo's content box: inside its padding.
        const content = { left: box(logo).left + parseFloat(style.paddingLeft), right: box(logo).right - parseFloat(style.paddingRight), bottom: box(logo).bottom - parseFloat(style.paddingBottom) };
        const number = box(tile.querySelector('.search__number'));
        const lines = [box(tile.querySelector('.z-tile__title')), box(tile.querySelector('.z-tile__subtitle'))];
        return {
          numberClear: document.documentElement.dir === 'rtl' ? number.left >= content.right - 0.5 : number.right <= content.left + 0.5,
          logoAbove: content.bottom <= lines[0]!.top + 0.5,
          linesInside: lines.every((l) => l.top >= t.top - 0.5 && l.bottom <= t.bottom + 0.5),
        };
      });
      expect(tile0).toEqual({ numberClear: true, logoAbove: true, linesInside: true });
      // "Lablo Sports Test HD" keeps its "HD" after the name (step 96p2: the head is what a cut shortens).
      const kept = await page.getByTestId('result-live-5').evaluate((tile) => {
        const title = tile.querySelector('.z-tile__title')!.getBoundingClientRect();
        const head = tile.querySelector('.z-tile__head')!.getBoundingClientRect();
        const tail = tile.querySelector('.z-tile__tail')!;
        const end = tail.getBoundingClientRect();
        return { tail: tail.textContent, inside: end.left >= title.left - 0.5 && end.right <= title.right + 0.5, after: head.right <= end.left + 0.5 };
      });
      expect(kept).toEqual({ tail: ' HD', inside: true, after: true });
      await shot(page, `search-results-${locale}`);
      // Along the channels' row: the view follows to the last two.
      for (let i = 1; i < CHANNELS.length; i += 1) await remote.go(forward, `search/live/${i}`);
      await settled(root);
      drawn = await readSearch(page);
      expect(drawn.rows[0]!.tiles.slice(-2)).toEqual(CHANNELS.slice(-2));
      expect(drawn.outside).toEqual([]);

      // OK on "Lablo Test FR - Mire": it plays; Back returns to its tile.
      for (let i = CHANNELS.length - 2; i >= 2; i -= 1) await remote.go(back, `search/live/${i}`);
      await remote.go('OK', 'player/actions/1');
      await expect(page.getByTestId('player-name')).toHaveText('Lablo Test FR - Mire');
      await remote.go('BACK', 'search/live/2');
      await expect(root).toHaveAttribute('data-answered', 'lablo test');

      // DOWN to the movies, then the series: the rows move up by one; UP back to the channels and the field.
      await remote.go('DOWN', 'search/movie/0');
      await expect(root).toHaveAttribute('data-top', '0');
      await remote.go('DOWN', 'search/series/0');
      await expect(root).toHaveAttribute('data-top', '1');
      await settled(root);
      drawn = await readSearch(page);
      expect(drawn.rows.map((r) => [r.kind, r.name, r.n, r.tiles])).toEqual([
        ['movie', says.rows.movie, 1, [MOVIE]],
        ['series', says.rows.series, 1, [SHOW]],
      ]);
      expect(drawn.outside).toEqual([]);
      expect(drawn.images).toEqual(['result-movie-0:300', 'result-series-0:300']);
      await shot(page, `search-rows-down-${locale}`);
      await remote.go('UP', 'search/movie/0');
      await expect(root).toHaveAttribute('data-top', '1');
      await remote.go('UP', 'search/live/2');
      await expect(root).toHaveAttribute('data-top', '0');
      await remote.go('UP', 'search/field/0');

      // The filters: after the field; OK on "Live" lists the channels alone as a grid, the focus staying on the button.
      await remote.go(forward, 'search/filters/0');
      await remote.go(forward, 'search/filters/1');
      await remote.go('OK', 'search/filters/1');
      await expect(root).toHaveAttribute('data-filter', 'live');
      await expect(root).toHaveAttribute('data-layout', 'live');
      await expect(root).toHaveAttribute('data-count', String(CHANNELS.length));
      await expect(root).toHaveAttribute('data-answered', 'lablo test');
      await settled(root);
      drawn = await readSearch(page);
      expect(drawn.filters).toEqual(filters(1));
      expect(drawn.rows).toEqual([]);
      expect(drawn.grid).toEqual(CHANNELS);
      expect(drawn.count).toBe(says.count(CHANNELS.length));
      expect(drawn.outside).toEqual([]);
      expect(drawn.cut).toEqual([]);
      await shot(page, `search-live-${locale}`);
      // DOWN into the grid (six across), down a line, UP twice to the field; Back from the grid also goes to the field.
      await remote.go('DOWN', 'search/results/0');
      await remote.go('DOWN', 'search/results/6');
      await remote.go('UP', 'search/results/0');
      await remote.go('UP', 'search/field/0');
      await remote.go('DOWN', 'search/results/0');
      await remote.go('BACK', 'search/field/0');

      // "Movies" and "Series": a poster each; "All": the rows again. Back from the filters goes to the field.
      await remote.go(forward, 'search/filters/1');
      await remote.go(forward, 'search/filters/2');
      await remote.go('OK', 'search/filters/2');
      await expect(root).toHaveAttribute('data-layout', 'movie');
      await settled(root);
      drawn = await readSearch(page);
      expect(drawn.filters).toEqual(filters(2));
      expect(drawn.grid).toEqual([MOVIE]);
      expect(drawn.count).toBe(says.count(1));
      await shot(page, `search-movie-${locale}`);
      await remote.go(forward, 'search/filters/3');
      await remote.go('OK', 'search/filters/3');
      await expect(root).toHaveAttribute('data-layout', 'series');
      await settled(root);
      drawn = await readSearch(page);
      expect(drawn.grid).toEqual([SHOW]);
      expect(drawn.outside).toEqual([]);
      await shot(page, `search-series-${locale}`);
      await remote.go(back, 'search/filters/2');
      await remote.go(back, 'search/filters/1');
      await remote.go(back, 'search/filters/0');
      await remote.go('OK', 'search/filters/0');
      await expect(root).toHaveAttribute('data-layout', 'all');
      await expect(root).toHaveAttribute('data-rows', 'live movie series');
      await settled(root);
      drawn = await readSearch(page);
      expect(drawn.filters).toEqual(filters(0));
      expect(drawn.rows.map((r) => r.kind)).toEqual(['live', 'movie']);
      await remote.go('BACK', 'search/field/0');

      // Arabic letter forms folded: no hamza and a final ه find "الإخبارية"; the one row.
      await searchFor(remote, root, 'الاخباريه', 1, 'search/live/0');
      await expect(root).toHaveAttribute('data-rows', 'live');
      drawn = await readSearch(page);
      expect(drawn.count).toBe(says.count(1));
      expect(drawn.rows).toEqual([{ kind: 'live', name: says.rows.live, n: 1, tiles: ['قناة الاختبار الإخبارية'] }]);

      // "اختبار": a channel, a movie and a show with it, a row each.
      await remote.go('BACK', 'search/field/0');
      await searchFor(remote, root, 'اختبار', 3, 'search/live/0');
      await expect(root).toHaveAttribute('data-rows', 'live movie series');
      drawn = await readSearch(page);
      expect(drawn.rows.map((r) => [r.kind, r.tiles])).toEqual([
        ['live', ['قناة الاختبار الإخبارية']],
        ['movie', ['اختبار الصوت المتعدد']],
      ]);
      expect(drawn.cut).toEqual([]);
      await shot(page, `search-arabic-${locale}`);
      // OK on the show: its details; Back (to its seasons, then out) returns to its tile.
      await remote.go('DOWN', 'search/movie/0');
      await remote.go('DOWN', 'search/series/0');
      await remote.press('OK');
      const show = page.getByTestId('show-details');
      await expect(show).toHaveAttribute('data-key', /:series:302$/);
      await expect(show).toHaveAttribute('data-status', 'read');
      await expect(page.getByTestId('show-title')).toHaveText('مسلسل الاختبار');
      await remote.expectFocus('show/episodes/0');
      await remote.go('BACK', 'show/seasons/0');
      await remote.go('BACK', 'search/series/0');

      // "sintel": the movie alone; OK opens its details, Back returns.
      await remote.go('BACK', 'search/field/0');
      await searchFor(remote, root, 'sintel', 1, 'search/movie/0');
      await expect(root).toHaveAttribute('data-rows', 'movie');
      drawn = await readSearch(page);
      expect(drawn.rows.map((r) => [r.kind, r.tiles])).toEqual([['movie', ['Sintel']]]);
      await remote.go('OK', 'movie/actions/0');
      await expect(page.getByTestId('movie-title')).toHaveText('Sintel');
      await remote.go('BACK', 'search/movie/0');

      // Nothing found: the field's line says so, and OK stays on the field.
      await remote.go('BACK', 'search/field/0');
      await searchFor(remote, root, 'zzzz', 0, 'search/field/0');
      drawn = await readSearch(page);
      expect(drawn.count).toBe(says.count(0));
      expect(drawn.hint).toBe(says.none);
      expect(drawn.rows).toEqual([]);
      expect(drawn.cut).toEqual([]);
      await shot(page, `search-none-${locale}`);

      // Back closes it, on the header's "Search"; the live list shows the channel's group, on it.
      await remote.go('BACK', 'live/header/4');
      await expect(page.getByTestId('live-search')).toHaveAttribute('data-state', 'focused');

      // Opened again (step 96p3, W8): nothing typed, so the recent searches, newest first and as typed: the texts whose results
      // were opened ("الاخباريه" and "zzzz" opened none), then "Clear recent searches". Opened on the played channel's group,
      // its line comes first: DOWN passes it.
      await remote.go('OK', 'search/field/0');
      await expect(root).toHaveAttribute('data-scoped', 'true');
      await expect(root).toHaveAttribute('data-recent', '3');
      const recent = page.getByTestId('search-recent');
      await expect(recent.locator('.search__shelf-title')).toHaveText(says.recent);
      await expect(recent.locator('.z-row__name')).toHaveText(['sintel', 'اختبار', 'lablo test', says.recentClear]);
      await expect(page.getByTestId('search-recent-1').locator('.z-row__name')).toHaveAttribute('dir', 'auto');
      await remote.go('DOWN', 'search/scope/0');
      await remote.go('DOWN', 'search/recent/0');
      await shot(page, `search-recent-${locale}`);
      for (let i = 1; i <= 3; i += 1) await remote.go('DOWN', `search/recent/${i}`);
      await remote.go('UP', 'search/recent/2');
      await remote.go('UP', 'search/recent/1');
      await remote.go('DOWN', 'search/recent/2');
      // OK on "lablo test": typed and searched; the rows go, the focus to the field.
      await remote.go('OK', 'search/field/0');
      await expect(page.locator('input#search-field')).toHaveValue('lablo test');
      await expect(root).toHaveAttribute('data-answered', 'lablo test');
      await expect(root).toHaveAttribute('data-recent', '0');
      await expect(recent).toHaveCount(0);
      await settled(root);
      // The field emptied: the rows again (searching one keeps no new one); OK on the last row clears them, for the next opening too.
      await remote.go('OK', 'search/field/0');
      await expect(root).toHaveAttribute('data-editing', 'search-field');
      await page.keyboard.press('Control+A');
      await page.keyboard.press('Backspace');
      await expect(root).toHaveAttribute('data-recent', '3');
      // (The keyboard's OK moves the focus down: the category's button.)
      await remote.press('OK');
      await expect(root).toHaveAttribute('data-editing', '');
      await remote.expectFocus('search/scope/0');
      await remote.go('DOWN', 'search/recent/0');
      for (let i = 1; i <= 3; i += 1) await remote.go('DOWN', `search/recent/${i}`);
      await remote.go('OK', 'search/field/0');
      await expect(root).toHaveAttribute('data-recent', '0');
      await expect(recent).toHaveCount(0);
      await remote.go('BACK', 'live/header/4');
      // Opened again: none. (A search answered means this opening's profile read is in: it gives the sources.)
      await remote.go('OK', 'search/field/0');
      await searchFor(remote, root, 'sintel', 0, 'search/scope/0');
      await remote.go('UP', 'search/field/0');
      await remote.go('OK', 'search/field/0');
      await expect(root).toHaveAttribute('data-editing', 'search-field');
      await page.keyboard.press('Control+A');
      await page.keyboard.press('Backspace');
      await expect(root).toHaveAttribute('data-answered', '');
      await remote.press('OK');
      await expect(root).toHaveAttribute('data-editing', '');
      await remote.expectFocus('search/scope/0');
      await expect(root).toHaveAttribute('data-recent', '0');
      await expect(recent).toHaveCount(0);
      // (DOWN finds nothing under the button.)
      await remote.go('DOWN', 'search/scope/0');
      await remote.go('UP', 'search/field/0');
      await remote.go('BACK', 'live/header/4');
      await remote.go('DOWN', 'live/channels/2');
      // (Second on the rail: "Recently watched" leads it once a channel played, step 92b.)
      await expect(live).toHaveAttribute('data-category', '2');
      await expect(live).toHaveAttribute('data-selected', /:live:110$/);
      expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
    });
  }
});
