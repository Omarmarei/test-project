# Lablo IPTV: relay leg 291 opening prompt (written by leg 290, 2026-12-04)

You are leg 291 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-289** did every step up to 78y2 and built 78y3. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 290 (this one): 78y3 merged; 78y ticked.**
  - **78y3** (the relay's cost guard, at most 50 live rooms per address): **PR #323 merged as `8f96bd8`**.
    - Checks this leg: `pnpm test` 14,179 passed, typecheck, lint, the relay's dry-run bundle (`env.ADDRESSES (Address)` bound), the relay e2e:web specs 44/44 locally. Secrets scan clean.
    - CI 10/10 green, on the third try of `verify (e2e 1/2)`: twice its 25-minute cap after slow `playwright install`s (11.5 and 9 min); no test failed.
  - **78y** ticked: 78y1, 78y2 and 78y3 are all merged.
  - **Step 79's pointers** are written under step 79 in RELAY ("Refine first against", gathered in leg 290). **79a is not started:** no code, no refinement.
  - **Samsung smoke:** skipped. The PC was on home Wi-Fi (192.168.1.x), and the TV's last address (10.50.231.x) didn't answer. The next smoke is due at leg 295.
  - **Commits:** `4c1c8cb` (the RELAY tick, step 79's pointers, the checklist's 78y3 line), then this handover's commit. Pushed.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md step 79:** grep `^- \[ \] 79\. ` and read from there to the end of 79f (about 35 lines). Start with the "Refine first against" block.
2. **PLAN-2 §6.4** (`docs/PLAN-2.md:292-303`, 12 lines) and §6.3's design (`:268-290`) for the companion it builds on.
3. **The code the pointers name, narrowly:**
   - `packages/crypto/src/relay-session.ts:1-30` (the handshake and the six-digit SAS);
   - `apps/tv/src/remote/companion.ts:21-170` (the header, `RemoteView`, `RemoteAction`, `CompanionOptions`) and `:300-330` (the `hello` handler that shows `allow` with `sas`);
   - `packages/data/src/household-record.ts` (the `kv` record and backup-field pattern) and `packages/data/src/backup-service.ts:1-60`;
   - `packages/protocol/src/relay-frames.ts`: its exports first.
4. **Memory:** iptv-pairing-test-gotchas, iptv-relay-workerd-gotchas, iptv-data-layer-test-gotchas ("a new profile field's touch list"), iptv-tv-bundle-polyfills (settings.js 186.7 of 200 KB; remote.js's budget), iptv-store-build-test-copy, iptv-i18n-on-demand (remote.js's English is in en-remote.ts).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -3` shows this handover's commit, then `4c1c8cb` and `8f96bd8`. origin/main is `8f96bd8`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Step 79a, Enrolment: refine it first**, writing the refinement under 79a in RELAY as earlier steps did ("Refined in leg 291"). It must settle:
   - **The flow:**
     - The phone page (`/r`, a paired session) offers "Keep this phone as a helper".
     - The phone makes a long-term key pair and sends its public key in a new sealed request.
     - The TV shows an approval with the session's six digits; the phone shows the same six.
     - "Allow" on the TV keeps the phone; the TV answers with its own long-term helper key (79b's room key).
   - **Where the TV keeps it:**
     - A `kv` record plus a field in the backup document, as `household-record.ts` does. That leaves profile v10 to step 80d; say why if you choose otherwise.
     - What a restored TV keeps.
   - **Where the phone keeps it:** IndexedDB, per 79c. 79a only needs to keep it.
   - **Settings › Trusted phones** with remove: a name per phone, the date it was added, and what removal does (79b's room refuses that key).
   - **Limits:** how many phones, and what happens at the limit.
   - **Each call:** record it in omar-checklist §2 as earlier refinements did.
   - **A split:** if the refinement shows 79a is more than two legs, split it (79a1 the TV and storage, 79a2 the phone page, for example) and say so in the plan.
3. **Then build** under the project's rules: tests first (red on the old code), mutation written first, e2e en/ar, text-fit, `build:tv` budgets, docs (ADR-017 or a new section, architecture.md), then the PR routine below.
4. **At the context check:** a mid-step stop (commit what's green, write "Partial in leg 291" under the step, hand over).

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, on `4c1c8cb` (the RELAY tick), on `8f96bd8` (PR #323's merge, = origin/main);
  - pushed; no PR open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`, `apps/web/.next` (leg 286), `dist/` (leg 288's `build:tv`);
  - `artifacts/`: leg 290's `test-290.log`, `typecheck-290.log`, `lint-290.log`, `e2e-web-290.log`, `pr78y3.md`, plus earlier legs' files.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 290:** everything under "Status" above. 78y3 is on main with a green CI.
- **Not run:** anything on Cloudflare, since nothing deploys before step 34.
- **Migrations and deploys:** none.
  - The relay's `v2` Durable Object migration applies at step 34's first `wrangler deploy`, after `wrangler secret put LABLO_RELAY_ADDRESS_KEY` (omar-checklist §1).
  - Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (290), saved in memory** (iptv-ci-media-ffmpeg-apt, leg 290's line):
- **Slow `playwright install` keeps capping CI jobs:** a shard's e2e needs about 13-15 minutes of its 25, so any install over about 7 minutes cuts it. It happened in legs 286, 287 and 290 (twice).
  - Read `gh api repos/Omarmarei/Lablo/actions/jobs/<job> --jq '.steps[]'`, count the `✓` lines in `.../actions/jobs/<job>/logs`, then `gh run rerun <run> --failed`.
  - A third cap in one PR is an environment red: needs-you, or propose caching the browser install as its own step.
- **Wait on a background command's notification, not a fixed timer.** The full `pnpm test` takes about 70 s locally; leg 290 lost 8 minutes to a 9-minute `tail` wait.

**Not in memory (this step only):**
- **A Bash `cd` moved the leg's cwd** into the worktree. That was harmless, but keep using absolute paths and `git -C`.

**Still true from earlier legs** (full lists: `git show 7fc9386:HANDOVER.md` and `git show 8e9970c:HANDOVER.md`, "Gotchas and lessons"; leg 286's: `git show 56a2855:HANDOVER.md`; leg 287's: `git show 3b6c9d1:HANDOVER.md`; leg 288's: `git show 3c00f29:HANDOVER.md`; leg 289's: `git show 36fab6c:HANDOVER.md`):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages still use `git commit -F - <<'EOF'`.
- **Every local `wrangler dev` needs `--var LABLO_RELAY_ADDRESS_KEY:lablo-local-relay-address-key-not-secret`** (leg 289). A new relay starter in a test must pass it, or every open answers 500.
- **The relay's cap in tests:** test:relay 6, load:relay 8. A test opening more live rooms than that from one address meets the 429.
- **vitest doesn't typecheck:** run the typecheck after a class change.
- **Never start an e2e or a full `pnpm test` while a mutation run edits sources.** Never edit TV sources while a local e2e runs (Vite reloads).
- **Playwright flags:** write `--project=chromium`, and filter by `file:line`.
- **CI:**
  - The jobs' caps: web 15, e2e throttled 15, e2e 1/2 and 2/2 25 minutes each.
  - Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the extras setBusy race, artifact-upload ECONNRESET, the browser and media installs, the phone-remote latency race, text-fit's prayer "Alert" key press, and the XX:59 guide trap.
  - text-fit runs about 16 minutes into e2e 2/2, so a rerun started at XX:40-45 lands on XX:59: check the clock first.
  - No check suite after `gh pr create`: read githubstatus, close and reopen once, then poll `commits/<sha>/check-suites --jq .total_count`.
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
  1. Run the secrets scan on the new commits (`8f96bd8..HEAD`).
  2. Flip public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  3. Wait about 25 s, push, then `gh pr create --body-file <a draft in artifacts/>`. About 20 s later, confirm all checks (10 when the TV, web and relay are touched; 6 for docs only).
  4. Poll in bounded foreground loops of up to 9 minutes. Merge on green with `gh pr merge N --merge`.
  5. Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** only the Samsung smoke every 5th leg (next at 295), when the TV answers by itself. Mute Lablo after launch. 79f is `[needs TV]`: not before the build-out is done (memory iptv-tv-autonomous-muted).

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). Nothing new this leg; §1's step-34 line now says 78y3 is merged. Still waiting:
- whether 50 live rooms per address is the right number (a question in §5);
- the 78y3, 78y1, 78x4, 78x3 and 78x2 calls (§2);
- 78x1's no-ID question;
- the parallel track (§1), counsel (§3), step 34's migrations (§6).

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5. Nothing new this leg.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including the relay's address key.
- **No secret to rotate** is pending from this run.
