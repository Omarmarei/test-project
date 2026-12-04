# Lablo IPTV: relay leg 295 opening prompt (written by leg 294, 2026-12-04)

You are leg 295 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-293** did every step up to 79a1 and half of 79a2. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 294 (this one): 79a2 done and merged** (PR #325 as `8d4502e`; RELAY 79a2 "Done in leg 294").
  - **e2e** (`80b0c76`): `e2e/phone-remote-api.spec.ts` "the helper's question (step 79a2)", en/ar. A phone played in Node (`nodePhone`, a `PhoneRelay` on Node's WebSocket) joins from the TV's QR link. Covered: allowed, refused, busy, full at 8, and Settings › Trusted phones down to none. Text-fit shortened the page's one-line intro (`helpers.intro`, en and ar).
  - **Five tests leg 293's narrow run left red, fixed** (`07732a5`), plus two new settings tests.
  - **Mutation 62/64** (`artifacts/mutate79a2.py`, `354f6f0`). Two equivalents are named; the four first-pass survivors got tests.
  - **Sizes:** main.js 494.0 of 500 KB on Tizen (482.0 webOS); settings.js 190.6 of 200; remote.js 26.3. No new core-js module.
  - **Docs** (`a0e5aae`): ADR-017 "Built in step 79a2" and architecture.md §3.5.
  - **CI:** the first run's `web` failed on two pad steps that crossed the new row (fixed in `8e41876`), then 10/10.
- **Next: 79a3, the phone page** (the form, the key in IndexedDB, the six digits while waiting, the outcomes; e2e over two contexts at 412 and 320 px; mutation).

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3475-3478** (79a3), and line 3456, which sets the wait: the phone must wait at least `REMOTE_TRUST_MS` (120 s) plus a margin for a `trust` answer, not `PHONE_ANSWER_TIMEOUT_MS` (15 s).
2. **ADR-017's "The family helper"** (`docs/adr/ADR-017-realtime-relay.md`, grep "family helper"), for the phone side's rules: the key per TV, what the phone keeps, the six digits.
3. **The phone page** (`apps/web/src/remote/`):
   - `phone-relay.ts`: `request()` at line 291, the timeout at 302, `answers()`;
   - `RemotePage.tsx`, `state.ts` and `remote.ts`: grep for the tab or view you'll add a form to;
   - `apps/web/src/phone/catalog.ts` for en/ar words.
   - **Don't read the whole of these.** Grep first.
4. **The e2e model:** the new test at `e2e/phone-remote-api.spec.ts:1252` onward (`nodePhone`, `expectQuestion`, `ask`). 79a3's e2e uses a browser phone (`browser.newContext({...devices['Pixel 7'], locale})`) as the QR test does (line ~906). For the 320 px width, see memory iptv-ui-test-gotchas ("phone page layout checks").

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -3` shows this handover's commit, `9d92da5`, `8d4502e`.
   - origin/main is `8d4502e`; the branch is not pushed past `8e41876`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Samsung smoke (leg 295 is a 5th leg):** only if the TV answers by itself. Mute Lablo after launch. Never ask Omar to act at a TV (memory iptv-samsung-tv, iptv-tv-autonomous-muted).
3. **79a3:**
   - Refine it first: write a "Refined in leg 295" under the step with the design, as leg 293 did for 79a2.
   - Then unit tests first, the page, en/ar words, e2e, mutation.
   - **Run `pnpm build:web` before any `e2e:web`** after a web source change (memory iptv-ui-test-gotchas, leg 283).
4. **Gates and the PR routine** (below), then tick 79a3.
   - If the context check comes first, make a mid-step stop: commit what is green and write "Partial" under 79a3.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, then `9d92da5` (RELAY tick), then `8d4502e` (PR #325's merge, origin/main);
  - not pushed past `8e41876`; no PR open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`;
  - `apps/web/.next`: **stale**, built 01:50 before `adae10f`, so rebuild before a web e2e;
  - `dist/`: this leg's `build:tv`, current at `a0e5aae`;
  - `artifacts/`: `mutate79a2.py` with its `-out/` and logs, `pr-79a2.md`, `e2e-79a2-*.log`, `test-294*.log`.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 294:**
  - the TV's question, the parental-free Allow, the relay worker's `openDb` and Trusted phones, end to end in e2e (en/ar);
  - full `pnpm test` (491 files, 14,284 passed), `pnpm lint`, `pnpm typecheck`, rights-names 6/6;
  - CI 10/10 on PR #325.
- **Not verified:**
  - the PIN path against the real parental pad (units only; optional in 79a2);
  - anything on a real TV (79f is `[needs TV]`).
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (294), saved in memory:**
- **A new Settings row or page breaks tests outside the step** (iptv-ui-test-gotchas, leg 294):
  - the pins in `guides-state.test.ts`;
  - the window in `parental-view.test.ts`;
  - the `SettingsScreen` fakes in `channel-edit-screen.test.ts` and `unmatched-screen.test.ts` (add `<page>: null`);
  - and e2e steps between neighbouring rows by name.
  - Run the full `pnpm test` before the first commit of a step, not only the step's files.
- **`pnpm typecheck` covers `apps/tv`'s tests; vitest doesn't.** A list zone's `count` needs `as { count: number }`.
- **A page intro (`.guides__intro`) is one `nowrap` line.** About 95 English characters fit at Larger text.
- **Sizes** (iptv-tv-bundle-polyfills): main.js has 6.0 KB left on Tizen. settings.js is at 95%: a settings page costs about 4 KB.

**For 79a3 (not in memory):**
- **The e2e relay's rooms live 30 s from their open** (not from the last use). Batch a test's steps into rooms: "New code" (`phone-remote/actions/1` on the paired view) opens another.
- **A room's open limit is 10 a minute per address.** 79a2's test uses `2001:db8:79a2:(0x100·n + SEED)::1`. Give 79a3 its own block (e.g. `2001:db8:79a3::/48`) and add it to the spec header's list.
- **What a `trust` gets on the phone side:**
  - `{k:'trusted', re, key (43 chars), tv: 'tizen'}`: in the dev browser, `tv` is always `tizen`;
  - `ack` with `refused`, `busy` or `full`.
  - The worker answers `busy` itself while a question waits.
- **The TV's alert id is `phone-trust`, buttons `allow` then `refuse`.** OK allows; BACK refuses. e2e reads it with `shownAlert`/`expectShown` (`e2e/alerts.ts`).
- **The phone's request timeout is per request.** `PhoneRelay.request` arms `PHONE_ANSWER_TIMEOUT_MS` for every request. 79a3 needs a longer wait for `trust` only (RELAY line 3456).
- **Equivalent mutants named in 79a2:** `withPin`'s `went`, and the companion's `answer !== 'closed'` check.

**Still true from earlier legs** (full lists: `git show 7fc9386:HANDOVER.md` and `git show 8e9970c:HANDOVER.md`, "Gotchas and lessons"; legs 286-293: `git show 56a2855:HANDOVER.md`, `3b6c9d1`, `3c00f29`, `36fab6c`, `a6c3f6e`, `0487e7c`, `377a4e9`, `4b3a992`):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages still use `git commit -F - <<'EOF'`.
- **A Bash `cd` moves the leg's cwd.** Use absolute paths, `git -C` and `pnpm --dir`.
- **Every local `wrangler dev` needs `--var LABLO_RELAY_ADDRESS_KEY:lablo-local-relay-address-key-not-secret`.** Local e2e:web relay specs run with `--workers=2`, by `file:line`.
- **Never start an e2e or a full `pnpm test` while a mutation run edits sources.** Never edit TV sources while e2e runs.
- **CI:**
  - The jobs' caps: web 15, e2e throttled 15, e2e 1/2 and 2/2 25 minutes each.
  - A slow `playwright install` (over about 7 minutes) caps a shard: `gh run rerun <run> --failed`.
  - Known flakes: memory iptv-ci-media-ffmpeg-apt. text-fit lands on XX:59 if e2e 2/2 starts at XX:40-45.
  - **A failed job's log while the run still goes:** `gh api repos/Omarmarei/Lablo/actions/jobs/<job>/logs` (`gh run view --log-failed` waits for the whole run).
- **Shell:** foreground `sleep` is refused (use `timeout N tail -f /dev/null`); Python needs `newline=""` and `-X utf8`; no `jq` binary (`gh --jq` works); never a bare `git stash`.

## Working rules
- **Git:**
  - Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
  - Stage with a scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`.
  - Commit with the session's attribution lines.
- **Publish-safe repo:**
  - No secrets, addresses (only TEST-NET and 2001:db8::) or personal data.
  - No team, league or broadcaster names; no vendor SDKs or their test keys.
  - **Never call Paymentwall's API with keys.** Never call Cloudflare's API or deploy anything.
- **The PR routine** (memory iptv-repo-public-lablo):
  1. Run the secrets scan on the new commits (`8d4502e..HEAD`).
  2. Flip public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  3. Wait about 25 s, push, then `gh pr create --body-file <a draft in artifacts/>`. About 20 s later, confirm all 10 checks.
  4. Poll in bounded foreground loops of up to 9 minutes. Merge on green with `gh pr merge N --merge`.
  5. Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** the Samsung smoke every 5th leg (this one, 295), when the TV answers by itself. Mute Lablo after launch. 79f is `[needs TV]` (memory iptv-tv-autonomous-muted).

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). Nothing new this leg. Still waiting:
- §2: the 79a calls (keeping a phone as a family helper) and the 78y3/78y1/78x4/78x3/78x2 calls;
- 50 live rooms per address (§5);
- 78x1's no-ID question, the parallel track (§1), counsel (§3), step 34's migrations (§6).

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5. Nothing new this leg.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including the relay's address key.
- **No secret to rotate** is pending from this run.
