# Lablo IPTV: relay leg 303 opening prompt (written by leg 302, 2026-12-04)

You are leg 303 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-301** did every step up to 79b3a (merged as `1e2f560`). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 302 (this one): 79b3b part 1, a mid-step stop at the context check.**
  - **Built and committed green** (`91811b3`): `LazyFile.fetch()`; remote.js's mark (`apps/tv/src/remote/HelperMark.tsx`, `helper-mark.css`, `RemoteFile.Mark`); main's `apps/tv/src/lazy/helper-mark-root.tsx` (`loadMarkOnConnect`, `HelperMarkRoot`) and its root before the alerts'; Settings › Trusted phones' "Connected now" (`HelpersEngine.connected` via `linkedHelpers`); words in en-remote.ts, en.ts and ar.ts.
  - **Two changes from the plan, both written under RELAY 79b3b "Built in leg 302":**
    - The mark sits **under the header row** (`top: safe-y + 80px`, the top-end corner) on an opaque pill: at the header's height it covered the live screen's Home button and icons.
    - **A 79b3a bug the Arabic e2e found:** the listener started at the first paint, while `<html lang>` was still index.html's `en`, so an Arabic TV's helper hello said `en`. It now starts on LiveApp's new `onLanguage` prop (main's `listenForHelpers`).
  - **Verified:** e2e `phone-remote-api.spec.ts:1646` en/ar 2/2 and 79b3a's `:1550`; full `pnpm test` 498 files (14,477 passed); typecheck; lint; rights-names 6/6; the full `pnpm e2e:web --workers=2` 136/136 (6.8 min). main.js 496.2 of 500 KB on Tizen (+0.8; webOS 484.2), settings.js 190.7 of 200, remote.js 26.7.
- **Next: finish 79b3b**: mutation, docs, the PR (RELAY.md "Built in leg 302", its last bullet "Left, in order").

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md:** grep `Built in leg 302` and read that block (about 10 lines under 79b3b, near line 3576).
2. **Mutation:**
   - `artifacts/mutate79b3a.py` (the template) and `artifacts/mutate79b3a-read.py`.
   - Memory `mutation-script-windows`.
3. **Code under mutation** (read only what each mutant touches):
   - `apps/tv/src/lazy/lazy-file.ts` (`fetch`, the end of `createLazyFile`);
   - `apps/tv/src/remote/HelperMark.tsx` and `helper-mark.css`;
   - `apps/tv/src/lazy/helper-mark-root.tsx`;
   - `apps/tv/src/lazy/helper-link.ts` (`linkedHelpers`);
   - `apps/tv/src/settings/HelpersPage.tsx` (`helperLine`, `HelperItem`, the `connected` read);
   - `apps/tv/src/settings/helpers-page.ts`;
   - main.tsx (grep `remoteHost`, `listenForHelpers`, `markRoot`);
   - `apps/tv/src/live/LiveApp.tsx` (grep `onLanguage`).
