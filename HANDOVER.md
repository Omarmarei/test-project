# Lablo IPTV: relay leg 296 opening prompt (written by leg 295, 2026-12-04)

You are leg 296 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-294** did every step up to 79a2 (PR #325 merged as `8d4502e`). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 295 (this one): 79a3 refined and built up to its e2e; a mid-step stop at the context check (302k).**
  - **Code and units** (`eb365e1`), all on the phone page:
    - `apps/web/src/remote/helper-store.ts`: IndexedDB `lablo-helper` v1, store `tvs`, one record per TV `{id, sk, pk, tvKey, tv, added}`.
    - `remote.ts` `trust(name)`: opens the store first (nothing is sent without it), keeps one key pair per page for retries, one ask at a time.
    - `state.ts`: the connected view's `helper` (`helped()`), plus `helperName` and `phoneKind`.
    - `RemotePage.tsx`: `HelperPanel` and the "Keep this phone as a helper" button under the tabs.
    - `phone-relay.ts`: `PHONE_TRUST_TIMEOUT_MS` = protocol's new `RELAY_TRUST_ASK_MS` (120 s) + 60 s.
    - en/ar words in `phone/catalog.ts` (`remote.helper*`) and phone.css.
    - **Tests, written first and red:** remote-state (8), remote-controller (7), phone-relay (1), and `test/phone-helper-store.test.ts` (5, in root `test/`; see Gotchas).
  - **e2e** (`fe8070f`), 4/4 locally:
    - `remote-page-api.spec.ts` "keep this phone as a helper" (en, and ar under "in Arabic"), against the scripted `Tv`, which now has `openDb`, `helperPair` and `trusts`.
    - `phone-remote-api.spec.ts` "the phone page keeps a helper (step 79a3)", en/ar, against the real TV.
    - Shared `e2e/phone-helpers.ts` `keptTvs`.
  - **RELAY:** 79a3's "Refined in leg 295" and "Partial in leg 295", committed in `ffb5947`.
- **Next: finish 79a3.** Mutation, docs and the PR are left (RELAY 79a3 "Partial in leg 295" → "Left, in order").

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **79a3 in RELAY.md:** `grep -n "79a3. The phone page" RELAY.md`, then read from there to the "Left, in order" list (about 45 lines).
2. **The files the mutation list names, by grep, not whole:**
   - `apps/web/src/remote/helper-store.ts` (115 lines: read it whole);
   - `remote.ts`: grep `helping\|helperNoteOf\|HELPER_ACKS`;
   - `state.ts`: grep `function helped`;
   - `phone-relay.ts`: grep `PHONE_TRUST_TIMEOUT_MS`;
   - `RemotePage.tsx`: grep `HelperPanel\|helperOn\|helping`.
3. **The model for the mutation script:** `artifacts/mutate79a2.py` (gitignored, present). Read memory mutation-script-windows first.
4. **For the docs:** ADR-017 `docs/adr/ADR-017-realtime-relay.md` (grep "Built in step 79a2" for the shape to copy) and architecture.md §3.5 (grep "79a2").

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -5` shows this handover's commit, `ffb5947`, `fe8070f`, `eb365e1`, `d312f02`.
   - origin/main is `8d4502e`; the branch is not pushed past `8e41876`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Check the real-TV e2e's 4.4 s runs** ("Left" item 1). Each locale ran in 4.4 s, which seems short for onboarding plus a QR, while 79a2's test took 34 s.
   - Run `e2e/phone-remote-api.spec.ts` by `-g "keeps a helper"` with `--trace on`, or look at a screenshot, and confirm the TV's question really showed.
   - If a step was skipped, fix the test.
   - `.next` is current: `build:web` ran after the last web change.
3. **Samsung smoke:** leg 295 was a 5th leg but didn't try it. Try it here only if the TV answers by itself. Mute Lablo after launch. Never ask Omar to act at a TV (memory iptv-samsung-tv, iptv-tv-autonomous-muted).
4. **Mutation** (`artifacts/mutate79a3.py`): write the list first, with a passing control per group, and read each kill at the test it was written for. The targets are in RELAY "Left" item 2. Give a test to any survivor that isn't equivalent.
5. **Docs:**
   - ADR-017 "Built in step 79a3": the store, the key pair per page, the wait, store-first.
   - architecture.md §3.5.
   - No TV bundle changed (companion.ts got a comment only), so `build:tv` isn't needed.
6. **Gates and the PR routine** (below), then tick 79a3 with a "Done in leg 296" note and a progress-log row.
   - If the context check comes first, make another mid-step stop.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, then `ffb5947` (RELAY partial), `fe8070f` (e2e), `eb365e1` (code and units), `d312f02` (leg 294's handover), `9d92da5`, `8d4502e` (PR #325's merge, origin/main);
  - not pushed past `8e41876`; no PR open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`;
  - `apps/web/.next`: current at `fe8070f`;
  - `dist/`: built at `a0e5aae`, still valid (no TV change since but a comment);
  - `artifacts/`: `test-295a.log` (the full run), `e2e-295a.log`, `e2e-295b.log`, `build-web-295.log`, screenshots `remote-helper-*-{en,ar}-{412,320}.png`, and leg 294's `mutate79a2.py`.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 295:**
  - full `pnpm test` (492 files) after `eb365e1`, `pnpm typecheck`, eslint on every touched file, rights-names 6/6;
  - e2e 4/4: the scripted TV (en/ar at 412/320 px: form, blank name, Cancel, asking with the digits, refused/busy/full with "Try again", Allow kept in IndexedDB with the TV's key, refused storage) and the real TV (Allow, then BACK refused).
- **Not verified:**
  - `pnpm lint` (whole repo) and the full `pnpm test` after `fe8070f` (it touched only e2e and CSS);
  - the real-TV test's short run (step 2 above);
  - CI;
  - the PIN path against the real parental pad;
  - anything on a real TV (79f is `[needs TV]`).
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (295):**
- **In memory** (iptv-zod-protocol-gotchas, leg 295):
  - **A value the TV and the phone share:** `@lablo/protocol/relay-frames` and `/relay` import zod, so a TV file may import only types from them. The constant lives in relay-frames, and the TV's own copy is pinned by a unit test.
  - **apps/web's tests may not import packages/data** (eslint boundaries). An IndexedDB test of a web module goes in root `test/`, with `freshFactory` from `packages/data/src/test-support.ts`. e2e specs may import it too.
- **Not in memory:**
  - **The controller test's frame reader:** a TV session opens each frame once (it refuses a replay), so cache what you read, as `paging()`'s `got` does.
  - **`page.goto` to a new `/r#…` hash** is a same-document navigation; the page's `hashchange` reloads it. So an `addInitScript` applies to the next room's page.
  - **Don't open `lablo-helper` from a test before the page made it.** An open without a version creates it with no store, and the page's later v1 open runs no upgrade. `keptTvs` checks `indexedDB.databases()` first.
  - **The e2e relay's rooms live 30 s.** The scripted-TV test uses three rooms per locale, from `2001:db8:79a3:<seed>::/64` (en) and `<0x80 + seed>` (ar); the real-TV test uses `<0x100·n + seed>`.

**Still true from earlier legs** (full lists: `git show 7fc9386:HANDOVER.md` and `git show 8e9970c:HANDOVER.md`, "Gotchas and lessons"; legs 286-294: `git show 56a2855:HANDOVER.md`, `3b6c9d1`, `3c00f29`, `36fab6c`, `a6c3f6e`, `0487e7c`, `377a4e9`, `4b3a992`, `d312f02`):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages still use `git commit -F - <<'EOF'`.
- **A Bash `cd` moves the leg's cwd.** Use absolute paths, `git -C` and `pnpm --dir`. Leg 295 slipped once with `cd "$WT" &&`.
- **e2e:web:**
  - Run `pnpm build:web` before any `e2e:web` after a web source change.
  - Local relay specs run with `--workers=2`, by `file:line` or `-g` in bash.
  - Every local `wrangler dev` needs `--var LABLO_RELAY_ADDRESS_KEY:lablo-local-relay-address-key-not-secret`.
- **Never start an e2e or a full `pnpm test` while a mutation run edits sources.** Never edit TV sources while e2e runs.
- **Run the full `pnpm test` before a step's first commit**, not only the step's files (memory iptv-ui-test-gotchas, leg 294).
- **CI:**
  - The jobs' caps: web 15, e2e throttled 15, e2e 1/2 and 2/2 25 minutes each.
  - A slow `playwright install` (over about 7 minutes) caps a shard: `gh run rerun <run> --failed`.
  - Known flakes: memory iptv-ci-media-ffmpeg-apt.
  - A failed job's log while the run still goes: `gh api repos/Omarmarei/Lablo/actions/jobs/<job>/logs`.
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
  1. Run the secrets scan on `8d4502e..HEAD`.
  2. Flip public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  3. Wait about 25 s, push, then `gh pr create --body-file <a draft in artifacts/>`. About 20 s later, confirm all 10 checks.
  4. Poll in bounded foreground loops of up to 9 minutes. Merge on green with `gh pr merge N --merge`.
  5. Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** the Samsung smoke every 5th leg, when the TV answers by itself; leg 295 skipped its turn, so try it in leg 296 if it's cheap. Mute Lablo after launch. 79f is `[needs TV]` (memory iptv-tv-autonomous-muted).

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
