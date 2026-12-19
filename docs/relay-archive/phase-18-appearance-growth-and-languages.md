# RELAY archive: phase-18-appearance-growth-and-languages

Finished steps of this section, moved here unchanged from RELAY.md. Each keeps its one-line entry there.

- [x] 84ci. **CI: the media job's ffmpeg without the slow apt download.** **Done in leg 396: PR #398, merge `b884c3e`**, CI run 47893748100 12/12 on attempt 2 (attempt 1's only failure was text-fit's XX:59 trap in e2e 3/3, both large-text runs ending at 19:00:00 UTC on `guide/grid/0`). Omar, 2026-12-07 (leg 395's tab), asked why legs 393-395 took 64-88 minutes; of the fixes offered he answered **1: add it next, before 85a**. Do this step first.
  - **Built in leg 396 (option (a), the `.deb` cache; Ubuntu's exact ffmpeg kept):**
    - **Measured first:** on PR #397's slow run `apt-get update` took 1 s; the 62.8 MB of packages took 17.6 min. So only the packages are cached.
    - **`.github/actions/ffmpeg-debs`** (composite):
      1. `apt-get update`;
      2. `--print-uris` plans the files apt would fetch (names, sizes, checksums, sorted), and their hash is the key `ffmpeg-debs-<16 hex>`;
      3. `actions/cache/restore` (restore-keys `ffmpeg-debs-`);
      4. the cached files go into `/var/cache/apt/archives`, and `--download-only` fetches what's missing;
      5. the folder `~/.cache/ffmpeg-debs` keeps exactly the planned files;
      6. `actions/cache/save` at once, on any miss.
    - **ci.yml's media job:** the action, then "Install ffmpeg" with no update.
    - **`.github/workflows/ffmpeg-debs.yml`** refills main's copy on each push to main, by hand, and on a PR that changes it. A PR's cache is scoped to `refs/pull/N/merge`; PRs read main's.
    - **Tests:** `test/ci-changes.test.ts`, 3 tests: the order; the same two packages in plan, fetch and install; the refresh on main and one folder.
    - **Docs:** the mock's runbook ("Validation").
  - **Checked:**
    - An ubuntu:24.04 container ran the action's own run blocks:
      - a miss cached 198 files, and the install needed 0 B;
      - a fresh container restored 198, fetched 0 B, same key.
    - Mutation (`artifacts/mutate84ci.py`, the list first): 9/9 killed, each by its own test, and the control survived.
    - Unit 535 files, typecheck, lint.
    - **CI attempt 1, both misses:**
      - media: action 14 s, install 15 s (a fast mirror that time);
      - the ffmpeg-debs job: 10 min 15 s at 102 kB/s (the slow mirror). Its save was refused as a duplicate of the same key: a notice, not a failure.
    - **Attempt 2, both hits:**
      - media: action 0.1 min, install 0.2 min, 87 files, "Need to get 0 B", the same ffmpeg 6.1.1-3ubuntu5, `verify:media` 9.1 min;
      - the ffmpeg-debs job: 0.8 min, of which `apt-get update` was 48 s.
  - **Main's copy is not filled yet:** a GitHub Actions incident ("Disruption with GitHub Actions", 2026-12-07 ~19:26 UTC). The merge's push started no run, and a manual `gh workflow run ffmpeg-debs.yml --ref main` (run 47900720955) stayed `queued` with no job. Both cancel calls were refused ("completed", then 409 "has not been queued yet"), so it was left: if it ever runs, it fills main's copy in about a minute of private minutes. The repo went private at ~19:45 UTC. So 85a1's PR may miss once on its first media run. Its merge's push run (or `gh workflow run ffmpeg-debs.yml -R Omarmarei/test-project --ref main` while public) fills it. Check with `gh api repos/Omarmarei/test-project/actions/caches --jq '.actions_caches[] | "\(.key) \(.ref)"'`: a key on `refs/heads/main`.
  - **Why:** `.github/workflows/ci.yml` line ~421, "Install ffmpeg" (`apt-get update` + `apt-get install ffmpeg fonts-dejavu-core`), crawls on azure.archive.ubuntu.com: 17.7 minutes on PR #397's first run, so the job's 30-minute cap cut `verify:media` (memory iptv-ci-media-ffmpeg-apt: the same since leg 62, many reruns).
  - **The change:** get the same tools without the apt mirror's download on most runs. Options, pick by measuring: (a) cache the downloaded `.deb` files (`actions/cache` on a folder of debs keyed by the runner image and the package list, installed with `dpkg -i` or apt from that folder, falling back to apt on a miss); (b) a pinned static ffmpeg build cached by `actions/cache`. Keep what the media tests need: libx264, libx265, drawtext with the DejaVu font, ffprobe. Mind the step after it: "Cache the generated media" keys assets by their ffmpeg arguments, so a different ffmpeg build must not silently reuse assets made by another (add the version to the key if the build changes).
  - **Done when:** the media job is green on two CI runs, its ffmpeg step under 2 minutes on a cache hit (read step times with `gh run view <run> --json jobs`), `verify:media` unchanged; test/ci-changes.test.ts and runbooks follow if they name the step; memory iptv-ci-media-ffmpeg-apt updated.
- [x] 82. **Themes and layouts (#10).** 6 legs. PLAN-2 §6.10. **Done:** every part below is (checked in leg 668).
  - **Refine first against:**
    - `packages/ui/src/styles/tokens.css:10-36`;
    - `packages/ui/src/design/tokens.ts:38-63`;
    - `test/ui-tokens.test.ts:56-103`;
    - `apps/tv/src/player/appearance.ts`;
    - `Tile.css:52` and `player.css`;
    - `apps/tv/src/live/`;
    - `packages/ui`'s `VirtualGrid`.
  - **Refined in leg 363 (2026-12-06), against the code:**
    - **The CSS costs main.js nothing.** Every `.css` a module imports, lazy files' too, goes into one `app.css` (tools/build/src/css.ts; 143 KB, no budget). So the palettes go in tokens.css freely. Only the code that reads, keeps and applies the theme is in main.js (3.1 KB left): about 0.4 KB.
    - **Colours are already tokens almost everywhere:** about 340 `var(--color-*)` uses in 36 files. The hard-coded ones left:
      - Tile.css:52, the caption's transparent start `rgba(5, 8, 12, 0)`;
      - gallery.css:124-144, six placeholder gradients that end on today's surface colours;
      - player.css, `#000` and `#fff` (bars, blank, text shadows, captions and their three colours);
      - PairPage.tsx:56-57, the QR code (stays black on white, for the phone's camera);
      - lab.css and dev-screens.css (dev only, never in the store build).
    - **Text over pictures follows the theme today, and must not.** A tile's caption (Tile.css `.z-tile__caption`) inherits `--color-text` over the dark scrim: in a light theme that is dark text on a dark scrim. Text over a picture or a scrim needs its own tokens that stay light in every theme.
    - **The player's overlays stay dark by one rule:** stage.ts sets `html[data-player='on']` while the player shows. No theme applies then (each theme's selector ends in `:not([data-player='on'])`, as built in 82a1), so the player, its panels, and the alerts and PIN pad over it are dark in every theme. The live screen's preview is a hole in the live screen (`html[data-preview='on']`), which follows the theme.
    - **Where the theme is kept: per TV, in `player.options.theme`, as 82b says.** No question for Omar: 81f's rule keeps Larger text and the picture per TV (a viewer's prefs are player choices only), a room's light decides the theme, and `startWith` (main.tsx:1421-1425) applies the appearance before the "Who's watching?" picker draws, which is before any viewer is known. The loading screen before it stays dark.
    - **The four themes:**
      - Dark (today's, the default);
      - Light;
      - High contrast (black, white text, a yellow focus ring, for low vision beside Larger text);
      - Black (true black surfaces for OLED TVs).
      - They are only tokens, so Omar can rename or swap them at any time.
    - **Later parts, noted now:**
      - 82b's Appearance page goes in settings.js (191.3 of 200 KB).
      - 82d's grid view is live-screen code, which is main.js's. Plan it as a lazy file, as the start's screens are (startup.js). If it can't be one, that's a question for Omar then.
  - [x] 82a. **Themes.** Done; details: [docs/relay-archive/step-82-finished-parts.md](docs/relay-archive/step-82-finished-parts.md).
  - [x] 82b. **The Appearance page.** Done; details: [docs/relay-archive/step-82-finished-parts.md](docs/relay-archive/step-82-finished-parts.md).
  - [x] 82c. **Density and logo size** Done; details: [docs/relay-archive/step-82-finished-parts.md](docs/relay-archive/step-82-finished-parts.md).
  - [x] 82d. **A channel grid view** Done; details: [docs/relay-archive/step-82-finished-parts.md](docs/relay-archive/step-82-finished-parts.md).
  - [x] 82e. **Guide density.** Done; details: [docs/relay-archive/step-82-finished-parts.md](docs/relay-archive/step-82-finished-parts.md).
  - [x] 82f. **The engines run** Done; details: [docs/relay-archive/step-82-finished-parts.md](docs/relay-archive/step-82-finished-parts.md).
- [x] 83. **Growth links (#13, web).** 3 legs. PLAN-2 §6.13. **Done:** every part below is (checked in leg 668).
  - **Refine first against:**
    - `apps/web/src/app/`;
    - `apps/web/src/phone/` (the success screen, the catalog);
    - `next.config.ts` (CSP);
    - `apps/web/test/web-db.ts` and `database.web.test.ts`;
    - `packages/protocol/src/legal.ts`.
  - **Refined in leg 375 (2026-12-07), against `0dc789f`:**
    - **What exists:** no `/` page (`apps/web/src/app/` has `/p`, `/r`, `/h`, `/buy`, `/terms`, `/privacy`, `/dev`, `/v1/*`). The root layout says `robots: noindex` (the legal pages override it). The legal pages and `/buy` pick the language as `pickLang(?lang, Accept-Language)` and put `lang`/`dir` on their own root. The page words live in `apps/web/src/phone/catalog.ts` (en/ar, `buy.*` beside the phone's). The production CSP is per path in `next.config.ts`'s `pageHeaders` (`/p`, `/terms`, `/privacy`, `/buy`, `/r`, `/h`); the tests are in `test/phone-catalog.test.ts`. No store link or store ID exists anywhere (the Samsung Partner and LG Seller accounts are on Omar's checklist). The TV's status POST (`pairStatusRequestSchema`) carries only `status`; the phone's `done` view knows only the status and the sent type, never the TV's platform. `FORBIDDEN_COLUMN_WORDS` in `test/web-db.ts` bans `email` in every column. The privacy text's "In short" paragraph and the terms' "What Lablo is" paragraph say what the landing page needs, so it needs no new legal wording.
    - **Choices Omar can change:** the store links are env config, not a code constant (they come after the stores accept the app); with no link set the page names the TVs without a link ("Coming soon"); the landing page reuses legal.ts's own sentences (no new claims for counsel); the platform rides the TV's status POST (83b), so the typed-code path has it too; share sends the landing page's address; unsubscribe deletes the row.
  - [x] 83a. **A landing page** Done; details: [docs/relay-archive/step-83-finished-parts.md](docs/relay-archive/step-83-finished-parts.md).
  - [x] 83b. **Share and rate,** Done; details: [docs/relay-archive/step-83-finished-parts.md](docs/relay-archive/step-83-finished-parts.md).
  - [x] 83c. **The email opt-in.** Done; details: [docs/relay-archive/step-83-finished-parts.md](docs/relay-archive/step-83-finished-parts.md).
