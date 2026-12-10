# Lablo IPTV: relay leg 432 opening prompt (written 2026-12-10 ~09:20 Cairo by leg 431)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.
- **Your step: finish 89a (the website's foundation), then 89b if the leg is still light.** Step 89 is the website's new look "Afterglow" (decision 19).

## What leg 431 did
- **The LG was in standby** (08:38-08:41 Cairo): `ares-device` timed out, `lanscan.py` found no TV on 192.168.1.0/24, 192.168.1.x answered ARP only. So no reminders check and no soak (RELAY.md line 49). Step 34's "Get reminders by email" also needs a Lablo code on the TV, so it waits for Paymentwall anyway. Step 42's LG 8 h soak stays open. **Nothing of a soak is running:** no mock, no `ares-inspect`, no dev server.
- **Step 89a: partial**, commit `189f9fb` (pushed while private). RELAY.md 89a (grep `- \[ \] 89a\.`; its "Refined in leg 431" and "Leg 431: partial" lines, about 5537-5547) holds what was built and **what is left, in order**. Built:
  - `apps/web/src/ui/`: `tokens.css` and `base.css` (loaded once by `app/layout.tsx`; base.css acts only inside `.site`), `fonts.ts` + `fonts/` (three woff2 subsets with `OFL-*.txt`), `mark-shapes.ts`, `Mark.tsx`, `theme.ts`, `SiteHeader.tsx`, `SiteFooter.tsx`, `site.css`;
  - `app/icon.tsx`, `app/apple-icon.tsx`, `app/opengraph-image.tsx` (static at build);
  - the sample page `app/dev/site/page.tsx` + `sample.css` (404 on Vercel);
  - the catalog key `site.important` in en/ar/fr/es (the listings' "Important" first sentence);
  - `legalPath` moved to `legal/legal-lang.ts` (LegalPage re-exports it);
  - `apps/web/test/site.test.ts` (16 tests).
  - Green: eslint on the changed files, `pnpm typecheck`, `pnpm test` (550 files), `pnpm build:web`.
- **Uncommitted, on purpose:** `apps/web/e2e/site.spec.ts`. It is written and has **never run**, so it stayed out of the commit as unverified work. That is the only change in `git status`.

## Status
- **Git (checked ~09:15):** branch at `189f9fb`, pushed; origin/main is `cbaab20`. The four docs commits before it (`e2e8e3f`, `da3b5a0`, `bb023ae`, `2a1130d`) ride the first PR (89d). The repo is **PRIVATE**.
- **Docker Desktop** was started by leg 431 at about 08:47 (it answered `docker info`: 16 GB VM). After a restart, start it again: `"C:\Program Files\Docker\Docker\Docker Desktop.exe"`.
- **Other sessions:** Omar's guided session may commit docs (docs/store, docs/omar-checklist.md) in this worktree. Its changes are its own: use scoped adds, and don't end needs-you because of them.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` shows only `?? apps/web/e2e/site.spec.ts` (plus any docs of the guided session); `log --oneline -3` starts with `189f9fb`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
   - The LG: one `pnpm --dir "<wt>/tools/device" exec ares-device --system-info --device tv` (40 s timeout). If it answers, write it under RELAY.md line 49 and follow lines 41-48 (the soak in the background, chunks of an hour or less, its guards) beside step 89. If not, one line there and on.
2. **Read narrowly:** RELAY.md's 89a block (about lines 5532-5547) and step 89's rules above it (5523-5531); `docs/design/site-redesign.md` only where a finding needs it (107 lines); `apps/web/e2e/site.spec.ts` (the spec to run); `apps/web/e2e/home.spec.ts` lines 1-60 (the fit-check pattern it copies). Memory iptv-site-redesign-afterglow ("Leg 431 lessons").
3. **Run the spec.** `pnpm build:web` (the build changed since leg 431's run only if you edit), `pnpm web:db`, `pnpm web:stand-ins`, then `pnpm e2e:web --project=phone site.spec.ts --workers=4`. Check the ports first: 3101, 3102, 5393, 8790. Things to expect and fix:
   - **The font files' count:** each sample page should fetch exactly three woff2 files (English pages need Readex Pro for the "العربية" pill; Arabic pages need DM Sans for the Latin pills and Space Grotesk for "IPTV"/"LG" in the `<h1>`).
   - **`document.fonts`' family names** against the `--font-face-*` values: the spec compares them with the quotes stripped. Fix the compare if Next names them differently.
   - **The desktop row checks at 1280** (the header on one row, the footer in two columns), and the colour pins (ground `rgb(7, 9, 13)`, text `rgb(238, 242, 247)`, dot and address `rgb(63, 208, 194)`, draft `rgb(242, 184, 75)`, `letter-spacing` normal in Arabic).
   - **The landing-page test:** the faces load under `/`'s CSP with no `securitypolicyviolation`; `link[rel=icon]` serves exactly `markSvg(ICON_LOOK)`; the Apple icon is 180x180; `og:image` starts with `https://lablo.net/opengraph-image`, and its path answers 1200x630 locally; `theme-color` is `#07090D`. Next may print the content type with a charset or the icon link differently: adjust the assertion to what Next does, never the product.
   - **Look at every new screenshot:** `artifacts/screenshots/site-<lang>-{412,320,1280}.png`.
4. **The other gates** (89a's "Left" items 2-3):
   - e2e:web's `home`, `legal`, `buy` and `phone` specs, then the whole `pnpm verify:web`. The layout dropped the body's inline style for base.css and added the font classes on `<html>`; base.css should change nothing on those pages.
   - Run the `web-design-guidelines` skill over `apps/web/src/ui/*`, `app/layout.tsx`, the three icon files and `app/dev/site/*`; no open finding (sentence case is accepted).
   - **Mutation, list written first,** each mutant with its named killing test:
     1. a base.css rule outside `.site` → site.test "touch no page…";
     2. a token value changed → site.test "hold every token…";
     3. `site.important` changed in fr → site.test footer (fr);
     4. a coordinate changed in `Mark.tsx` only → site.test "the mark";
     5. a `unicode-range` dropped from `fonts.ts` → site.spec's font file count (an extra file) or the family set;
     6. `preload: true` on one face → e2e font count on `/p`? Pick a check that can see it (a `link[rel=preload][as=font]` count of 0 on `/`), add it, then run the mutant;
     7. `font-src` widened → site.test "keep every page's policy".
     Read which check failed for each kill.
   - Commit the spec with any fixes, tick 89a with its commits, add a progress row, commit, push while private.
5. **89b (the home page's words)** only if this leg is still light (well below the context check): RELAY.md 89b's block. Its test should reuse site.test.ts' `listingImportant`/apostrophe rule idea: a sentence must appear in `docs/store/listing-<lang>.md` (typographic ’ in fr catalogs vs straight ' in the listings).
6. **End the leg** with `handover`. The first PR comes at 89d, and step 89's PRs never merge without Omar's word (see "CI and the merge").

## Decisions taken (don't re-argue)
- **Decision 19 (2026-12-10), the website's look:**
  - Option A "Afterglow";
  - every page, plus a richer home page whose new words come from the store listings and the legal text;
  - three PRs (89d, 89f, 89h), each merged only on Omar's word after a Vercel preview.
- **Leg 431's 89a choices** (written under 89a):
  - base.css acts inside `.site` only (pages move one by one);
  - the fonts have no metric-matched fallback and are not preloaded yet;
  - the mark lives in one data file;
  - `/dev/site` is the sample page until 89d;
  - the share image has no words.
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
- **Windows resolves imports without case:** `Mark.tsx` beside `mark.ts` made `import { Mark } from './Mark'` load `mark.ts` (`.ts` is tried before `.tsx`), so the component was `undefined`. Hence `mark-shapes.ts`. Never give two files in one folder names that differ only in case.
- **`next/font/local` runs only in Next's compiler:** in Vitest it throws. Only `app/layout.tsx` imports `ui/fonts.ts`; components use the CSS variables. Its options must be literals (no constants).
- **The fonts' fallback:** with `adjustFontFallback` on, next/font adds a `local("Arial")` face with no `unicode-range` to the variable. It would draw Arabic letters in Arial before Readex Pro. Keep it off, or split the stacks by `:lang(ar)`.
- **Before the first code PR (89d), check what a store TV build calls at start** now that `lablo.net` resolves. No e2e or engines test routes or blocks it, so a licence or trial call could write production rows: block it in the tests if one writes.
- **The website's tests** (the spec's "What must not break" lists them):
  - every `data-testid`;
  - some class strings read whole;
  - the `requests` fixture fails a page that asks another host for anything;
  - the fit check at 412 and 320 waits for fonts.
  - A new page in `pageHeaders` needs two test lists: phone-catalog.test.ts' `headersWith` and remote-origin.test.ts' source list. `/dev/site` is deliberately not in `pageHeaders`.
- **One heavy command at a time** (`build:web`, `e2e:web`, the unit run), with `--workers=4` at most.
- **Before every commit**, the whole `pnpm test` and `pnpm typecheck` pass. Run `test/rights-names.test.ts` after `git add`.
- **The LG:**
  - it goes to standby without warning, and then answers ARP only;
  - mute Lablo after every launch;
  - ares tools: `pnpm --dir "<wt>/tools/device" exec ares-*`.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env`. Read them only inside commands that print names and shapes.
- **Vercel:** after a merge, `gh api repos/Omarmarei/Lablo/commits/<sha>/status`. No Vercel CLI login on this PC. Before giving Omar a preview link at 89d, check that the preview built and which database and mail settings previews use.
- **CI runs on `pull_request` only.** A push with no PR starts nothing.
- **Still true:**
  - never end a reply on a status line without a tool call;
  - never run prettier; edit files with Edit and Write (leg 431 appended its progress row with printf: use Edit);
  - commit through `git commit -F`; scoped `git add`, then `git diff --cached --name-only`;
  - keep the repo publish-safe (TEST-NET, example.com, no rights-holder names);
  - never call Paymentwall for real.
- **Known CI flakes:**
  - XX:59 text-fit and reminders; relay load counts;
  - player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161.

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
- **The LG was in standby at 08:40.** The soak needs it on and out of standby, and the PC awake, for about 8 hours.
- **For step 89:** the mark on the new site is provisional until he gives a logo; he approves the hero's pictures at the first PR's preview; the design board is private to him.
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
- The cap is 500 (leg 432 next: 69 left).
