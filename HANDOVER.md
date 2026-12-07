# Lablo IPTV: relay leg 378 opening prompt (written by leg 377, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America. **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-376:** every step up to 83a merged (PR #382 = `0ac72d9`); 83b built (partial).
- **Leg 377 (this one): two PRs merged.**
  - **83b finished and ticked.** Its last mutants were run (44/44 in all), then PR #383 was merged as `d71a4b0`. All 10 checks passed on the first run.
  - **83c was split into 83c1 (the server) and 83c2 (the pages).**
  - **83c1 built and merged:** PR #384 as `d2309a2`, all 10 checks on the first run. Code commit `3b5174a`, plus `6b62f88` (a reserved domain in a test).
- **83c stays unticked until 83c2 merges.** 83c2 is your step.
- **81h stays unticked** (`[needs TV]`, option C: the TV checks wait until the build-out is done).

## What 83c1 built (so you don't re-derive it)
- **`Subscriber` table** (migration `20261207120000_subscriber`, local only; CHECK `Subscriber_email_lower`):
  - columns `id` (`s` + 32 hex), `email`, `lang`, `confirmTokenHash`, `createdAt`, `confirmedAt`;
  - `database.web.test.ts` allows `Subscriber.email` alone.
- **`apps/web/src/server/subscribe.ts`:**
  - `POST /v1/subscribe` `{ email, lang }` answers 202 `{}` to any well-formed body;
  - 400 for a bad address or language, 413 past 1 KB, 429 past 10 sign-ups an hour per caller address, 503 when the mail setup or the database fails;
  - a confirmed address gets nothing new; past 3 confirmation mails a day per address, it answers 202 and sends nothing.
  - `POST /v1/subscribe/confirm?t=` answers `{ status: 'confirmed', lang }`, again on a second press, and 404 for a dead or expired token. `POST /v1/subscribe/stop?t=` answers `{ status: 'stopped' }`, again once the row is gone, and 404 for a bad signature. Both answer 429 past 30 presses an hour per caller address.
  - `normalEmail`, `CONFIRM_MAIL_WORDS` (en/ar), `subscriberLinks()`.
- **The mail's links:**
  - `/subscribe/confirm?t=<43 chars>&lang=<l>` and `/subscribe/stop?t=<id>.<sig>&lang=<l>`: **these are the two pages 83c2 builds**;
  - the one-click `List-Unsubscribe: </v1/subscribe/stop?t=...>`.
- **`apps/web/src/server/mail.ts`:**
  - `MemoryMailSender`;
  - `mailSetup()` throws on Vercel, so the three routes answer 503 there until step 34;
  - `GET /dev/mail?to=<address>` answers `{ mails: [{ subject, text, headers }] }`, the newest first: e2e reads the links there. In development the links use the request's origin.
