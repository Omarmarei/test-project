// The e2e's parts in CI (RELAY step 95a): `verify`'s chromium e2e and the `web` job's e2e:web,
// each split into jobs of about equal test time, from the explicit file lists below.
//
//   node .github/scripts/e2e-parts.mjs <part, as ci.yml's matrix names it>
//
// runs one part: `pnpm build:tv` first when one of its specs opens dist/, then Playwright on its
// files. `test/ci-e2e-parts.test.ts` fails when a spec is in no part or in two, when a part names
// a file that isn't one of its config's specs (or matches more than one), when a spec that opens
// dist/ is in a part that doesn't build, and when ci.yml's matrices name other parts.
//
// Balanced longest first on the times of CI run 48838448403 (leg 482). Before, Playwright's
// --shard split the chromium specs by count: 15, 27 and 44 minutes of test time, all of text-fit
// (eight runs of about 3 minutes) in the last shard, which set every run's length.
// - The chromium specs other than text-fit: four parts of about 17 minutes of test time, two
//   workers each; the first has less, for its build (about 3 minutes).
// - text-fit: two parts by locale; the second runs every title the first doesn't match, so a new
//   locale lands there.
// - e2e:web: two parts of about 16 minutes, each job with its own Postgres and relay. The phone
//   remote's helper tests (playwright.web.config.ts's `tv-helpers`, one at a time, first) stay
//   with sync-tvs-api in the first; the remote page, the relay's other heavy user, in the second.
// A new spec goes into the part with the least time. Rebalance from a run's times
// (`gh run view <id> --json jobs`, the list reporter's durations) when a part runs a few minutes
// longer than the others.

import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

/** text-fit's locales in its first part, by the test's title (`… (en-US, normal text)`). */
const TEXT_FIT_FIRST = '\\((en-US|fr-CA), ';

/**
 * @typedef {object} Part
 * @property {'tv' | 'web'} config playwright.config.ts's chromium project, or playwright.web.config.ts
 * @property {readonly string[]} files spec files, from the repository's root
 * @property {boolean} [build] `pnpm build:tv` first: a spec opens dist/
 * @property {string} [grep] only the titles this matches
 * @property {string} [grepInvert] only the titles this doesn't match
 * @property {readonly string[]} [touch] playwright.config.ts's `touch` specs (`*.touch.ts`, step
 *   102e1), run after `files` in the same job: a few short tests, not worth a runner of their own
 */

