# Lablo IPTV: relay leg 452 opening prompt (written 2026-12-11 ~01:15 Cairo by leg 451)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1` since the 2026-12-10 rewrite): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it. Pull before editing, commit with the no-reply address, push its `main` directly.
- **Commit IDs and PR numbers written before 2026-12-10 are the archive's:** map one with `grep ^<old id> "D:/Claude Code PlayGround/Lablo-docs/rewrite/commit-map.txt"`. PR numbers here restart at #1 (**#5 is the latest, merged**).

## What leg 451 finished (don't redo)
- **Step 90b1 done and live:** One and Home replace the pass and lifetime (server, protocol, the TV's minimum, the admin CLI). PR #5 merged as **`5ee686af`**; Vercel deployed it; live `POST https://lablo.net/v1/licence/payment` with a bad body answers 400, `/v1/health` 200.
- **Step 90b2 done:** the migration `20261210120000_one_and_home` applied on production (Omar's "1" in leg 451's tab) and queried: `Licence_until_by_kind` = only a pass has an end, `WebOrder_kind` = pass/one/home, `Licence.coveredTvIdHash`, table `PaymentStart`; 0 rows in Licence, Voucher, WebOrder.
- **Step 91 done:** PR #5's CI was its second clean run.

## Your step: RELAY step 90b3, "The TV's screens and words" (2-3 legs)
Read **RELAY.md lines 5872–5875** (90b3 and its Done-when). For the why, only Omar's **Q4 and Q5** inside 5789–5825 (grep `Q4`, `Q5`). Also leg 450's agents' notes at **5853** (what still reads "Lifetime" or the old products). Nothing else of the plan.
- **Q4 (Omar, option 1):** Home first on the trial-ended screen; the focus on Home when the code has 2+ TVs. **Q5:** One, Home and the upgrade are Samsung Non-consumables (a second TV on the same Samsung account restores them).
- **The code to read first** (narrowly):
  - `apps/tv/src/licence/screens/BuyScreens.tsx` + `buy.ts` (the two offers, their order and focus; `buy.test.ts`);
  - `LicencePage.tsx:55-60` + `licence-page.ts` (the heading: `licence.lifetime` for a One or a Home today, `licence.pass` for a pass; `licence-page.test.ts:179` pins that until 90b3);
  - `LockCard.tsx` + `lock-card.ts`, `apps/tv/src/licence/licence-chip.ts`, `licence-lock.ts` (the chip and the lock's words, "Your trial or pass has ended");
  - `samsung-store.ts` (Q5's restore);
  - words: `apps/tv/src/i18n/en-licence.ts` (`licence.pass`/`licence.lifetime` :15-16, the draft `licence.one`/`licence.home`/`licence.buyOneLine`/`licence.buyHomeLine` :127-130), the same keys in `ar.ts`, `fr.ts`, `es.ts`;
  - the token's `codeLicence` (`packages/protocol/src/licence.ts`) and `packages/data/src/licence-state.ts` (`view.ends`), for "an uncovered TV on a code with a One".
- **Suggested order:** (1) plan the states and the words first, as sub-items under 90b3 in RELAY.md (each screen × each state: trial, trial ended, One here, One elsewhere and this TV uncovered, Home, pass voucher), with the strings measured against their boxes in en/ar/fr/es at Larger text (memory `iptv-text-fit-check.md`: measure before wording); (2) build; (3) tests, text-fit, screenshots, mutation; (4) PR. UI steps end with a "press these keys" checklist for Omar (`pnpm dev`).
- At the context check, make a mid-step stop: commit only green work, a progress block under 90b3, hand over.

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of `413280b7` (ticks) → `13367f58` → **`5ee686af`** (main's merge of #5). Pushed. `origin/main` = `5ee686af`. Clean tree.
- Gitignored tools: `artifacts/451-tools/mutate-cli.mjs` (the CLI's 12 mutants), `artifacts/451-tools/prod-90b2.cjs` (a production migration's rolled-back dry run and `after` check), and the older `446-`/`447-`/`448-`/`450-tools`.
- The repo **PRIVATE**; no PR open; `core.hooksPath` = `.githooks`. Docker's `lablo-web-*` containers up.
- Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`. For e2e, `export LABLO_E2E_PORT=5395`. A single web test file: `pnpm exec vitest run -c vitest.web.config.ts <file>` from `<wt>`.

## CI and the merge (every PR)
1. **Scan:** `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (exit 0 = clean), after the push too.
2. Push while private; flip public **alone in its Bash call** (`gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`); `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --body-file …`; wait with a bounded background loop (leg 451's `C:/Users/Omarm/.claude/jobs/5505a78e/tmp/wait-ci.sh <N>` may be gone: rewrite it, 60 tries × 60 s, break when ≥ 11 checks and none pending). 15 checks, about 22 minutes.
3. **A failure:** read the failed job's log (`gh run view <run> --log-failed`) first. A text-fit or reminders failure at XX:59 UTC is the known trap: `gh run rerun <run> --failed`.
4. **Green:** flip private; flip public, `gh pr merge <N> -R Omarmarei/test-project --merge` **alone in its call**, confirm `gh api repos/Omarmarei/test-project/pulls/<N> --jq .merged`, flip private alone in its call. Merges need no word from Omar ("always merge without my confirmation").
5. `gh api repos/Omarmarei/test-project/commits/<sha>/status` until Vercel is success (~1 minute); a live check on lablo.net.
6. Fetch, `merge --ff-only origin/main`, tick, commit, push while private.

## Decisions taken (don't re-argue)
- **2026-12-10, Omar, step 90's questions (all option 1):** Q1 a One covers the TV that paid or typed its code; Q2 the pass is a voucher kind only; Q3 beta vouchers are Home; Q4 Home first on the trial-ended screen, focus on Home with 2+ TVs; Q5 One, Home and the upgrade as Samsung Non-consumables; Q6 the pass reminder mails, the TV's "Get reminders by email" and `/remind` go (code mail and "Lost your code?" stay); Q7 "Buy on your phone" from Egypt at Egypt's price from launch (QR route only until 90e).
- **Omar:** "always merge without my confirmation"; no more secrets reminders; cap 700. Production migrations stay his word each time.
- **Engineering choices (Omar can overrule):** coverage computed at every token, never stored; the TV records its own payment start; `WEB_PRODUCTS` one/home, the TV's `STORE_PRODUCTS` one/home (the upgrade joins in 90c2), floors 3/5/2 US$; `WebOrder_kind` keeps `pass` and the mail queries skip it; a TV's own running pass counts as covered, so the code's One goes to another TV; **leg 451:** the CLI says "One"/"Home" for voucher kinds, names a One's TV by its seat in a household lookup, and a refund names each upgrade it leaves with no One (support refunds it by hand; a Paymentwall refund pingback names none).

## Gotchas
- **New (leg 451): the auto-mode classifier refuses `prisma migrate deploy` on production in a background leg, even with Omar's word given ahead.** Never work around it: get everything else ready, stop as needs-you with a one-character question, run it in his tab after his word (memory `iptv-web-backend-gotchas.md`, with the dry-run script and the pre-flight probes).
- **New (leg 451):** a script that `require`s `pg` from `<apps/web>/node_modules` needs the absolute path (a relative one resolves from the script's folder).
- **New (leg 451):** pre-flight from outside: `https://lablo.net/buy` 404 = no `LABLO_WEB_PRICES`; the home page's `data-testid="home-store"` items `data-soon="true"` = no `LABLO_STORE_*`.
- **New (leg 451):** keep a docs-only commit unpushed while its PR waits for a merge, so the PR's head stays the green commit; after the merge, `git rebase origin/main` moves it on top.
- `pnpm typecheck` stops at the root tsc's first failure; `pnpm -r --no-bail --workspace-concurrency=4 run typecheck` lists every package's errors. `| tail` hides eslint's exit code: read its output.
- `pnpm test:web` takes `LABLO_TEST_DATABASE=lablo_test_<x>` for a second run at once. Any new raw SQL read of `WebOrder.kind` must filter `kind IN ('one','home')`.
- The e2e config server's licence stand-in answers only its listed paths (`/v1/licence/payment` falls through and the buy goes on), gives every TV the household's licence (it doesn't model which TV a One covers) and keeps a Home over a later One. For "an uncovered TV on a code with a One", the real-API `e2e/licence-*-api.spec.ts` (playwright.web.config.ts, needs `pnpm build:web` and `pnpm web:db`) is where coverage is real.
- The licence worker's `exchange` counts only 200 and 409 as answers: a 204 comes back as `{ failure: 'status', status: 204 }`.
- A voucher code in a test is 12 Crockford characters (no I, L, O, U). A token carries `codeLicence` for a TV on a code that holds something.
- Never write `rm` on a path built with `..` or a variable; change files with Edit/Write, never a heredoc script.
- Read-only production query: `node "<wt>/artifacts/446-tools/prod-counts.cjs" "D:/My Secrets/Lablo/production.env" "<wt>/apps/web"`.
- Reading a CI trace: `gh api repos/Omarmarei/test-project/actions/artifacts/<id>/zip > a.zip`, unzip, then `trace.zip`; memory `iptv-ui-test-gotchas.md`.
- GitHub outage probe: `POST repos/Omarmarei/Lablo-docs/pulls -f head=no-such-branch-452 …` (500 down, 422 back). Never leave the repo public while waiting.
- Foreground `sleep` is refused (use `node -e "setTimeout(()=>{},N)"` inside a script); `MSYS_NO_PATHCONV=1` for `/path` args; `pnpm --dir apps/web start` survives TaskStop (`taskkill /T /F`).
- **No `jq`:** `gh … --jq`. Never run prettier; `git commit -F`; no `cd X && …` compounds; never end a reply on a status line without a tool call.
- **Before every commit:** whole `pnpm test` and `pnpm typecheck`, eslint on touched files, rights-names after `git add`, `git diff --cached --name-only`.
- **Known flakes:** XX:59 text-fit (leg 451's PR #5 hit it at 21:59 UTC) and reminders; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217; under load phone-remote-api.spec.ts:2203, remote-page-api.spec.ts:2449, licence-phone-api.spec.ts:107.
- **TV UI:** never edit TV sources while e2e runs; text-fit every changed screen in en/ar/fr/es with Larger text; row and list CSS changes run `pnpm verify:engines --self-test` locally (Docker).
- **The LG:** standby without warning; mute after every launch; ares tools via `pnpm --dir "<wt>/tools/device" exec ares-*`.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env`: only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.

## Carry-forward reminders for Omar
- **Prices (decision 20):** the migration no longer blocks `LABLO_WEB_PRICES` or the store keys (checklist "The prices (decision 20)", updated 2026-12-11), but the TV's and the website's words stay drafts until 90b3 and 90b4: setting prices earlier opens the sale with the drafts.
- **Samsung follow-up:** he posts it on the reopened ticket (Q3 yes/no with Checkout present; confirm `sbox-checkoutapi` as DEV); record the answer in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open: it needs a TV that stays awake.
- **Step 89:** the mark is provisional until he gives a logo; French and Spanish words are drafts; Vercel skips PR previews (his setting).
- **Waiting on others:** Paymentwall's reply; when it answers, ask whether it covers LG apps sold in the US and the Gulf.
- **His next manual items** (omar-checklist): brief the lawyer (terms change with One and Home, 90b5); the Samsung Partner application and DPI bank details once the registration number arrives; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 700:** leg 452 is next, 249 left.
