# Lablo IPTV: relay leg 379 opening prompt (written by leg 378, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America. **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-377:** every step up to 83c1 merged (PR #384 = `d2309a2`).
- **Leg 378 (this one): 83c2 built and merged, so 83c is ticked.**
  - PR #385 merged as `193b8d3` (code commit `188ac1f`). All 10 checks passed on the first run (web 15 m 25 s; the TV jobs skipped by the path filter).
  - Tick commit `2fd4cb9`, pushed.
- **Your step: 84, French (Canada) and Spanish (US)** (RELAY.md 4549-4585, 8 legs). It starts with "Refine first against" (the file list at 4550-4562), then 84a.
- **81h stays unticked** (`[needs TV]`, option C: the TV checks wait until the build-out is done).

## What 83c2 built (so you don't re-derive it)
- **The form on `/`:** `apps/web/src/home/SubscribeForm.tsx`, between the stores and the privacy note.
  - It is the landing page's only script. Its button waits for hydration, and it posts `/v1/subscribe`.
  - Lines: "check your inbox" on 202; one line for 400/413; one for 429; one for 503 or no answer. An empty field gets the 400 line with no request.
- **The link pages:** `/subscribe/confirm` and `/subscribe/stop`.
  - Files: `src/app/subscribe/{confirm,stop}/page.tsx`, which call `src/subscribe/link-route.tsx`, which renders `SubscribePage.tsx`.
  - One button POSTs the route; nothing happens on load.
  - A token of the wrong shape is "dead" at once, with no request.
  - Metadata: `noindex, nofollow` and `referrer: no-referrer`. Both pages are in `pageHeaders` and in the two header-test lists.
- **`src/subscribe/flow.ts`:** `CONFIRM_TOKEN` and `STOP_TOKEN`, which the server now imports from here, plus `tokenFits` and the views.
- **`phone/api.ts`:** `createSubscribeApi` (`signup`, `press`).
- **Words:** `sub.*` in `phone/catalog.ts`, en and ar.
- **Tests:**
  - `apps/web/test/markup.ts` is the shared tree reader;
  - `subscribe-pages.test.ts` (41);
  - e2e `apps/web/e2e/subscribe.spec.ts` (8).
- **Docs:** architecture.md §3.2 "Built in step 83c2".

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md lines **4549-4585** (step 84). Don't read the whole file.
2. Then the files 84's "Refine first against" lists, narrowly: grep each for the language lists first.
3. Memory:
   - **iptv-i18n-on-demand** (ar.js and the lazy English files);
   - **iptv-tv-bundle-polyfills** (budgets);
   - **iptv-store-build-test-copy** (APP_LAZY);
   - **iptv-text-fit-check**;
   - **iptv-legal-and-web-test-gotchas** (its leg-378 entry).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `log --oneline -3` shows the leg-378 handover commit, `2fd4cb9` and `193b8d3`;
   - `origin/main` is `193b8d3`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Refine 84** against its file list, and write the refinement into RELAY under 84 with sub-steps sized for a leg each. Points to settle:
   - **settings.js is 194.9 of 200 KB, because the legal text lives there.** fr and es legal text can't join it. Plan the legal text per language as its own lazy file, the way ar.js and en-settings.ts were done.
   - **apps/web's `Lang` is `['en', 'ar']`** (`apps/web/src/phone/lang.ts:5`). The subscribe route's `lang`, `CONFIRM_MAIL_WORDS`, the `sub.*` words and every web page key off it. 84e's web pages mean widening it, and the server's mail words follow.
   - **The TV's lazy catalogs:** `apps/tv/src/i18n/index.ts` (`files`, `createLanguages`).
