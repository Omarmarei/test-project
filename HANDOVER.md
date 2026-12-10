# Lablo IPTV: relay leg 434 opening prompt (written 2026-12-10 ~09:45 Cairo by leg 433)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.
- **Your step: 89c, the hero's pictures.** Step 89 is the website's new look "Afterglow" (decision 19). 89a and 89b are done.

## What leg 433 did
- **The LG is still silent** (about 09:25 Cairo): `ares-device --system-info --device tv` timed out. No reminders check, no soak (one line at RELAY.md line 51). **Nothing of a soak is running.**
- **Step 89b: done**, ticked:
  - `8fd7af4`: 57 new `home.*` keys in en, ar, fr, es; `apps/web/src/home/home-words.ts`; `apps/web/test/home-words.test.ts`;
  - `aee561b`: the tick, 89b's notes, 89d's new "The words" bullet, the LG line, the progress row.
- **What 89b built:**
  - Every new key's sentences are the store listing's (its store copy only), the legal text's or `home.meta.*`'s own, in its language. The test fails any other sentence. Labels and the eight questions are listed in the test as exceptions. Step 83a's 11 keys stay as they were.
  - `home-words.ts` names the keys each section draws and fills `{weeks}`, `{tvs}`, `{days}` and `{langs}` from `HOME_PARAMS` (`LICENCE_TERMS`, `LANGS.length`).
  - Two states, picked with `homeItems(list, prices)`, each with six small tiles and six questions:
    - with `LABLO_WEB_PRICES`: the TVs fact, the sync tile, the "after the trial" and "more than one TV" questions;
    - without: the accessibility tile, the "help" and "safe" questions.
- **Gates:**
  - green: lint, `pnpm typecheck`, `pnpm test` (551 files), `pnpm exec vitest run apps/web/test` (53 files), `test/rights-names.test.ts` after `git add`;
  - mutation 12/12 with the list written first, each kill read, both controls passed;
  - **not run:** `pnpm verify:web` and the guidelines review. No page imports the keys or `home-words.ts` yet, so nothing a visitor sees changed; 89d runs both.

## Status
- **Git (checked ~09:45):**
  - the branch is at the leg 433 handover commit (this file), over `aee561b` and `8fd7af4`, all pushed; origin/main is `cbaab20`;
  - `git status` is clean;
  - the docs commits since `cbaab20` ride the first PR (89d);
  - the repo is **PRIVATE**.
- **Docker Desktop** is running, with `lablo-web-*` containers up (postgres, redis, redis-rest, s3). After a restart, start it with `"C:\Program Files\Docker\Docker Desktop.exe"`, then `pnpm web:db` and `pnpm web:stand-ins`.
- **`apps/web/.next`** is a build of `6f12fa0` (89a). 89b changed no page, so it still matches what visitors would see.
- **Other sessions:** Omar's guided session may commit docs (docs/store, docs/omar-checklist.md) in this worktree. Use scoped adds, and don't end needs-you because of them.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty (plus any docs of the guided session);
   - `log --oneline -3` starts with the leg 433 handover commit, then `aee561b`, `8fd7af4`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
   - **The LG:** one `pnpm --dir "<wt>/tools/device" exec ares-device --system-info --device tv` (40 s timeout).
     - If it answers: write it under RELAY.md line 51, and follow lines 41-48 (the soak in the background in chunks of an hour or less, with its guards) beside step 89. The soak's guards forbid a local `pnpm e2e` while it runs, and 89c's captures need the e2e harness, so ask yourself which comes first and write the choice down.
     - If not: one line there, and carry on.
