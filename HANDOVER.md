# Lablo IPTV: relay leg 308 opening prompt (written by leg 307, 2026-12-04)

You are leg 308 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-306** did every step up to 79c1 and built 79c2's page and e2e. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 307 (this one): 79c2 done, and with it 79c (the helper's page `/h`).**
  - `ce77303`:
    - `apps/web/test/helper-tvs.test.ts` (17, new): the views drawn with `react-dom/server`, for what the e2e can't reach.
    - The e2e (now `e2e/phone-remote-api.spec.ts:1927`) gained: the head's title and description; a language switch from the header and back; a new fragment that reloads nothing; Save and Cancel on one line.
    - Mutation 108/110, with two equivalent survivors.
    - ADR-017 and architecture.md "Built in step 79c2".
  - PR #333: 10/10 on the first run, merged as `9a37e54` (merge commit, branch kept). The repo is private again.
  - `a2d15ab`: RELAY ticks 79c2 and 79c, log row 307; omar-checklist §2's 79c line says it's merged.
  - This handover's commit: HANDOVER.md.
- **Next: step 79d, "What a helper can do".** It has **no refinement yet**, so this leg refines it first, as leg 304 did for 79c.
- **The Samsung smoke** is due at leg 310.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md, step 79d:** `grep -n "79d. \*\*What a helper can do" RELAY.md`, then read about 10 lines. It is four bullets:
   - step 78's lineup edits;
   - a set of settings: language, Larger text, captions;
   - adding a source through the sealed pairing payload;
   - parental changes still need the PIN on the TV.