3. **Build 84a** if the leg still has room after the refinement; else hand over after committing the refinement.
4. **The PR routine** per sub-step (Working rules), with its tick and log row.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed. It is `origin/main` (`193b8d3`), plus `2fd4cb9` (the tick) and the leg-378 handover commit.
- Nothing uncommitted. No PR open. Repo PRIVATE. Nothing running. Nothing in production.
- Gitignored but present:
  - `artifacts/mutate83c2.py` (the newest runner; the runner body starts at `def counts(mut):`), plus `mutate83b.py` and `mutate83c1.py`, with their `-out/` folders;
  - `apps/web/.next` (a clean build of 83c2's final code);
  - `dist/tv` (built from 83c1's tree; 83c2 changed no TV file);
  - the generated Prisma client.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched (its `.wrangler/` is untracked and not ours).

## Verified vs not
- **Verified for 83c2:**
  - full unit suite 15,756; `test:web` 470; e2e:web phone project 61 (subscribe.spec.ts 8);
  - typecheck; lint; rights-names; the secrets scan;
  - mutation 64/64 (33 unit, 31 e2e; each kill checked at its own assertion, no `error TS`);
  - screenshots checked by eye (en/ar, 412/320);
  - CI 10/10; merged.
- **Not yet:** any real mail (step 34's provider); real TVs (option C).
- **Migrations and deploys:** none in production.
  - `PairSession.platform` (83b) and `Subscriber` (83c1) join step 34's production migrations, which need Omar's word.
  - DoD stages 3-4 are N/A until step 34.

## Gotchas (this leg's are in memory too)
- **`next start` builds links on `localhost`:** without `LABLO_SITE_ORIGIN`, the mail's links are `http://localhost:3101/...`, while e2e browses `127.0.0.1:3101`. Use path and query only, or the `requests` fixture fails on "another origin".
- **An `type="email"` field's value never has outer spaces** (HTML strips them), so a `.trim()` on it is dead code. Mutant e-s04 found it, and the `.trim()` was removed.
- **React's static markup keeps camelCase attribute names** (`autoComplete`, `maxLength`).
- **Plain `apps/web/test/*.test.ts` run under the ROOT vitest config.** `vitest.web.config.ts` takes only `*.web.test.ts`.
- **To hold a request in e2e:** `page.route(url, async (r) => { await held; await r.continue() })`. Use it to assert the disabled button and the waiting words.
- **A client component must not import legal.ts or LegalPage:** pass the values as props from the server page.
- **No `sleep N; cmd` in Bash** (blocked). For the ~20 s after a flip, do other work first (write the PR body), or use a bounded check loop.
- **poll.sh** from `C:/Users/Omarm/.claude/jobs/1a3a8215/tmp/` waits for 6 checks. This leg's copy (`C:/Users/Omarm/.claude/jobs/17847529/tmp/poll.sh`) waits for 10: copy that one for code PRs.
- **Known CI flakes:** web's phone-remote-api.spec.ts:260; XX:59 text-fit and reminders; player-media.spec.ts:937. Wait for the run to end, then `gh run rerun <run> --failed`.
- **Still true:**
  - fake kills: grep each mutant's output for `error TS`; a kill under ~10 s on a build group is suspect;
  - the runner matches names by prefix; name the controls yourself; `.next` and `dist` keep the last mutant, so rebuild after the runs;
  - worker code has no `.split(`, `Map`, `Set`, `new RegExp` or array spread;
  - never run prettier;
  - commit messages via `git commit -F` with a job-tmp file;
  - Python patch scripts go in job tmp via Write, never a heredoc;
  - the merge and each visibility flip run alone in their Bash call.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, then check `git diff --cached --name-only`. Run rights-names (`pnpm --dir <wt> exec vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR. Building the next step uncommitted is fine (memory iptv-relay-overlap-ci).
- **PR routine:**
  1. Secrets scan on `origin/main..HEAD` (`scan.sh`). Example-domain addresses, test secrets and test hashes are expected.
  2. Push while the repo is private.
  3. `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`, alone in its Bash call.
  4. Check it says PUBLIC, wait ~20-30 s, then `gh pr create`.
  5. Run `poll.sh <n>` in the background (10 checks; 6 when docs only).
  6. On green, `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
  7. Confirm no run is in progress or queued.
  8. Flip private, alone in its call.
  9. Wait ~20 s, then fetch and fast-forward to the merge commit, then make the tick commit.
- **Publish-safe repo:**
  - no secrets or personal data;
  - test addresses on `example.com` / `.example` only;
  - IP addresses only TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (next free 10.237);
  - no rights-holder names;
  - never call Paymentwall's, Cloudflare's or a real mail provider's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action (a deploy, or a migration such as `PairSession.platform` or `Subscriber`) needs Omar's one-word OK.
- **The Samsung smoke is due at leg 380** (memory iptv-tv-autonomous-muted).

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md).

Choices inside the plan that Omar can change, as built:
- **83c2:**
  - the form's line says what is sent: "News about Lablo by email, such as a new TV or a new language". No frequency is promised.
  - the form sits between "Get Lablo" and "Your privacy";
  - a stop link with a bad signature names support's address.
- **83c1:**
  - mail links use `LABLO_SITE_ORIGIN`;
  - the stop token is HMAC-signed by `LABLO_MAIL_SECRET`, so changing that secret kills every old unsubscribe link;
  - 10 sign-ups an hour per caller address, 3 confirmation mails a day per email address.
- **83b:** the platform rides the TV's status POST; share sends the landing page's address; with no store page there is no Rate button.

Still waiting on Omar:
- §1's no-ID question;
- §2's calls;
- §3's privacy line and counsel;
- §5's 50 live rooms per address;
- §6's step-34 migrations and the mail provider;
- 84h's native reviewers (later).

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including a mail provider.
- **Remaining build:**
  - 84, French and Spanish (8 legs);
  - 85, paid-app texts (3);
  - 86, regression and the release build.

  That is about 41 legs, plus 10-15 for the held TV checks. The cap is 500 (leg 378 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
