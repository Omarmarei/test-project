# Lablo IPTV: relay leg 433 opening prompt (written 2026-12-10 ~09:50 Cairo by leg 432)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.
- **Your step: 89b, the home page's words.** Step 89 is the website's new look "Afterglow" (decision 19). 89a is done.

## What leg 432 did
- **The LG is still silent** (about 09:03 Cairo): `ares-device --system-info --device tv` timed out. No reminders check, no soak (one line under RELAY.md line 49). **Nothing of a soak is running.**
- **Step 89a: done**, ticked:
  - `6f12fa0`: `apps/web/e2e/site.spec.ts` plus two footer fixes in `ui/site.css` and `ui/SiteFooter.tsx`;
  - `a8d1ceb`: the tick, the 89a notes and the progress row.
- **site.spec.ts** (5 tests) passes. It found three things, all fixed:
  - the spec's font-name compare (next/font quotes the names);
  - French's footer links dropping under the about column at 1280;
  - "Contact:" running into the address (white space between flex items collapses; now a `column-gap`, pinned by a spacing check).
  - Every screenshot was looked at.
- **Gates:**
  - `pnpm verify:web`: unit 596, the build, and e2e:web 241 of 243. The two that failed are **flake candidates**, untouched by 89a, and both passed alone (4/4): `e2e/phone-remote-api.spec.ts:2203` and `e2e/remote-page-api.spec.ts:2449`.
  - Lint, `pnpm typecheck` and `pnpm test` (550 files): green.
  - Mutation 7/7, each kill read. Two new e2e checks came with it: every face keeps its `unicode-range`, and no `link[rel=preload][as=font]`.
- **The guidelines review** fixed two things:
  - `translate="no"` on the footer's address;
  - a hover state on the header's home link.