/** @type {Readonly<Record<string, Part>>} */
export const PARTS = {
  'e2e 1/4': {
    config: 'tv',
    touch: ['e2e/touch-home.touch.ts', 'e2e/touch-movie.touch.ts'],
    build: true,
    files: [
      'e2e/auto-next.spec.ts',
      'e2e/backup-settings.spec.ts',
      'e2e/channel-edit-screens.spec.ts',
      'e2e/colour-keys.spec.ts',
      'e2e/config-blocklist-play.spec.ts',
      'e2e/config-gate.spec.ts',
      'e2e/config-modes.spec.ts',
      'e2e/content-policy.spec.ts',
      'e2e/crypto-vectors.spec.ts',
      'e2e/extras.spec.ts',
      'e2e/groups.spec.ts',
      'e2e/guide-catchup-m3u.spec.ts',
      'e2e/guide-offset.spec.ts',
      'e2e/guide.spec.ts',
      'e2e/guides.spec.ts',
      'e2e/lab.spec.ts',
      'e2e/licence-buy.spec.ts',
      'e2e/licence-link.spec.ts',
      'e2e/licence-never-online.spec.ts',
      'e2e/live-preview-scale.spec.ts',
      'e2e/live-screen.spec.ts',
      'e2e/no-production.spec.ts',
      'e2e/onboarding.spec.ts',
      'e2e/parental-settings.spec.ts',
      'e2e/player-settings.spec.ts',
      'e2e/prayer-settings.spec.ts',
      'e2e/resume.spec.ts',
      'e2e/search-from.spec.ts',
      'e2e/search.spec.ts',
      'e2e/settings-sections.spec.ts',
      'e2e/tips.spec.ts',
      'e2e/tv-bundle.spec.ts',
    ],
  },
  'e2e 2/4': {
    config: 'tv',
    touch: ['e2e/touch-kit.touch.ts', 'e2e/touch-live.touch.ts', 'e2e/touch-setup.touch.ts'],
    files: [
      'e2e/about.spec.ts',
      'e2e/agreement.spec.ts',
      'e2e/alerts.spec.ts',
      'e2e/config-blocklist.spec.ts',
      'e2e/config.spec.ts',
      'e2e/gallery.spec.ts',
      'e2e/grid-view.spec.ts',
      'e2e/guide-catchup-days.spec.ts',
      'e2e/guide-mapping.spec.ts',
      'e2e/hello.spec.ts',
      'e2e/help.spec.ts',
      'e2e/hijri.spec.ts',
      'e2e/keyboard.spec.ts',
      'e2e/licence-add-tv.spec.ts',
      'e2e/licence-after-payment.spec.ts',
      'e2e/licence-phone.spec.ts',
      'e2e/licence-reinstall.spec.ts',
      'e2e/licence-seats.spec.ts',
      'e2e/live-preview.spec.ts',
      'e2e/live.spec.ts',
      'e2e/m3u-upgrade.spec.ts',
      'e2e/movie-details.spec.ts',
      'e2e/refresh.spec.ts',
      'e2e/reminders.spec.ts',
      'e2e/settings-loading.spec.ts',
      'e2e/show-details.spec.ts',
      'e2e/still-watching.spec.ts',
      'e2e/storage-full.spec.ts',
      'e2e/text-fit-detector.spec.ts',
      'e2e/themes.spec.ts',
      'e2e/viewers-page.spec.ts',
      'e2e/who-intro.spec.ts',
      'e2e/who-switch.spec.ts',
    ],
  },
  'e2e 3/4': {
    config: 'tv',
    touch: ['e2e/touch-guide.touch.ts', 'e2e/touch-setup-fit.touch.ts', 'e2e/touch-tabs.touch.ts'],
    files: [
      'e2e/backup-code.spec.ts',
      'e2e/backup-logins-xa.spec.ts',
      'e2e/city-picker.spec.ts',
      'e2e/connection-check.spec.ts',
      'e2e/episode-resume.spec.ts',
      'e2e/favourites.spec.ts',
      'e2e/guide-catchup.spec.ts',
      'e2e/guide-gallery.spec.ts',
      'e2e/home.spec.ts',
      'e2e/kids.spec.ts',
      'e2e/licence-household.spec.ts',
      'e2e/licence-lock.spec.ts',
      'e2e/licence-reviewer.spec.ts',
      'e2e/licence-time.spec.ts',
      'e2e/licence-two-tvs.spec.ts',
      'e2e/licence.spec.ts',
      'e2e/live-start-over.spec.ts',
      'e2e/movie-resume.spec.ts',
      'e2e/parental-phone.spec.ts',
      'e2e/parental.spec.ts',
      'e2e/prayer-alerts.spec.ts',
      'e2e/prayer-off.spec.ts',
      'e2e/recently-watched.spec.ts',
      'e2e/series.spec.ts',
      'e2e/sources-manage.spec.ts',
      'e2e/telemetry.spec.ts',
      'e2e/two-sources.spec.ts',
      'e2e/viewer-prefs.spec.ts',
      'e2e/who.spec.ts',
      'e2e/your-data.spec.ts',
    ],
  },
  'e2e 4/4': {
    config: 'tv',
    touch: ['e2e/touch-library.touch.ts'],
    files: [
      'e2e/accessibility.spec.ts',
      'e2e/backup.spec.ts',
      'e2e/setup-questions.spec.ts',
      'e2e/buffering.spec.ts',
      'e2e/channel-edits.spec.ts',
      'e2e/channel-logos.spec.ts',
      'e2e/clock-guide-key.spec.ts',
      'e2e/continue-watching.spec.ts',
      'e2e/follows.spec.ts',
      'e2e/guide-catchup-seek.spec.ts',
      'e2e/guide-density.spec.ts',
      'e2e/guide-matches.spec.ts',
      'e2e/hero-shots.spec.ts',
      'e2e/language.spec.ts',
      'e2e/licence-no-trial.spec.ts',
      'e2e/licence-paymentwall.spec.ts',
      'e2e/licence-samsung.spec.ts',
      'e2e/list-density.spec.ts',
      'e2e/live-lag.spec.ts',
      'e2e/live-preview-rest.spec.ts',
      'e2e/live-rewind.spec.ts',
      'e2e/movies.spec.ts',
      'e2e/nothing-sent.spec.ts',
      'e2e/not-offered.spec.ts',
      'e2e/mute.spec.ts',
      'e2e/pairing.spec.ts',
      'e2e/parental-first-pin.spec.ts',
      'e2e/parental-login.spec.ts',
      'e2e/playback.spec.ts',
      'e2e/player.spec.ts',
      'e2e/ramadan.spec.ts',
      'e2e/reminders-page.spec.ts',
    ],
  },
  'text-fit 1/2': { config: 'tv', files: ['e2e/text-fit.spec.ts'], grep: TEXT_FIT_FIRST },
  'text-fit 2/2': { config: 'tv', files: ['e2e/text-fit.spec.ts'], grepInvert: TEXT_FIT_FIRST },
  'web 1/2': {
    config: 'web',
    files: [
      'apps/web/e2e/backup.spec.ts',
      'apps/web/e2e/data.spec.ts',
      'apps/web/e2e/diag.spec.ts',
      'apps/web/e2e/licence.spec.ts',
      'apps/web/e2e/lost-code.spec.ts',
      'apps/web/e2e/price-book.spec.ts',
      'apps/web/e2e/receipt.spec.ts',
      'apps/web/e2e/site-closed.spec.ts',
      'apps/web/e2e/site-notice.spec.ts',
      'apps/web/e2e/site.spec.ts',
      'apps/web/e2e/telemetry.spec.ts',
      'e2e/helper-no-plaintext.spec.ts',
      'e2e/licence-link-api.spec.ts',
      'e2e/licence-no-trial-api.spec.ts',
      'e2e/licence-samsung-api.spec.ts',
      'e2e/licence-seats-api.spec.ts',
      'e2e/no-plaintext.spec.ts',
      'e2e/phone-remote-api.spec.ts',
      'e2e/sync-api.spec.ts',
      'e2e/sync-tvs-api.spec.ts',
    ],
  },
  'web 2/2': {
    config: 'web',
    files: [
      'apps/web/e2e/buy.spec.ts',
      'apps/web/e2e/home.spec.ts',
      'apps/web/e2e/legal.spec.ts',
      'apps/web/e2e/live-config.spec.ts',
      'apps/web/e2e/phone-file.spec.ts',
      'apps/web/e2e/phone.spec.ts',
      'apps/web/e2e/remind.spec.ts',
      'apps/web/e2e/subscribe.spec.ts',
      'e2e/backup-api.spec.ts',
      'e2e/backup-logins.spec.ts',
      'e2e/licence-add-tv-api.spec.ts',
      'e2e/licence-buy-api.spec.ts',
      'e2e/licence-household-api.spec.ts',
      'e2e/licence-paymentwall-api.spec.ts',
      'e2e/licence-phone-api.spec.ts',
      'e2e/licence-reinstall-api.spec.ts',
      'e2e/licence-two-tvs-api.spec.ts',
      'e2e/licence-voucher-api.spec.ts',
      'e2e/licence-website-api.spec.ts',
      'e2e/pairing-api.spec.ts',
      'e2e/relay-no-plaintext.spec.ts',
      'e2e/remote-page-api.spec.ts',
    ],
  },
};

