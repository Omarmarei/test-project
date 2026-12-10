# Lablo IPTV: relay leg 436 opening prompt (written 2026-12-10 ~10:30 Cairo by leg 435)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.
- **Your step: finish 89d (the home page; the first PR).** Step 89 is the website's new look "Afterglow" (decision 19). 89a, 89b and 89c are done; 89d is partial.
- **The LG's 8 h soak is running** (step 42), outside any Claude session. Read its chunks first.

## What leg 435 did
- **89c: done** (`a868d7b`). Mutation 8/8 with four controls, each kill's assertion read:
  - picture files: over budget, one copied over another, a stray file (control: a last byte flipped);
  - `HOME_TV_HEIGHT` 1088 (control: a comment);
  - `fetchPriority` dropped and `loading="lazy"` (control: attributes reordered);
  - "Your" dropped from a name, and a now that ends before 8:47 (control: a title changed).
  - The pictures were restored byte for byte.
- **89d: partial** (`07163a5`; notes under 89d at RELAY.md lines 5587-5593):
  - `apps/web/src/home/HomePage.tsx` rewritten: the site header with a skip link, section links and "Get Lablo"; the hero with the TV capture and its glow; facts, features, how it works, the licence (prices only), privacy, questions as `<details>`, the email updates, the site footer.
  - New `apps/web/src/home/landing.css`.
  - New keys `home.hero.alt` and `site.skip` in four languages.
  - `homeHasPrices`/`HOME_PRICES_ENV` in `home-words.ts`; `app/page.tsx` passes `prices`.
  - `SiteHeader` has a `skipTo` prop and `.site-skip` CSS; `SubscribeForm`'s section has `id="updates"`.
  - `home.test.ts` and `subscribe-pages.test.ts`' section list changed on purpose.
  - **Green:** lint on the changed files, `pnpm typecheck`, `pnpm test` (553 files), rights-names after `git add`.
  - **Screenshots** from `next dev` on :3200, looked at: en and ar at 1440, en at 412, fr at 320. No sideways scroll, no request to another host. They are in `<wt>/artifacts/435-tools/shots/`; the script is `artifacts/435-tools/shots.mjs`.
- **The soak:** no chunk had come in by 10:23 (the first is due about 10:56). The guards held: the soak's ports 8080 and 9998 are untouched, and the dev server on 3200 is stopped.
- **Commits:** `a868d7b` (89c tick), `07163a5` (89d partial), plus this handover commit. All pushed; the repo is PRIVATE.

## The soak: what runs and how to read it
- **The readings are in `artifacts/434-tools/readings.log`:** 8 chunks of 60 min, the first about 10:56 and the last about 17:56.
  - Write each new chunk under RELAY.md's leg 434 soak bullet (line 679 and the lines under it).
  - A pass needs the same `navigationStart` (baseline 1796889345213), no stall over 10 s, and flat heaps (baseline: the page 1.99 MB, the workers 0.69 and 0.47 MB).
  - A chunk that says `tv: SILENT`: note it and carry on with step 89.
- **The guards while it runs:**
  - no local `pnpm e2e`;
  - no TV rebuild or reinstall;
  - don't touch ports 8080 or 9998;
  - one heavy command at a time, `--workers=4` at most.
  - `pnpm test` alone is fine.
- **Its pids:** `powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*434-tools*' -or $_.CommandLine -like '*430-tools/mock.sh*' } | Select ProcessId,ParentProcessId,CommandLine"`.
- **At the end** (after the 8th chunk, or once the TV is gone for good):
  - stop those processes by pid (`taskkill //PID <pid> //T //F`), including the node children on 8080 and 9998;
  - close Lablo: `pnpm --dir "<wt>/tools/device" exec ares-launch --device tv --close com.lablo.iptv`;
  - write the result under step 42, and in `docs/results.md` if earlier legs did.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty, plus any docs from Omar's sessions (scoped adds; never end needs-you over them);
   - `log --oneline -3` starts with the leg 435 handover commit, then `07163a5`, `a868d7b`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
   - **The soak:** read `readings.log` and write the new chunks.
2. **Read narrowly:**
   - RELAY.md lines 5530-5537 (step 89's rules) and 5581-5593 (89d: its block and leg 435's notes; the "Left" list is the plan);
   - `apps/web/e2e/home.spec.ts` (lines 21-30 `smallLinks`, 72-73 title and tagline, 89 the store text);
   - `apps/web/e2e/site.spec.ts` lines 100-110 and 170-180 (the zero-preload checks);
   - `apps/web/src/ui/fonts.ts`;
   - `HomePage.tsx` only where a test needs it.