- **Two items moved to 89d on purpose** (written in 89d's block):
  - a skip link, once the header gets section links;
  - font preloading for the hero's faces, which means changing the zero-preload checks in site.spec.ts in the same commit.

## Status
- **Git (checked ~09:50):**
  - the branch is at the handover commit (this file), over `a8d1ceb` and `6f12fa0`, all pushed; origin/main is `cbaab20`;
  - `git status` is clean;
  - the docs commits since `cbaab20` (`e2e8e3f`, `da3b5a0`, `bb023ae`, `2a1130d` and the legs' docs) ride the first PR (89d);
  - the repo is **PRIVATE**.
- **Docker Desktop** is running, with `lablo-web-*` containers (postgres, redis, redis-rest, s3) up from `pnpm web:db` and `pnpm web:stand-ins`. After a restart, start it with `"C:\Program Files\Docker\Docker Desktop.exe"`.
- **`apps/web/.next` is a clean build** of `6f12fa0` (the mutation script's last step rebuilt it).
- **Other sessions:** Omar's guided session may commit docs (docs/store, docs/omar-checklist.md) in this worktree. Use scoped adds, and don't end needs-you because of them.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty (plus any docs of the guided session); `log --oneline -3` starts with the leg 432 handover commit, then `a8d1ceb`, `6f12fa0`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
   - **The LG:** one `pnpm --dir "<wt>/tools/device" exec ares-device --system-info --device tv` (40 s timeout).
     - If it answers: write it under RELAY.md line 49, and follow lines 41-48 (the soak in the background in chunks of an hour or less, with its guards) beside step 89.
     - If not: one line there, and carry on.
2. **Read narrowly:**
   - RELAY.md 89b (line 5553, 3 lines) and step 89's rules (5524-5532);
   - `docs/design/site-redesign.md` "The home page, top to bottom" (lines 50-71): the sections whose words 89b writes;
   - `docs/store/listing-{en,ar,fr,es}.md`: the sentences' source;
   - the legal text's "what Lablo is" and the privacy note: the keys `home.*` already quote them; grep `legalDoc` in `apps/web/src/app/page.tsx`;
   - `apps/web/test/site.test.ts` lines 186-200 (`listingImportant`, `plainQuotes`: catalogs type ’, listings type ');
   - `apps/web/src/phone/catalog.ts` line 438 on: the 22 existing `home.*` keys, English at about 438 and Arabic at about 930; fr and es in `catalog-fr.ts` / `catalog-es.ts`;
   - `apps/web/test/phone-catalog.test.ts`' rules (grep its `it(` names): Arabic letters, French spacing, the key count equal to English.
3. **Build 89b:**
   - new `home.*` keys in four languages, for the spec's sections, each sentence taken from the listing of its language or from the legal text;
   - a unit test that reads `docs/store/listing-<lang>.md` and fails any sentence not in it. Button and menu labels are excepted, listed in the test;
   - numbers from `LICENCE_TERMS`, never typed;
   - fr and es stay drafts for the reviewers.
   - No page uses the keys yet (89d draws them). Check that `lablo/no-hard-coded-text` and the catalog tests accept keys nothing uses yet; if a test fails on unused keys, read why before changing it.
4. **Gates** (89b changes only catalogs and tests):
   - `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm exec vitest run apps/web/test`;
   - `pnpm verify:web` only if a web source changed;
   - mutation with the list written first: a listing sentence changed in one language, and a key's count off in one language;
   - commit, tick 89b, add the progress row, commit, push while private.
5. **89c (the hero's pictures)** only if the leg is still light. RELAY.md 89c (line 5556) needs a demo catalog and captures at 1920x1080 from the e2e harness. That is TV work, so read memory iptv-ui-test-gotchas first.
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
- **Leg 432's:**
  - the footer's two columns share the row (`flex: 1 1 320px`);
  - the English pills wrapping at 412 px is accepted: the header is built to wrap them, and that set of names is a few pixels wider.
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
- **The website's tests** (the spec's "What must not break" lists them):
  - every `data-testid`;
  - some class strings read whole;
  - the `requests` fixture fails a page that asks another host for anything;
  - the fit check at 412 and 320 waits for fonts.
  - A new page in `pageHeaders` needs two test lists: phone-catalog.test.ts' `headersWith` and remote-origin.test.ts' source list. `/dev/site` is deliberately not in `pageHeaders`.
- **Flex layouts** (leg 432):
  - white space between flex items collapses: use `gap`;
  - a wrapping flex row drops a whole column when its one-line width doesn't fit: give columns a `flex-basis`;
  - reset it in the phone's column layout, where a basis becomes a height.
- **next/font:**
  - variables hold quoted names (`'displayFace'`);
  - `next/font/local` throws in Vitest: only `app/layout.tsx` imports `ui/fonts.ts`;
  - its options must be literals.
- **Windows resolves imports without case:** never give two files in one folder names that differ only in case (`Mark.tsx` / `mark.ts`).
- **Before the first code PR (89d), check what a store TV build calls at start** now that `lablo.net` resolves. No e2e or engines test routes or blocks it, so a licence or trial call could write production rows: block it in the tests if one writes.
- **One heavy command at a time** (`build:web`, `e2e:web`, the unit run), with `--workers=4` at most.
- **Python:** `python -I` hides the user site's Pillow. Run your own scripts without `-I`; keep `-I` for downloaded files.
- **Mutation scripts:** no outer `timeout`; `taskkill /T` per mutant; a control per group. Leg 432's `C:/Users/Omarm/.claude/jobs/1e5b0009/tmp/mutate89a.py` is a working shape: copy it to your job folder.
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
  - new candidates, e2e:web under load: phone-remote-api.spec.ts:2203 and remote-page-api.spec.ts:2449.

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
- **The LG was silent at 08:40 and again at 09:03.** The soak needs it on and out of standby, and the PC awake, for about 8 hours.
- **For step 89:**
  - the mark on the new site is provisional until he gives a logo;
  - he approves the hero's pictures at the first PR's preview;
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
- The cap is 500 (leg 433 next: 68 left).