- **legal.ts:** the privacy section "Email updates" and `EMAIL_CONFIRM_HOURS` (48). Privacy now has 8 sections.
- **Docs:** architecture.md §3.2 "Built in step 83c1"; omar-checklist §3 (privacy) and §6 (step 34: both local migrations, 83b's `pair_platform` included; the provider, `LABLO_MAIL_SECRET`, `LABLO_SITE_ORIGIN`).

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md lines **4520-4545** (83c, with its split block: 83c1 done, 83c2 left, at 4541-4545). Don't read the whole file.
2. `apps/web/src/server/subscribe.ts`: the header comment and the `export` lines only (grep `^export`).
3. The page you extend: `apps/web/src/home/HomePage.tsx` and `home.css` (83a's `/`); `apps/web/src/app/page.tsx`.
4. `apps/web/next.config.ts`'s `pageHeaders`, plus the two header-test lists (`apps/web/test/phone-catalog.test.ts`, `apps/web/test/remote-origin.test.ts`). Every new page goes in all three.
5. Memory:
   - **iptv-web-backend-gotchas** (its leg-377 entry);
   - **iptv-legal-and-web-test-gotchas** (legs 375-376: web unit tests have no DOM, the header-test lists);
   - **mutation-script-windows** (the leg-377 line on fake kills);
   - **iptv-repo-public-lablo**;
   - **gh-pr-checks-watch-race**.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `log --oneline -3` shows the leg-377 handover commit, `9c8f2c3` and `d2309a2`;
   - `origin/main` is `d2309a2`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Build 83c2** (RELAY 4541-4545):
   - **The form on `/`:**
     - fields: email and the page's language, one plain line on what is sent and how to stop, and the privacy link;
     - it posts `/v1/subscribe` and answers 202 with "check your inbox", with a plain line each for 400, 429 and 503.
   - **Two pages, `/subscribe/confirm` and `/subscribe/stop` (`?t=&lang=`):**
     - each has one button that POSTs the API with the same `t`, then shows the result: done, the link isn't valid any more, or try later;
     - never act on page load (mail scanners);
     - `Referrer-Policy: no-referrer` and `noindex` (the token is in the URL); nothing loaded from another origin.
   - **Words in en and ar**, in the home catalog.
   - **e2e:web:**
     - the flow: sign up, read `/dev/mail?to=`, confirm, stop, the one-click POST, a bad link;
     - en and ar at 412 and 320.
     - **First check e2e:web's rate keys** (memory iptv-web-backend-gotchas: "e2e:web's four servers and rate keys"). Every e2e sign-up comes from one caller address, against 10 an hour, and e2e reruns count too. Use a fresh address per test: the mail limit is per address.
   - **Mutation:** write the list first. Web mutants need `build:web`. Before the first run, grep the list for `false ?`, `&& false` and `|| true`, which are fake kills on a type error.
   - Then the full suites, and screenshots checked by eye.
3. **The PR routine** (Working rules). Tick 83c with its log row.
4. **Then 84, French (Canada) and Spanish (US).** 8 legs; RELAY's 84 says "Refine first against". Start it only if this leg is still light.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed. It is `origin/main` (`d2309a2`), plus `9c8f2c3` (the 83c1 merge recorded in RELAY) and the leg-377 handover commit.
- Nothing uncommitted. No PR open. Repo PRIVATE. Nothing running. Nothing in production.
- Gitignored but present:
  - `artifacts/mutate83b.py` and `artifacts/mutate83c1.py` (runners to copy; the runner body starts at `def counts(mut):`), with their `-out/` folders;
  - `dist/tv` (built from 83c1's tree, clean);
  - `apps/web/.next` (a clean build of 83b's code, **older than 83c1**: run `pnpm build:web` before any e2e:web);
  - the generated Prisma client (includes `Subscriber`).
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched (its `.wrangler/` is untracked and not ours).

## Verified vs not
- **Verified:**
  - 83b: mutation 44/44; CI green; merged.
  - 83c1:
    - full unit 15,689; `test:web` 470; typecheck; lint; rights-names; e2e about.spec 3/3;
    - mutation 49/49;
    - TV budgets: main.js 478.0 of 500 (Tizen), settings.js 194.9 of 200 (the legal text lives there: tight for 84's languages);
    - CI green; merged.
- **Not yet:** 83c2's pages; any real mail; real TVs (option C).
- **Migrations and deploys:** none in production.
  - `PairSession.platform` (83b) and `Subscriber` (83c1) join step 34's production migrations, which need Omar's word.
  - DoD stages 3-4 are N/A until step 34.

## Gotchas (this leg's are in memory too)
- **A flip's 403:** `git fetch` seconds after `--visibility private` answered "Your repository is disabled" (403), while `gh api repos/Omarmarei/Lablo --jq .disabled` said false. The fetch worked about 20 s later (memory: leg 179). Wait about 20 s after any flip.
- **Fake kills:** e05 and e13 of 83b "died" in 6 s on `error TS` (lost narrowing). Grep each output for `error TS`; a kill under ~10 s on a build group is suspect.
- **Equivalent pairs:** in 83c1 the early return and Prisma's `update({ where: { id, confirmedAt: null } })` (which throws P2025) each stopped the mail alone. Mutate both together.
- **The mutation runner matches names by prefix:**
  - name a control yourself;
  - never pass `-g` under the runner's `cmd` shell;
  - `.next` and `dist` keep the last mutant: rebuild after the runs.
- **e2e for share:** stub `navigator.share` and the clipboard on `Navigator.prototype`; `locator.boundingBox()` waits for a missing element (use `count()` first).
- **Known CI flakes:** web's phone-remote-api.spec.ts:260; XX:59 text-fit and reminders; player-media.spec.ts:937. Wait for the run to end, then `gh run rerun <run> --failed`.
- **Still true:**
  - apps/web unit tests have no DOM (home.test.ts' tree reader);
  - worker code has no `.split(`, `Map`, `Set`, `new RegExp` or array spread;
  - never run prettier;
  - commit messages via `git commit -F` with a job-tmp file;
  - Python patch scripts go in job tmp via Write, never a heredoc;
  - the merge and each visibility flip run alone in their Bash call.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, then check `git diff --cached --name-only`. Run rights-names (`pnpm --dir <wt> exec vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR. Building the next step uncommitted is fine (memory iptv-relay-overlap-ci).
- **PR routine:**
  1. Secrets scan on `origin/main..HEAD`: copy `scan.sh` and `poll.sh` from `C:/Users/Omarm/.claude/jobs/1a3a8215/tmp/` into your job's tmp. Example-domain addresses, test secrets and test hashes are expected.
  2. Push while the repo is private.
  3. `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`, alone in its Bash call.
  4. Check it says PUBLIC (wait ~20-30 s), then `gh pr create`.
  5. Run `poll.sh <n>` in the background; it waits for 10 checks (6 when docs only).
  6. On green, `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
  7. Confirm no run is in progress or queued.
  8. Flip private, alone in its call.
  9. Wait ~20 s, then fetch and fast-forward the relay branch to the merge commit, then make the tick commit.
- **Publish-safe repo:**
  - no secrets or personal data;
  - test addresses on `example.com` / `.example` only;
  - IP addresses only TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (next free 10.237);
  - no rights-holder names;
  - never call Paymentwall's, Cloudflare's or a real mail provider's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action (a deploy, or a migration such as `PairSession.platform` or `Subscriber`) needs Omar's one-word OK.
- **The Samsung smoke** is next due at leg 380 (memory iptv-tv-autonomous-muted).

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added the email updates to §3 (privacy) and §6 (step 34).

Choices inside the plan that Omar can change, as built:
- **83c1:**
  - mail links use `LABLO_SITE_ORIGIN`;
  - the stop token is HMAC-signed by `LABLO_MAIL_SECRET`, so changing that secret kills every old unsubscribe link;
  - 10 sign-ups an hour per caller address, 3 confirmation mails a day per email address.
- **83b:**
  - the platform rides the TV's status POST;
  - share sends the landing page's address;
  - with no store page, there is no Rate button.

Still waiting on Omar:
- §2's calls;
- §3's privacy line and counsel;
- §5's 50 live rooms per address;
- §1's no-ID question;
- §6's step-34 migrations and the mail provider.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), now including a mail provider.
- **Remaining build:**
  - 83c2 (1 leg);
  - 84, French and Spanish (8);
  - 85, paid-app texts;
  - 86, regression and the release build.

  That is about 42 legs, plus 10-15 for the held TV checks. The cap is 500 (leg 377 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