3. **The e2e:web changes** (Left item 1):
   - `home.spec.ts`: title = `home.hero.title`; tagline = `home.meta.description`; `stores.nth(0)` text = `home.store.tizen`;
   - `smallLinks` skips links with no box (the section links hide under 960 px, "Get Lablo" under 640 px);
   - the skip link shows on focus (Tab from the top) and lands on `<main id="main">`;
   - a computed-style check of the accent on the `<h1>`'s last sentence (`.landing-title__accent`) and on the main store button;
   - the e2e server is Samsung's page with no prices (`E2E_STORE_ENV`; check whether `E2E_SALE_ENV` reaches the home server);
   - fonts.ts `preload: true` for the display and text faces (decide on Arabic and write the choice under 89d), and `site.spec.ts`' zero-preload checks changed in the same commit.
4. **Run the specs locally only if they don't need the soak's ports.**
   - Check `playwright.web.config.ts` lines 1-100: it starts `next start` on PORT and on E2E_SAMSUNG_PORT, a TV `vite` on TV_PORT, and the relay. Check whether any of them, or the stand-ins, use 8080 or 9998.
   - If none does: `pnpm web:db`, `pnpm web:stand-ins`, then `pnpm build:web` and `pnpm exec playwright test -c playwright.web.config.ts apps/web/e2e/home.spec.ts apps/web/e2e/site.spec.ts apps/web/e2e/subscribe.spec.ts --workers=4`. Then the whole `pnpm verify:web`, alone.
   - If one does: wait for the soak to end (about 17:56), or let CI run them.
   - Look at every new screenshot either way.
5. **The `web-design-guidelines` skill** over the changed files; fix or accept each finding (sentence case is accepted).
   - Optional (Left item 4): the licence section's empty right half at 1440. The board has two licence cards; look for `/buy`'s own keys before adding words.
   - Optional (Left item 5): drop `/dev/site` now that a visitor's page uses the look.
6. **The PR** (see "CI and the merge"). Step 89's PRs stop at needs-you with the preview link.
7. **End the leg** with `handover`, or `needs-you` at the PR.

## Decisions taken (don't re-argue)
- **Leg 435's choices (89d):**
  - the page's root is `<div class="site landing" data-testid="home">`;
  - new `landing-*` classes. `home.css` stays for the link, remind and lost pages until 89e; the form keeps its `home__*` classes and gets restyled under `.landing`;
  - the `<h1>` is `home.hero.title` with its last sentence in the accent (`splitSentence`; the text stays whole);
  - the store buttons say `home.store.*`; the first store that has a page is the main button and the next is quiet;
  - with no store page, `home-updates-link` (`sub.title`) and "Get Lablo" lead to `#updates`;
  - the hero's note is `home.hero.note` in both states: no sentence is joined in code;
  - no illustrations in the large tiles (their words would need keys);
  - no entrance motion yet (the spec allows at most one);
  - `homeHasPrices` reads only the switch, so a malformed value still shows the licence section and `/buy` shows the error;
  - the skip link is hidden by `translateY`, not a 1 px clip, so it keeps its 48 px box.
- **Decision 19 (2026-12-10):**
  - Option A "Afterglow" on every page, plus a richer home page whose words come from the store listings and the legal text;
  - three PRs (89d, 89f, 89h), each merged only on Omar's word after a Vercel preview.
- **Earlier step 89 choices:**
  - 89a: base.css acts only inside `.site`; no metric-matched font fallback; the mark lives in `ui/mark-shapes.ts`.
  - 89b: listing sentences only; items about the trial, the licence or sync show only with prices.
  - 89c: the live screen with "Preview while browsing" off, at 8:47 PM; AVIF first, `loading="eager"` plus `fetchPriority="high"`; the pictures served as they are.
- **"Tv is on" means the LG's open parts now.** Never ask Omar to act at a TV.
- **Decision 18:**
  - every merge to `main` deploys production; migrations stay additive and each needs his word;
  - free tiers until the first paid sale; Frankfurt; Paymentwall alone; info@lablo.net.
- **Domains:** `lablo.net`, with `www` redirecting to it; the relay is `https://relay.lablo.net`. Never use or mention lablo.stream.

## Gotchas
- **The new home page:**
  - `smallLinks` counts `display: none` links as 0 px: change the e2e, not the CSS.
  - The fit check runs `misfits` over `[data-testid=home]`, which now holds the header and the footer too.
  - The step numbers are CSS counters, so each `<li>`'s text is only the step.
  - The `<h1>` and "What Lablo is" hold two text parts. In unit tests, `draw()` strips React's `<!-- -->`.
  - `renderToStaticMarkup` writes `tabindex` in lower case; `srcSet` and `fetchPriority` keep their case.
