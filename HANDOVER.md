# Lablo IPTV: relay leg 319 opening prompt (written by leg 318, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-317** did every step up to 79e3. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 318 (this one): step 80 refined, 80a done, PR #340 merged as `5f3ec7b`** (docs only, 6/6 on the first run).
  - **ADR-018** (`docs/adr/ADR-018-sync-across-tvs.md`) settles sync across TVs:
    - seven sections (`fav`, `lineup`, `watch`, `recent`, `settings`, `parental`, `sources`), each sealed under its own key from the household key, in opaque slots;
    - only a seated TV pulls and pushes (the seat list's proof: `tvId`, `secret`, `householdId`, `auth`);
    - a revision check per slot on the server;
    - **household ids** for sources (`sid`, an HMAC of the server and user name, or the link), lists (`lid`, random) and guides, because each TV's `s1` and list ids are its own;
    - **no profile v10:** a base and its changes beside the profile in `kv`, merged by household time (the TV's clock moved by the server's `now`) with tombstones. Step 81's viewer profiles become version 10.
  - **RELAY step 80** has a "Refined in leg 318" block. **80b is split** into 80b1 (keys and wire) and 80b2 (server). **80d** is now "the sync state" (no profile bump).
  - Also updated: the ADR index, architecture.md §3.3 E, and omar-checklist §2 "80" (the user-visible defaults: what stays per TV, parental shared, sources' rules, joining, leaving, "Keep this TV in sync").
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C: no TV checks until the build-out is done). Leave it unticked.
- **Next: step 80b1, keys, envelopes and the wire.**

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3770-3826:** step 80, its "Refined in leg 318" block, and 80b1's text (line 3792).
2. **ADR-018 §B (line 36) and §E (line 72)** only: the key block and the document shape.
3. **The pattern to copy:**
   - `packages/crypto/src/household.ts`: keys from `hk` with `hmacSha256` and `hkdfSha256`; seal and open with an optional nonce for vectors; `checkLabelKey`-style guards; `textOf`;
   - `packages/crypto/src/backup.ts:66-100`: the `{v, nonce, ct}` envelope (`sealBackup`, `openBackup`).
4. **The vectors:**
   - `packages/crypto/test/make-vectors.ts` and `vectors.json` (grep `household`);
   - `packages/crypto/test/vectors.test.ts` and `packages/crypto/src/check-vectors.ts`;
   - the TV's page: `apps/tv/src/vectors/vectors-checks.ts`.
5. **The protocol:**
   - `packages/protocol/src/licence.ts:86-90` (`tvFields`, `householdFields`: reuse them for the pull and push bodies);
   - `packages/protocol/src/backup-limits.ts` (the schema-free subpath pattern);
   - `packages/protocol/package.json:12` (exports) and `eslint.config.js:350-379` (the allow-list).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -3` shows this handover's commit, `91ad361` (the tick), `f4fadcb` (the work), all pushed.
   - `origin/main` is `5f3ec7b`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **80b1** (ADR-018 §B and §E):
   - `packages/crypto/src/sync.ts`: `syncKeys(hk)` (the seven slots, the section keys, `idKey`), `sourceSid`, `guideSid`, `newListId`, `sealSection` and `openSection` (gzip is the caller's, as the backup's).
   - Shared vectors through `make-vectors.ts`, checked by `vectors.test.ts` and by the TV's vectors page (Chromium 68, `verify:engines`).
   - `packages/protocol/src/sync.ts`: the pull and push bodies and answers. **Keep it out of the protocol index** (memory `iptv-zod-protocol-gotchas`).
   - `packages/protocol/src/sync-limits.ts`: schema-free, with the caps (512 KB an envelope, 1 MB a push, 2 MB a household, 16 slots), the section names and the timings. Add it to the package's exports and eslint's allow-list.
   - Write the mutation list first. Run the full gates, then the PR routine. Tick and log as usual.
   - **Done when:** standard done, and the TV's vectors page checks sync's vectors on Chromium 68.
3. **If 80b1 is small and the leg still light,** go on to 80b2 (the server). Otherwise hand over.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit on `91ad361` (the tick), `f4fadcb` (the work), all pushed.
  - The branch lacks main's merge commits; that is harmless. **Don't rebase.**
- **origin/main** is `5f3ec7b` (PR #340). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker Desktop was running with `lablo-web-postgres-1` up at leg 317 (not checked this leg). **Nothing is in production.**
- **Gitignored but present:**
  - `apps/web/.next`: a clean build at `177c50e`;
  - `dist/`: built at `9bcd7a3`'s sources;
  - `artifacts/`: leg 317's mutation script and logs.
- **Nothing is running.**

## Verified vs not
- **Verified at `f4fadcb`:** rights-names locally; CI 6/6 on PR #340 (docs only: `changes` passed, five jobs skipped).
- **Last full gates:** leg 317 at `de31973` (the full suite, typecheck, lint, `e2e:web`). This leg changed docs only.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (318):**
- **Source ids are each TV's own** (`s1`, `s2`…, `engine-loader.ts`'s `nextSourceId`), and every content key carries one (ADR-009, frozen). List ids are each TV's pick too. **Anything that crosses TVs must map ids** (ADR-018 §F): a `sid` must be a valid source id (22 base64url characters) so `x:<sid>:live:123` still parses.
- **`kv` keeps the household key** (`licence.household`: `{code, key?}`, `household-record.ts`). After a restore only the code is there, until the licence worker derives the key again. Sync never derives it itself.
- **The server's seat:** `Seat.tvIdHash` is unique (one household per TV). The seat list's proof is already in `licence.ts` (`knownTv`, `tvFields`, `householdFields`).
- **Never rewrite PLAN-2:** where a refinement changes the plan (v10 vs v11), say so in RELAY (step 81's refine list now says it).

**Still true from earlier legs** (full lists: `git show 4bbac5c:HANDOVER.md`, `git show 4889bbb:HANDOVER.md`):
- **Never import `playwright.web.config.ts` in a unit test:** its `web-db` import throws in CI's unit job.
- **Never edit `apps/relay/wrangler.e2e.json`, TV sources or web sources while an e2e runs.**
- **Relay joins:**
  - a new helper e2e needs "(step 79" in its title;
  - a new spec file must join `tv-helpers`' `testMatch` (when it uses the relay) and `changes.mjs`'s web list and `NOT_TV`.
- **`toMatchObject({ problems: {} })` matches any object;** use `toEqual`.
- **Test credentials live in the mock fixture only** (CLAUDE.md).
- **Front addresses:** the next spec with a front takes `10.239.x`.
- **Mutation:**
  - write the list first;
  - check each kill's assertion;
  - a quoted `-g` under `cmd /c` finds no tests (a fake kill);
  - a reaped run leaves its mutant in place: `git restore` it.
- **Editing:**
  - use Edit and Write only (no heredoc or inline-script edits, memory files included);
  - commit messages go through `git commit -F - <<'EOF'`;
  - use absolute paths;
  - Python needs `-I -X utf8`;
  - foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
- **Crypto on TVs:** new crypto files are probed for core-js injection (memory `iptv-tv-bundle-polyfills`); noble needs core-js `globalThis` (memory `iptv-crypto-gotchas`); the workers' budget is 150 KB.
- **CI:**
  - caps: web 15 min, e2e throttled 15, e2e 1/2 and 2/2 25 each;
  - poll with `--json bucket --jq` in bounded loops: leg 318's `poll.sh <pr> <tries>` (20 s steps) lives in the job tmp, so write it again;
  - `rerun --failed` works only after the whole run ends.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`.
- **PR routine:**
  1. run the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`);
  2. flip public with the exact command alone in its Bash call, then wait 25 s;
  3. push, then `gh pr create`;
  4. wait 30 s, then confirm 10 checks (6 for docs only; `skipping` counts);
  5. merge on green (merge commit, branch kept);
  6. flip private, alone in its Bash call.
- **Publish-safe repo:** no secrets; no addresses except TEST-NET and 2001:db8::; no personal data; no rights-holder names; no vendor SDKs or their test keys. Never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.
- **TVs:** 79f and 80i wait (option C). **The next Samsung smoke is due in leg 320,** only if the TV answers by itself (memory `iptv-samsung-tv`).

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added §2's "80 (sync across TVs)" defaults; none blocks a step. Still waiting: §2's calls (including the two 79d3 defaults), §3's privacy line and counsel, §5's 50 live rooms per address, §1's no-ID question, and §6's step-34 migrations.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