4. **Docs:** ADR-017 "Built in step 79b3a" (`docs/adr/ADR-017-realtime-relay.md` ~line 298) and architecture.md "Built in step 79b3a" (~line 3672). Add "Built in step 79b3b" after each.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -4` shows this handover's commit, `3931101`, `91811b3`, `bbf4fa2`.
   - origin/main is `1e2f560`; `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Mutation** `artifacts/mutate79b3b.py` (from `mutate79b3a.py`). Write the list first, with a comment-only control per group, and read each kill at its test. Candidates:
   - **fetch:** the body emptied; `request()` swapped for a bare `options.load()` (no sharing); the `.catch` dropped.
   - **HelperMarkView:** the empty-list `null`; the `slice`; `HELPER_MARK_MAX`; `key`; `data-phone`; the message key.
   - **loadMarkOnConnect:** each of its three guards.
   - **HelperMarkRoot:** `role` / `aria-live`; the `helpers` prop.
   - **linkedHelpers:** `connected`'s `phone` → `id`.
   - **Settings:** `helperLine`'s order; `data-connected`; the page's `connected` (`indexOf`, killed only by the e2e).
   - **main:** `remoteHost.value = remotePage`; the mark root's render; `onLanguage={listenForHelpers}`; LiveApp's `onLanguage?.()`. These are killed by the e2e at `file:line`: `:1646` (en/ar) and `:1550`.
   - **CSS:** the `top` offset (the e2e's `headerBottom` check) and `z-index` (`elementFromPoint`). The opaque background only adds safety: say so in the script, don't count it.
3. **Docs:** ADR-017 and architecture.md "Built in step 79b3b". Say:
   - the mark's place and why it moved under the header row;
   - `fetch()`;
   - the root and its live region;
   - the `onLanguage` start and the bug behind it;
   - the sizes and the tests.
4. **Gates, then the PR routine** (memory iptv-repo-public-lablo):
   - full `pnpm test`, typecheck, lint, rights-names after `git add`;
   - secrets scan of `1e2f560..HEAD`;
   - flip public (the exact command alone in its Bash call), push, PR, CI 10/10;
   - merge (merge commit, keep the branch), flip private;
   - tick 79b3b with the merge commit and add a progress-log row.
5. **Then 79c** (RELAY "79c. The helper's page"), only if the leg is still light.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, then `3931101` (RELAY "Built in leg 302" and the log row), `91811b3` (79b3b part 1), `bbf4fa2` (leg 301's handover), `de1b7da`, `1e2f560` (origin/main).
  - `origin/relay/iptv-20261101-214120` is still at `9d1955c` (not pushed this leg); no PR is open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`, `apps/web/.next`;
  - `dist/`: built this leg from `91811b3`'s code;
  - `artifacts/`: `typecheck-302*.log`, `lint-302.log`, `test-302.log`, `build-tv-302.log`, `e2e-302-mark{,2,3}.log`, `e2e-302-79b3a.log`, `e2e-web-302-full.log`, `screenshots/helper-mark-{en,ar}-*.png`, plus 79b3a's mutation files.
- **Nothing is running.**

## Verified vs not
- **Verified (leg 302):** the e2e `:1646` en/ar and `:1550`; the full e2e:web 136/136; full `pnpm test` 498 files (14,477 passed, 14 skipped); typecheck; lint; rights-names 6/6; `pnpm build:tv` within every budget.
- **Not verified:**
  - 79b3b's mutation, docs, CI;
  - the old-engine walk (`verify:engines`), which CI runs. The new CSS is `calc()`, `display: table` and margins: no flex gap.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (302):**
- **At the start's first paint `<html lang>` is still index.html's `en`.** LiveApp sets it after `loadLanguage` answers. Anything that reads the page language at launch must wait for LiveApp's `onLanguage`, and needs an Arabic e2e: the English one can't see it. Saved in memory iptv-relay-workerd-gotchas.
- **The live screen's header row is full to its end.** An overlay "in the top corner" covers its buttons. Look at the e2e screenshots of a new overlay on the live screen, not only at `misfits`: it checks the overlay's own box, not what it covers.
- **A translucent scrim (`--color-scrim`) lets the text under it show through.** An overlay over UI needs an opaque surface.
- **The 79b3b test runs about 8 s per locale.** Its TV joins: the remote's room, the door, and 3 knocks taken, so 5 per locale. The full e2e:web passed with them.
- **main.js has 3.8 KB left on Tizen.** Saved in memory iptv-tv-bundle-polyfills.

**Still true from earlier legs** (full lists: `git show bbf4fa2:HANDOVER.md`, `git show 9a72f6f:HANDOVER.md`, and the hashes they name):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages use `git commit -F - <<'EOF'`. A `\u` escape typed in Write or Edit becomes the raw character.
- **Paths:** use absolute paths, `git -C` and `pnpm --dir`, never `cd`.
- **e2e:web:**
  - Run local relay specs with `--workers=2`, by `file:line`. Inserted lines move every later test's line: grep the test's line again before each run.
  - Never edit TV sources while e2e runs (Vite reloads).
  - 127.0.0.1's 60 joins a minute: Node sockets use `socketAt` with their own address. Count with leg 301's method if `web` sees rooms refused.
  - The TV is Vite dev on port 5393 (live sources).
  - `pnpm build:web` first after a web change.
- **Mutation:**
  - Never start an e2e, a build or a full `pnpm test` while a mutation run edits sources.
  - Run the full `pnpm test` before each commit.
- **CI:**
  - Caps: web 15 minutes, e2e throttled 15, e2e 1/2 and 2/2 25 each.
  - `gh run rerun <run> --failed` works only after the whole run ends.
  - A failure that repeats on a rerun is not a flake: reproduce it locally.
  - The XX:59 trap (text-fit, reminders-page).
  - Flip the repo private as soon as a fix is decided, and public again before the push.
- **Shell:** foreground `sleep` is refused (use `timeout N tail -f /dev/null`); Python needs `newline=""` and `-X utf8`; there is no `jq` (`gh --jq` works); never run a bare `git stash`.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`. Commit with the session's attribution lines.
- **Publish-safe repo:** no secrets, no addresses except TEST-NET and 2001:db8::, no personal data, no team, league or broadcaster names, and no vendor SDKs or their test keys. Never call Paymentwall's API with keys, never call Cloudflare's API, and never deploy anything.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** the Samsung smoke runs every 5th leg (next: 305), only when the TV answers by itself; mute Lablo after launch. 79f is `[needs TV]`.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). **Nothing new this leg.**
- The mark's place (under the header row, not in the corner above it) stays inside §2's 79b default ("‹name› is connected" shows).
- Still waiting:
  - §2: the 79b calls, the 79a calls, and the calls from 78y3, 78y1, 78x4, 78x3 and 78x2;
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