2. **Read narrowly:**
   - RELAY.md 89c (line 5565, 4 lines) and step 89's rules (5525-5532);
   - `docs/design/site-redesign.md`: the hero row of "The home page, top to bottom" (line 55) and the bullet "The app on a TV" (line 68);
   - memory iptv-ui-test-gotchas (lazy screens, clocks, never edit TV sources while e2e runs) and iptv-e2e-tv-clock;
   - how the existing e2e captures the TV app: grep `e2e/` for `screenshot(` and for the store screenshots (`docs/store/screenshots.md` describes how the store's pictures are made: likely the closest recipe, with its demo catalog);
   - the mock provider's catalogs (`apps/mock-provider`, memory iptv-mock-provider-gotchas: per-test catalogs, the Host header).
3. **Build 89c:**
   - a small demo catalog whose channels are named "Your news channel" and the like: no invented brand, no real name; run `test/rights-names.test.ts` after `git add`;
   - captures of the app at 1920x1080 in en, ar, fr, es from the e2e harness, as a script or spec that can be run again;
   - AVIF and WebP, each under 300 KB, in `apps/web` (a folder under `public/` or imported assets: check what Next 16.4.5's own docs say about `next/image` with local files, `priority`/`fetchPriority`, `sizes` and dimensions);
   - a unit test pinning each file's size, its format and its 16:9 dimensions;
   - no page draws them yet unless 89c's block says so: 89d places them. Omar approves the pictures at the first PR's preview.
4. **Gates:** lint, `pnpm typecheck`, `pnpm test`, `pnpm exec vitest run apps/web/test`, `test/rights-names.test.ts` after `git add`, and every capture looked at. Run `pnpm verify:web` only if a web page or the build changed. Mutation with the list written first (a size over budget, a wrong dimension, a real-looking channel name). Commit, tick 89c, add the progress row, commit, push while private.
5. **89d** comes next (2 legs, the first PR). Its block (line 5569) now starts with "The words (89b, leg 433)": draw from `home-words.ts` in its order, through `t(lang, key, HOME_PARAMS)`. Start 89d only if the leg is still light.
6. **End the leg** with `handover`. The first PR comes at 89d. Step 89's PRs never merge without Omar's word (see "CI and the merge").

## Decisions taken (don't re-argue)
- **Decision 19 (2026-12-10), the website's look:**
  - Option A "Afterglow";
  - every page, plus a richer home page whose new words come from the store listings and the legal text;
  - three PRs (89d, 89f, 89h), each merged only on Omar's word after a Vercel preview.
- **89a's choices** (written under 89a):
  - base.css acts inside `.site` only;
  - no metric-matched font fallback;
  - fonts not preloaded until 89d;
  - the mark lives in `ui/mark-shapes.ts`;
  - `/dev/site` is the sample page until 89d;
  - the share image has no words.
- **Leg 432's choices:**
  - the footer's two columns share the row (`flex: 1 1 320px`);
  - the English pills wrapping at 412 px is accepted.
- **Leg 433's choices (89b, written under 89b):**
  - where the board cut a listing sentence or wrote its own, the listing's whole sentence or another listing sentence replaced it;
  - headings and tile titles have no full stop;
  - "Which TVs" answers with `home.meta.description`'s first sentence, because the listings never name Samsung or LG;
  - items about the trial, the licence or sync show only with prices, since the listings carry those paragraphs only where the lock is on;
  - eight questions, so each state keeps six;
  - "Six" in the licence heading is spelled out as in the listings, and a word table in the test ties it to `LICENCE_TERMS`.
- **"Tv is on" means the LG's open parts now.** Never ask Omar to act at a TV.
- **Decision 18:**
  - every merge to `main` deploys production; migrations stay additive and each needs his word;
  - Workers Free, Vercel Hobby and Neon Free until the first paid sale;
  - Frankfurt; Paymentwall alone; no USDT;
  - info@lablo.net everywhere;
  - LG sells through Paymentwall's on-TV screens, and the website's QR stays off on webOS.
- **`lablo.net` is the Production domain**; `www` redirects to it. The relay is `https://relay.lablo.net`; `wrangler.e2e.json` never gets a route.
- Decisions 16 (optional buyer email) and 17 (lablo.net, Resend) stand. Never use or mention lablo.stream.

## Gotchas
- **The home words (89b):**
  - a new word on the page needs a key that `home-words.test.ts` accepts: a listing, legal or `home.meta` sentence, or a label added to its list;
  - every new `home.*` key must be drawn by `home-words.ts`, or the test fails;
  - French needs raw U+00A0 inside « » and before a colon. Write a token such as `@NB@` in the Edit, then replace it with `chr(0xa0)` in one `python -c` call (`newline=''`);
  - catalog apostrophes are ’, the listings' are '. The test makes them one form.
- **The design board:** `artifacts/site-redesign/Main.dc.html` turns into text when you strip its tags, but its repeated items are in the `<script>` data arrays. Print with `PYTHONIOENCODING=utf-8`.
- **Peeking at package values:** run `<wt>/node_modules/.bin/tsx <script>` and import the source by absolute path; `@lablo/*` doesn't resolve from the job folder.
- **The website's tests** (the spec's "What must not break" lists them):
  - every `data-testid`;
  - some class strings read whole;
  - the `requests` fixture fails a page that asks another host for anything;
  - the fit check at 412 and 320 waits for fonts.
  - A new page in `pageHeaders` needs two test lists: phone-catalog.test.ts' `headersWith` and remote-origin.test.ts' source list. `/dev/site` is deliberately not in `pageHeaders`.
- **Flex layouts** (leg 432):
  - white space between flex items collapses: use `gap`;
  - a wrapping flex row drops a whole column: give columns a `flex-basis`, and reset it in the phone's column layout.
- **next/font:** variables hold quoted names; `next/font/local` throws in Vitest, so only `app/layout.tsx` imports `ui/fonts.ts`; its options must be literals.
- **Windows resolves imports without case:** never give two files in one folder names that differ only in case.
- **Before the first code PR (89d), check what a store TV build calls at start** now that `lablo.net` resolves. No e2e or engines test routes or blocks it, so a licence or trial call could write production rows: block it in the tests if one writes. 89c's captures run the TV app, so check this before capturing: a capture must never reach production.
- **One heavy command at a time** (`build:web`, `e2e:web`, the unit run, a capture run), with `--workers=4` at most.
- **Python:** `python -I` hides the user site's Pillow. Run your own scripts without `-I`; keep `-I` for downloaded files.
- **Mutation scripts:** no outer `timeout`; `taskkill /T` per mutant; a control per group. Leg 433's `C:/Users/Omarm/.claude/jobs/4afc4561/tmp/mutate89b.py` is a working shape (Popen with a wait timeout, the named test checked in the log): copy it to your job folder.
- **Before every commit**, the whole `pnpm test` and `pnpm typecheck` pass. Run `test/rights-names.test.ts` after `git add`.
- **The LG:**
  - it goes to standby without warning, and then answers ARP only;
  - mute Lablo after every launch;
  - ares tools: `pnpm --dir "<wt>/tools/device" exec ares-*`.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env`. Read them only inside commands that print names and shapes.
- **Vercel:**
  - after a merge, `gh api repos/Omarmarei/Lablo/commits/<sha>/status`;
  - no Vercel CLI login on this PC;
  - before giving Omar a preview link at 89d, check that the preview built and which database and mail settings previews use.
- **CI runs on `pull_request` only.** A push with no PR starts nothing.
- **Still true:**
  - never end a reply on a status line without a tool call;
  - never run prettier; edit files with Edit and Write;
  - commit through `git commit -F`; scoped `git add`, then `git diff --cached --name-only`;
  - keep the repo publish-safe (TEST-NET, example.com, no rights-holder names);
  - never call Paymentwall for real.
- **Known flakes:**
  - XX:59 text-fit and reminders; relay load counts;
  - player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161;
  - candidates when e2e:web runs under load: phone-remote-api.spec.ts:2203 and remote-page-api.spec.ts:2449.

## CI and the merge (from 89d on)
1. `scan.sh <wt>` (helpers `scan.sh` and `wait-runs.sh` in `C:/Users/Omarm/.claude/jobs/c8f36d92/tmp/`: copy them to your job folder). Accepted:
   - 192.168.1.x;
   - omar@lablo.net, bizdev@paymentwall.com, hello@mail.lablo.net, info@lablo.net, lablo.iptv@gmail.com;
   - the public keys and the config signature.
2. Flip the repo public, alone in its Bash call, and read it back.
3. Push, `gh pr create`, wait about 20 s, and confirm a run started (11 checks, plus Vercel's two).
4. `wait-runs.sh <run id>` in the background, or bounded foreground waits.
5. **Step 89: stop here.** Flip private, alone in its call, then end the leg as needs-you with the preview link and the three riskiest changes. Merge only on Omar's word: `gh pr merge <N> -R Omarmarei/Lablo --merge`, alone in its call. Then check Vercel's status on the merge commit and look at `https://lablo.net`.
6. After a merge: fetch, `merge --ff-only origin/main`, write the row, commit and push while private.

## Working rules
- Never call EnterWorktree. **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar, **except step 89's**: its three PRs wait for his word after a preview.
- **Production:** any migration, production data write or SQL write needs his word. App use through the TV and the phone pages is fine.

## Carry-forward reminders for Omar
- **Secrets:** the Lablo secrets from 9 Dec were not rotated; he accepted the risk. Remind him in one line until he says "rotated" or "stop reminding".
- **The LG was silent at 08:40, 09:03 and 09:25.** The soak needs it on and out of standby, and the PC awake, for about 8 hours.
- **For step 89:**
  - the mark on the new site is provisional until he gives a logo;
  - he approves the hero's pictures at the first PR's preview;
  - the home page's French and Spanish words are drafts for the reviewers, like the rest;
  - the design board is private to him.
- **`lablo-config-1.seed` may now leave the PC** (the USB copies stay).
- **Waiting on others:** Samsung's ticket answer and Paymentwall's reply. When Paymentwall answers, ask it one more question: is it available for LG apps sold in the US and the Gulf.
- **His next manual items** (omar-checklist):
  - brief the lawyer;
  - the Samsung Partner application and DPI bank details once the registration number arrives;
  - prices per country;
  - French and Spanish reviewers;
  - beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, Neon Launch if needed.
- **The config expires on 2027-06-07.**
- The cap is 500 (leg 434 next: 67 left).
