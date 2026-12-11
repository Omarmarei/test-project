# Lablo IPTV: relay leg 468 opening prompt (written 2026-12-11 by leg 467)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#12 is the latest, merged**; none open).

## What leg 467 did (don't redo)
- **Step 92e finished, merged as PR #12 (`6d4dcd80`), deploy live (health 200). Step 92 (92a-92e) is ticked whole.**
  - e2e: `e2e/search-steps.ts` (`chooseAll(remote, rtl)`) after Search opens from Live in search, kids, parental, channel-edits, groups, search-throttled and text-fit; `phone-remote-api`'s Done lands on `search/results/0`. New `e2e/search-from.spec.ts` (en/ar, ~7 s). text-fit adds a `search-scoped` look with both gaps pinned at 16 px.
  - New unit test in `search-state.test.ts`: the focus leaves the emptied line at once, before the wider answer (it killed a surviving mutant).
  - Checks: build (main.js **492.2 of 500 KB on Tizen**: 7.8 KB left), whole e2e 432 + throttled 10, engines self-test, `pnpm test` 21252, mutants 23/23 killed. CI's first run hit the XX:59 UTC reminders flake in text-fit (ar/es normal: `moved('BACK', /^live\/channels\//)` got `guide/grid/0`); `gh run rerun --failed` went green.
  - Engineering choice added to the PR body: the keyboard's Done is a plain DOWN app-wide (`packages/ui/src/focus/text-editor.ts:124`), so in a scoped search it lands on "Search everything"; the results are one more DOWN.