/**
 * The commands a part runs, in order: each a program and its arguments. Playwright runs from its
 * own CLI file under Node (no shell, so the grep patterns reach it as written, on Windows too).
 * @param {string} name
 * @returns {string[][]}
 */
export function commandsFor(name) {
  const part = PARTS[name];
  if (part === undefined) throw new Error(`No e2e part "${name}". The parts: ${Object.keys(PARTS).join(', ')}`);
  const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
  const playwright = [process.execPath, cli, 'test', ...(part.config === 'web' ? ['-c', 'playwright.web.config.ts'] : ['--project=chromium']), ...part.files];
  if (part.grep !== undefined) playwright.push('--grep', part.grep);
  if (part.grepInvert !== undefined) playwright.push('--grep-invert', part.grepInvert);
  const runs = part.touch === undefined ? [playwright] : [playwright, [process.execPath, cli, 'test', '--project=touch', ...part.touch]];
  return part.build === true ? [['pnpm', 'build:tv'], ...runs] : runs;
}

// Run as a script (the test imports it instead).
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const name = process.argv[2];
  if (name === undefined) throw new Error('Usage: node .github/scripts/e2e-parts.mjs <part>');
  for (const [program, ...args] of commandsFor(name)) {
    process.stdout.write(`> ${[program, ...args].join(' ')}\n`);
    // pnpm is a .cmd file on Windows, which only a shell starts.
    const result = spawnSync(program ?? '', args, { stdio: 'inherit', shell: program === 'pnpm' && process.platform === 'win32' });
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
}