- **`next dev` for a look** (memory iptv-web-backend-gotchas, "next dev for a quick look"):
  - it writes `apps/web/AGENTS.md`: delete it;
  - the page didn't hydrate there (the form's button stayed disabled): judge scripts under `next start`;
  - `TaskStop` leaves the node child listening: `netstat -ano | grep :3200`, then `taskkill //PID <pid> //T //F`.
- **The hero pictures:** `pnpm hero:pictures` is a local TV e2e run. Only after the soak.
- **The home words:**
  - a new word needs a key that `home-words.test.ts` accepts (a listing sentence, or a label in `LABELS`), drawn through home-words.ts;
  - French needs raw U+00A0 before a colon and inside « »;
  - catalog apostrophes are ’.
- **The website's tests:**
  - test ids and some class strings are read whole;
  - the `requests` fixture fails a page that asks another host;
  - the fit check at 412 and 320 waits for fonts;
  - a new page in `pageHeaders` needs `phone-catalog.test.ts`' `headersWith` and `remote-origin.test.ts`' source list.
- **next/font:** only `app/layout.tsx` imports `ui/fonts.ts`; its options must be literals. A font preloaded there is preloaded on every page.
- **Windows resolves imports without case:** never two files in one folder whose names differ only in case.
- **Mutation scripts:** no outer `timeout`; `taskkill /T` per mutant; a control per group. Leg 435's `C:/Users/Omarm/.claude/jobs/ae8acd73/tmp/mutate89c.py` handles text, byte and new-file mutants, with an id filter as arguments.
- **Before every commit:** the whole `pnpm test` and `pnpm typecheck` pass; run `test/rights-names.test.ts` after `git add`.
- **The LG:**
  - it goes to standby without warning;
  - mute Lablo after every launch (`artifacts/21L-tools/mute.js`);
  - ares tools: `pnpm --dir "<wt>/tools/device" exec ares-*`.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env`. Read them only inside commands that print names and shapes.
- **Vercel:**
  - after a merge, `gh api repos/Omarmarei/Lablo/commits/<sha>/status`;
  - no Vercel CLI login on this PC;
  - before giving Omar the preview link, check that the preview built and which database and mail settings previews use.
- **CI runs on `pull_request` only.**
- **Still true:**
  - never end a reply on a status line without a tool call;
  - never run prettier; edit with Edit and Write;
  - `git commit -F`; scoped `git add`, then `git diff --cached --name-only`;
  - never call Paymentwall for real.
- **Known flakes:**
  - XX:59 text-fit and reminders; relay load counts;
  - player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161;
  - under load: phone-remote-api.spec.ts:2203 and remote-page-api.spec.ts:2449.

## CI and the merge (89d's PR)
1. `scan.sh <wt>`. The helpers `scan.sh` and `wait-runs.sh` are in `C:/Users/Omarm/.claude/jobs/c8f36d92/tmp/`: copy them to your job folder. Accepted:
   - 192.168.1.x;
   - omar@lablo.net, bizdev@paymentwall.com, hello@mail.lablo.net, info@lablo.net, lablo.iptv@gmail.com;
   - the public keys and the config signature.
2. Flip the repo public, alone in its Bash call, and read it back.
3. Push, `gh pr create`, wait about 20 s, and confirm a run started (11 checks, plus Vercel's two).
4. `wait-runs.sh <run id>` in the background, or bounded foreground waits.
5. **Stop here.** Flip the repo private, alone in its call. Then end the leg as needs-you with:
   - the preview link;
   - the three riskiest changes;
   - a line for Omar to approve the hero pictures.
   Merge only on his word: `gh pr merge <N> -R Omarmarei/Lablo --merge`, alone in its call. Then check Vercel's status on the merge commit and look at `https://lablo.net`.
6. After a merge: fetch, `merge --ff-only origin/main`, write the row, commit and push while private.

## Working rules
- Never call EnterWorktree. **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar, **except step 89's**: its three PRs wait for his word after a preview.
- **Production:** any migration, production data write or SQL write needs his word.

## Carry-forward reminders for Omar
- **Secrets:** the Lablo secrets from 9 Dec were not rotated; he accepted the risk. Remind him in one line until he says "rotated" or "stop reminding".
- **The LG soak** runs until about 17:56. It needs the TV on and the PC awake.
- **For step 89:**
  - the mark is provisional until he gives a logo;
  - he approves the hero pictures at 89d's preview;
  - the French and Spanish words (including `home.hero.alt` and `site.skip`) are drafts for the reviewers;
  - the design board is private to him.
- **"Get reminders by email" on the TV** still needs a Lablo code, which means a Paymentwall purchase.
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
- The cap is 500 (leg 436 next: 65 left).