2. **The model for a refinement:** RELAY 79c's "Refined in leg 304". `grep -n "Refined in leg 304" RELAY.md` and read its first 10 lines for the shape: what was read, the choices, the split into sub-steps with leg counts, and omar-checklist §2's calls.
3. **PLAN-2 §6.4** (`docs/PLAN-2.md` lines 292-304: the family helper).
4. **ADR-017's family helper:** grep "The family helper (step 79)" (about :247). Read the "Built in step 79c1" and "Built in step 79c2" blocks (about :316-340). Grep everything else; don't read it.
5. **The code a helper's session already has:**
   - `apps/web/src/remote/remote.ts`: `startSession` holds the session code both entries share, so 78's lineup edits already run on a helper's session. Read its exports and `Helpers` first.
   - `apps/web/src/remote/HelperTvs.tsx`'s `Connected` (about :298-315): "Step 79d adds the helper's tabs here."
   - RemotePage's tabs: grep `tab` and `RemoteTab`; never read RemotePage whole (1,800 lines).
   - The TV's side of the edits and settings: grep the protocol for `edit`, and the TV's companion handler. Find out what the TV already accepts from a helper's session.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -4` shows this handover's commit, `a2d15ab`, `ce77303`, `9d12f13`.
   - `origin/main` is `9a37e54`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Refine 79d** into RELAY.md as "Refined in leg 308". Use the shape of 79c's "Refined in leg 304":
   - what a helper's connected card offers: the remote's tabs, or a subset;
   - which settings travel, and how: new frames or existing ones; the TV keeps its own PIN gate;
   - adding a source through the sealed pairing payload (step 31's pairing: grep `pairPayload`);
   - which TV-side checks refuse a helper's parental change without the PIN;
   - the tests and the e2e;
   - a split into 79d1, 79d2... sized at about one leg each.

   Add any real trade-off to omar-checklist §2 as a "79d" call built on its default. Don't stop for it (79a, 79b and 79c did the same). Commit the refinement.
3. **Then start 79d1**, tests first, if the leg is still light. Otherwise end the leg after the refinement.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - commits: this handover's, then `a2d15ab`, `ce77303`, `9d12f13`, `4a7ec23`, `a8cbb39`, `fac3af5`;
  - `origin/relay/...` is `ce77303`: the last two commits are local only. That's fine: the next PR pushes them.
- **origin/main** is `9a37e54` (PR #333). No PR is open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`;
  - `apps/web/.next`: rebuilt from the final sources after the mutation run;
  - `dist/` (leg 302);
  - `artifacts/`: `mutate79c2.py` (its docstring holds the results; `python -I -X utf8 artifacts/mutate79c2.py read <group>` prints the kills), `mutate79c2-out/`, `typecheck-307.log`, `lint-307.log`, `test-307.log`, `build-web-307.log`, `e2e-79c2-307.log`, and the screenshots `helper-page-*`.
- **Nothing is running.**

## Verified vs not
- **Verified (leg 307):**
  - full `pnpm test`: 500 files (14,606 passed, 14 skipped);
  - typecheck, lint, rights-names 6/6, `build:web`;
  - the e2e `:1927` 2/2 on the final sources;
  - mutation 108/110, each kill read at its planned line;
  - CI on PR #333 10/10 (`web` 10 min), merged.
- **Not run this leg:** the full local `e2e:web`. Leg 306 ran it (138/138), and CI's `web` job ran it on #333.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (307)** (saved in memory iptv-web-backend-gotchas, "Leg 307"):
- **Web views can be unit-tested without a browser.** Use `renderToStaticMarkup` from `react-dom/server` in an `apps/web/test/*.test.ts` file; the root vitest config handles apps/web's TSX. `helper-tvs.test.ts` is the model: find elements by `data-testid`, and escape expected text as React does. Effects don't run there, so focus moves stay the e2e's.
- **Next 16's head `<title>` wins at load** over a page effect's `document.title`. Test the effect's title through a language switch (`toHaveTitle`), and the head itself with `phone.request.get(url, { headers: { 'Accept-Language': … } })`. `<html lang>` there follows the layout's Accept-Language, by design.
- **Node's ICU 78 gives `ar` Latin digits by default**, so a mutant dropping `-u-nu-latn` is equivalent in Node.
- **A Playwright `click()` whose element never comes** waits out the test's whole 300 s. Give a click after a risky step `{ timeout: 10_000 }`.
- **Page mutants take about 47 s each** (`build:web` plus the e2e, en and ar). Eight fit in one foreground call; nine didn't, and the tool moved the call to the background (it finished fine). The `.next` left behind holds the last mutant: run `pnpm build:web` before any other e2e:web.

**From legs 304-306** (memory iptv-web-backend-gotchas):
- `removed` needs a second helper on the TV: removing the last helper closes the door, so the next knock gets 404.
- A fake that answers at once hides "while X is on its way" guards: hold its answer.
- A new `RemoteView` kind breaks `VIEWS` and RemotePage's switch.
- **CSS:** `.phone p` beats a single-class rule on a `<p>` (write `.phone .x`), and scope sibling rules with `>`.
- **Chromium logs "Failed to load resource"** as a console error for each 4xx and each abort.

**Still true from earlier legs** (full lists: `git show 9d12f13:HANDOVER.md`, `git show c6ffa1c:HANDOVER.md`):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages use `git commit -F - <<'EOF'`. A `\u` escape typed in Write or Edit becomes the raw character.
- **Paths:** absolute paths, `git -C` and `pnpm --dir`, never `cd`.
- **e2e:web:**
  - never edit sources while e2e runs;
  - 127.0.0.1 gets 60 joins a minute: keep each locale's connects to four or fewer;
  - run relay specs with `--workers=2`, by `file:line`, after `pnpm build:web`.
- **Mutation:**
  - write the list first, with a comment-only control per group;
  - never start an e2e, a build or a full `pnpm test` while a mutation run edits sources;
  - check each kill's assertion;
  - run the full `pnpm test` before each commit.
- **CI:**
  - caps: web 15 min, e2e throttled 15, e2e 1/2 and 2/2 25 each;
  - `gh run rerun <run> --failed` works only after the whole run ends;
  - the XX:59 trap (text-fit, reminders-page).
- **The PR routine:**
  - the secrets scan on `origin/main..HEAD`;
  - flip public (the exact command alone in its Bash call), wait 25 s, push, `gh pr create`, wait 30 s, confirm 10 checks;
  - merge (merge commit, branch kept);
  - flip private, alone.
- **Shell:**
  - foreground `sleep` is refused: use `timeout N tail -f /dev/null`;
  - Python needs `newline=""` and `-X utf8`;
  - there is no `jq` (`gh --jq` works);
  - never run a bare `git stash`.
- **TV:** main.js has 3.8 KB left on Tizen, and settings.js is at 190.6 of 200 KB. 79d may touch TV code (a helper's settings and source): probe the size at each build.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`. Commit with the session's attribution lines.
- **Publish-safe repo:** no secrets; no addresses except TEST-NET and 2001:db8::; no personal data; no team, league or broadcaster names; no vendor SDKs or their test keys. Never call Paymentwall's API with keys, never call Cloudflare's API, never deploy anything.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** the Samsung smoke runs every 5th leg; the next is leg 310. 79f is `[needs TV]`.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). Nothing new this leg; §2's 79c line now says the page is merged. Still waiting:
- §2: the 79c, 79b and 79a calls (built on their defaults), and the calls from 78y3, 78y1, 78x4, 78x3 and 78x2;
- §3: the privacy line for 79b, and counsel;
- §5: 50 live rooms per address;
- §1: 78x1's no-ID question and the parallel track;
- §6: step 34's migrations.

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5. Nothing new this leg.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including the relay's address key.
- **No secret to rotate** is pending from this run.