## Your step: 90b4, the website and the phone (2 legs)
1. `git -C "<wt>" status` (clean apart from gitignored `artifacts/`) and `log --oneline -3` (top: this handover's commit, `7395bd0c` the 92e tick, `6d4dcd80` main's merge of #12). `origin/main` = `6d4dcd80`.
2. Read **only** these RELAY.md lines: **5911-5914** (90b4 and its sub-bullets), **5815-5816** (Omar's Q6 = 1 and Q7 = 1, 2026-12-10), **5853** (agents' notes for later steps: what stays until Q6's step). Grep RELAY.md for `90b3` and `90b1` only if 90b4's text names something you can't find.
3. Confirm nothing of 90b4 is done yet: `git log --oneline -30 | grep -i "90b4\|buy\|remind"`, and grep `apps/web/src` for `one` / `home` keys in `LABLO_WEB_PRICES` handling (`sale.ts`).
4. Plan the two legs' split before editing (90b4 touches `apps/web`: `pnpm verify:web` must be green, which needs Docker: `pnpm web:db`, `pnpm web:stand-ins`; see `docs/runbooks/web.md`). A good split: leg A `/buy` + `LABLO_WEB_PRICES` keys + Q7's Egypt rule + the words; leg B Q6's removals (the reminders job, the TV's email screen, `/remind`, the buy pages' lines) + e2e:web + PR.
5. Then **90b5** (terms, listings, docs), **90c1**, **90c2**, **90e** (its migration needs Omar's word), **88**.

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of `7395bd0c` and `6d4dcd80`. Pushed. Repo **PRIVATE**. No PR open. `core.hooksPath` = `.githooks`.
- **Gitignored:** `artifacts/` (screenshots, text-fit shots in `artifacts/screenshots/text-fit/`).
- **Environment:**
  - Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path).
  - For e2e: `export LABLO_E2E_PORT=5395`.
- **Scripts** in `C:/Users/Omarm/.claude/jobs/adcdf4d5/tmp/` (copy them into your own job tmp and change `T=` with Write, not sed): `e2e-some.sh <log> <spec or --shard=N/3>…` (chromium), `e2e-throttled.sh <log>`, `build.sh`, `engines.sh`, `gate.sh <touched files>` (eslint, root tsc, typecheck, whole vitest), `wait-ci.sh <PR>`, `wait-deploy.sh <sha>`, `mutants92e.py` (runner with groups and a control each; adapt its list), `mutcheck.py` (dry count check), `pr-92e.md` (last PR body, a model). Web: `C:/Users/Omarm/.claude/jobs/cd980a52/tmp/e2e-web-one.sh <log> <spec> <title>`. Run `wait-*.sh` in the background.

## CI and the merge (every PR)
**One `gh` visibility or merge call per Bash call, each in its own message, never batched** (batched calls gave HTTP 422).
1. **Scan** (branch pushed while private, no PR yet): `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (exit 0 = clean).
2. **Open the PR:** flip public (`gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`), then `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`. Then `wait-ci.sh <N>` in the background. Expect 15 checks (relay `skipping`), about 25 minutes.
3. **A fix to an open PR:** scan local commits (`secrets-scan.mjs origin/main..HEAD`), flip public, *then* push. Flip private while you work on a fix.
4. **A failure:** `gh run view <run> -R … --job <job> --log-failed` first. Text-fit or reminders failing near XX:59 UTC: flip public, `gh run rerun <run> -R … --failed`.
5. **Green**, each its own call: `gh pr merge <N> -R Omarmarei/test-project --merge`; `gh api repos/Omarmarei/test-project/pulls/<N> --jq '.merged, .merge_commit_sha'`; flip private, then `gh repo view … --json visibility`. Merges need no word from Omar.
6. **Deploy check:** `wait-deploy.sh <merge sha>` (Vercel ~60-90 s, then health 200).
7. **Finish:** `git fetch`, `merge --ff-only origin/main`, tick the step in RELAY.md with a progress-log row **appended at the file's end** (rows run oldest to newest), commit RELAY.md alone, scan, push while private.

## Decisions taken (don't re-argue)
- **2026-12-10, Omar, step 90:** Q1-Q7 all option 1 ("1 1 1 1 1 1 1"): One (1 TV, US$12.99) and Home (5 TVs, US$24.99) replace the pass and lifetime; Q6 = the pass reminders go (30/7-day mails, the TV's email screen, `/remind`), the code mail and "Lost your code?" stay; Q7 = "Buy on your phone" from an Egyptian TV sells at Egypt's price from launch. Details at RELAY.md 5815-5816.
- **2026-12-11, Omar, step 92:** Q1-Q5 all option 1; order 92 (done) then 90b4.
- **92e's choices** (in PR #12's body; Omar can overrule): the category line between the field and the results; "Search everything" → "All", focus on the field; another filter drops the category; Done = DOWN lands on "Search everything" in a scoped search.
- **Omar:** "Always merge without my confirmation." No more secrets reminders. The cap is 700. Production migrations stay his word each time.

## Gotchas
- **New this leg (memory `iptv-ui-test-gotchas`, "Leg 467"):** the keyboard's Done is `nav.handle('DOWN')` on every screen, so a zone added under a field catches it; Live's header remembers its last button (UP after Search lands on `live/header/4`). A focus move that `place()` would also make after the answer still matters in the gap before it: test it with `engine.hold = new Set(['find'])`.
- **Context check at 270k** (this leg hit it while CI ran): e2e output is heavy, log to files and read with `grep`/`tail`.
- **Edit files with Edit/Write only** (global rule); scratch files in your job tmp too.
- **Memory pressure (memory `bg-watcher-memory-reap`):** "exited unexpectedly (code=3221225794)" = a worker memory crash: rerun the later specs alone. Heavy checks one at a time; e2e in `--shard=N/3` foreground chunks (3-8 min each).
- **Budget:** main.js 492.2/500 KB on Tizen; lazy 200; workers 150. TV code imports no values from `@lablo/data`'s root.
- **Plain `pnpm e2e` skips the media and `*-api` specs** (grep them too; CI's `web` job runs the `-api` ones).
- **Known flakes:** text-fit and reminders at XX:59 UTC; `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts` (~245); under load `phone-remote-api:2203`, `remote-page-api:2449`, `licence-phone-api:107`, `licence-household.spec.ts:131`, `backup-settings.spec.ts:290`, `channel-logos.spec.ts:121`, `backup.spec.ts:106` (ar).
- **Mutation runner:** `Popen` + `communicate(timeout)`, `taskkill /T /F` on a timeout, restore in `finally`, a control per group; list first; read each kill's failing check; web mutants need `build:web`.
- **Shell:** foreground `sleep` refused; no `jq` (use `gh --jq`); never run prettier; no `cd X && …` compounds; never end a reply on a status line without a tool call.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env` only in commands that print names and shapes. Production values never in `apps/web/.env`.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.

## Carry-forward reminders for Omar
- **Press these keys (92e, live now)**, in `pnpm dev`: on Live choose a group on the rail, then the header's Search (or BLUE): "Live" chosen, "In <group>" under the field, typing finds that group's channels only; DOWN to "Search everything", OK: "All", the line gone, everything found. On Movies: UP from the grid to the new magnifier, OK (or BLUE) with a category on show: "Movies", "In <category>". On Series: BLUE. With "All channels" or "Recently added" on show: no line. Try Settings › Appearance › Larger text and Arabic too.
- **Press these keys (92d, 92c, 92b, 92a, 90b3b):** in earlier handovers (RELAY.md's 92 block).
- **"Watched" shows the newest 100** (the profile keeps 200); Omar can ask for all 200.
- **Prices:** setting `LABLO_WEB_PRICES` or the store keys before 90b4 merges opens the sale with draft words.
- **Samsung follow-up** (he posts it on the reopened ticket): Q3 yes or no with Checkout present; confirm `sbox-checkoutapi` as DEV; ask what `buyItem` answers for an owned Non-consumable; record the answer in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open (needs a TV that stays awake).
- **Drafts:** French and Spanish words are drafts (92e: "Dans {name}", "Tout rechercher", "En {name}", "Buscar en todo"); the Arabic "في {name}", "ابحث في كل شيء" and earlier step 92 Arabic words are Claude's, worth a native look.
- **Waiting on others:** Paymentwall's reply (then ask whether it covers LG apps in the US and the Gulf).
- **His next manual items** (omar-checklist): brief the lawyer (One and Home, 90b5); Samsung Partner application and DPI bank details; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, and Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **Legs:** the cap is 700; leg 468 is next, 232 left. About 12-15 legs finish the relay-buildable work (90b4 2, 90b5 1-2, 90c1 1, 90c2 2, 90e 2-3 with Omar's migration word, 88 ~2); the rest waits on Omar or the TVs (steps 21, 41, 42, 46, 47, 75b, 76b, 84h and the on-TV sub-steps 66g, 67e, 68g, 69g, 78j, 79f, 80i, 81h).
