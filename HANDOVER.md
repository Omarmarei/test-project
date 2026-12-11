# Lablo IPTV: relay leg 467 opening prompt (written 2026-12-11 by leg 466)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#11 is the latest, merged**; none open).

## What leg 466 did (don't redo)
- **Step 92e part B, commit `626e7842` (pushed), unit-green, e2e NOT run, build NOT run:**
  - The Search screen's category line (`search__scope`: "In Action" + a `Chip` "Search everything", zone `scope`; test ids `search-scope`, `search-scope-name`, `search-everything`; `data-scoped` on the root; `scopeText` falls back to "In Other movies" for an unnamed group). Words `search.inCategory`, `search.everything` in en/ar/fr/es. CSS: the line 16 px under the field's note at both text sizes (token calc), the grid's own 16 px under it.
  - `searchFrom(kind, entry)` in `live-state.ts`. Live's header Search and BLUE open Search on `{ kind: 'live', category? }`. Movies and Series got a header zone `header` (one icon button "Search", blue dot, test ids `movies-search` / `series-search`; rail, grid and retry go UP to it; DOWN/Back go back to the last zone) and BLUE. `main.tsx` wires all three. `SEARCH_ICON` moved to `apps/tv/src/search/icon.tsx`.
  - Gate: whole `pnpm test` 21251, root tsc, `@lablo/app-tv` typecheck, eslint on the touched files, rights-names.

## Your step: 92e, the rest, in order
1. `git -C "<wt>" status` (clean apart from gitignored `artifacts/`) and `log --oneline -3` (top: this handover's commit, `626e7842`, `093162e8`).
2. Read **only** RELAY.md lines 5961–5965 (92e's "Part B, leg 466" and its "**Left, in order:**" (a)–(f)). The plan is there; don't re-read Part A.
3. **(a) The e2e.** Search from Live now opens on the "Live" filter, not "All" (Omar's Q3, 2026-12-11: "opens search set to that screen's kind and the category on show"). Write `e2e/search-steps.ts` with `chooseAll(remote, rtl)` (forward to `search/filters/0`, OK, `data-filter` all, back to `search/field/0`) and call it right after the opening in `search.spec.ts:209` (first assert `data-filter` live, `data-scoped` false, `filters(1)`), `kids.spec.ts:205`, `parental.spec.ts:87`, `channel-edits.spec.ts:291`, `groups.spec.ts:272`, `search-throttled.spec.ts:243`, `text-fit.spec.ts:546`. `phone-remote-api.spec.ts:427` (web config): expect `search/results/0`. Run `themes`, `colour-keys` as they are. Grep `e2e/` (media and `*-api` specs too) for `movies/` and `series/` walks that press UP at the rail's top or the grid's first row: they now reach `movies/header/0`.
4. **(b)** `e2e/search-from.spec.ts` from Live (a group on show: header Search and BLUE), Movies (UP to `movies/header/0`, OK) and Series (BLUE), each with a category on show; "Search everything" (DOWN to `search/scope/0`, OK); "All channels"/"Continue watching" open unscoped. The mock's categories: `apps/mock-provider/src/xtream.ts:48` and its catalog fixtures.
5. **(c)** text-fit: a `search-scoped` look (en/ar/fr/es × Larger text; gaps pinned; screenshots looked at), and the movies/series looks with the header button.
6. **(d)** `pnpm build:tv` (main.js was 490.1 of 500 KB on Tizen), the whole `pnpm e2e` in foreground chunks, `pnpm verify:engines --self-test` (new CSS). **(e)** mutants (list first; the list is in RELAY (e)). **(f)** the PR (procedure below; body: 92e's engineering choices below + "Search from Live opens on Live, per Q3"), CI, merge, deploy check, tick 92e.
7. Then **90b4** is next in RELAY.md.

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of `626e7842` (92e part B), `093162e8`, `2b9699b7` (92e part A), `edf3a313` (main's merge of #11). Pushed. `origin/main` = `edf3a313`.
- The repo is **PRIVATE**. No PR is open. `core.hooksPath` = `.githooks`.
- **Gitignored:** `artifacts/` (screenshots in `artifacts/screenshots/`, text-fit in `artifacts/screenshots/text-fit/`).
- **Environment:**
  - Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path).
  - For e2e: `export LABLO_E2E_PORT=5395`.
- **Scripts** in `C:/Users/Omarm/.claude/jobs/cd980a52/tmp/`: `e2e-some.sh <log> <spec>…` (adds `--project=chromium`), `e2e-throttled.sh <log>`, `e2e-web-one.sh <log> <spec> <title>`, `engines.sh`, `wait-ci.sh <PR>`, `wait-deploy.sh <sha>`, `pr-92d.md` (last PR body, a model). Leg 464's `gate.sh`, `e2e-all.sh`, `mutants92d.py` (the mutation runner to adapt) are in `C:/Users/Omarm/.claude/jobs/44403b0d/tmp/`. Copy what you use into your own job tmp and change their `T=` with Write (not sed). Run `wait-*.sh` in the background.

## CI and the merge (every PR)
**One `gh` visibility or merge call per Bash call, each in its own message, never batched** (batched calls gave HTTP 422).
1. **Scan** (branch pushed, no PR yet): `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (exit 0 = clean).
2. **Open the PR:** flip public (`gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`), then `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`. Then `wait-ci.sh <N>` in the background. Expect 15 checks (media and relay `skipping`), about 25 minutes.
3. **A fix to an open PR:** scan local commits (`secrets-scan.mjs origin/main..HEAD`), flip public, *then* push. Flip private while you work on a fix.
4. **A failure:** `gh run view -R … --job <job> --log-failed` first. Text-fit or reminders at XX:59 UTC: `gh run rerun <run> --failed`.
5. **Green**, each its own call: `gh pr merge <N> -R Omarmarei/test-project --merge`; `gh api repos/Omarmarei/test-project/pulls/<N> --jq '.merged, .merge_commit_sha'`; flip private, then `gh repo view … --json visibility`. Merges need no word from Omar.
6. **Deploy check:** `wait-deploy.sh <merge sha>` (Vercel ~90 s, then health 200).
7. **Finish:** `git fetch`, `merge --ff-only origin/main`, tick the step in RELAY.md with a progress-log row, commit RELAY.md alone, scan, push while private.

## Decisions taken (don't re-argue)
- **2026-12-11, Omar, step 92:** Q1–Q5 all option 1. Q3: Search on Live, Movies and Series opens on that screen's kind and the category on show; one press widens it. Order: 92e (now), then 90b4.
- **92e engineering choices (legs 465-466; put them in the PR body; Omar can overrule):** the category's line sits between the field and the results (channels' grid shows 3 rows under it, not 4); "Search everything" goes to "All" with no category, focus on the field; another filter drops the category (the same keeps it); a category with no part, "All channels", a list, "Recently watched", "Continue watching", "Watched" or "Recently added" open on the kind alone; RIGHT from the field still lands on "All" (the filters' first place), not on the chosen kind; Movies/Series' "Search" is an icon button at the header's end with the blue dot, and UP from the rail's top, the grid's first row or "Try again" reaches it.
- **92d / step 92 / step 90 choices:** merged; see RELAY.md. **Omar:** "Always merge without my confirmation." No more secrets reminders. The cap is 700. Production migrations stay his word each time.

## Gotchas
- **New this leg (memory `iptv-ui-test-gotchas`, "Leg 466"):** a new zone turns no-op UPs into moves (grep walks on that screen, unit and e2e); a one-button zone draws `state: 'memory'` unfocused; a changed default (Search from Live = "Live") reaches every spec through it; `fr`/`es` in a VNode test need `await loadLanguage('fr')`.
- **Edit files with Edit/Write only** (global rule): this leg slipped twice into `sed -i` and a python heredoc; both worked but break the rule.
- **Memory pressure (memory `bg-watcher-memory-reap`):** an e2e log with "exited unexpectedly (code=3221225794)" is a worker memory crash: every later test fails for that reason; rerun those spec files alone. Heavy checks one at a time, foreground chunks under 10 minutes. A reaped mutation run can leave a mutant applied: check `git status`.
- **The navigator skips empty zones in the same direction** (`navigator.ts:378`): how the empty `scope` zone is passed.
- **Leg 464's lessons:** listeners fire only on a changed position; px offsets drift at Larger text (tokens, pin in text-fit); the mock's images are 1x1 (route them); throttled timing must not wait on `data-pending`.
- **Arabic shows Western digits** (ADR-011).
- **Known flakes:** at XX:59 UTC text-fit and reminders; `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts` (~245); under load `phone-remote-api:2203`, `remote-page-api:2449`, `licence-phone-api:107`, `licence-household.spec.ts:131`, `backup-settings.spec.ts:290`, `channel-logos.spec.ts:121`, `backup.spec.ts:106` (ar).
- **TV code imports no values from `@lablo/data`'s root** (types only). Budget: main 500 (490.1 on Tizen) / lazy 200 / workers 150 KB.
- **Plain `pnpm e2e` never reaches `playing` for a film** and skips the media and `*-api` specs (grep them too). A chromium failure skips the throttled project: rerun failures alone, then `--project=throttled --no-deps`. A failed e2e's console: unzip its `trace.zip` and grep `"type":"console"`.
- **Mutation runner:** `Popen` + `communicate(timeout)`, `taskkill /T /F` on a timeout, restore in `finally`, a control per group; list first; read each kill's failing check.
- **The context check fires at 270k.** e2e output is heavy: log to files, read with `tail -n`/`grep`.
- **Typecheck:** `pnpm -r --no-bail --workspace-concurrency=4 run typecheck` and `pnpm exec tsc -p tsconfig.json --noEmit` (covers `e2e/`). Whole unit suite: `pnpm exec vitest run --maxWorkers=3` (~3 min).
- **Shell:** foreground `sleep` refused; no `jq` (use `gh --jq`); `$?` after a pipe is the pipe's last command; never run prettier; no `cd X && …` compounds; never end a reply on a status line without a tool call.
- **TV UI:** never edit TV sources while e2e or mutants run; UI steps end with a "press these keys" checklist.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env` only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.

## Carry-forward reminders for Omar
- **Press these keys (92e, once merged)**, in `pnpm dev`: on Live choose a group on the rail, then the header's Search (or BLUE): the filter "Live" chosen, "In <group>" under the field, typing finds that group's channels only; DOWN to "Search everything", OK: "All", the line gone, everything found. On Movies: UP from the grid to the new magnifier, OK (or BLUE) with a category on show: "Movies", "In <category>". On Series: BLUE. With "All channels" or "Continue watching" on show: no line. Try Settings › Appearance › Larger text and Arabic too.
- **Press these keys (92d, live):** Live's Search, type a word: rows with counts, logos and posters; filters beside the field; OK on a tile plays or opens details.
- **Press these keys (92c, 92b, 92a, 90b3b):** in earlier handovers (RELAY.md's 92 block).
- **"Watched" shows the newest 100** (the profile keeps 200); Omar can ask for all 200.
- **Prices:** setting `LABLO_WEB_PRICES` or the store keys before 90b4 merges opens the sale with draft words.
- **Samsung follow-up** (he posts it on the reopened ticket): Q3 yes or no with Checkout present; confirm `sbox-checkoutapi` as DEV; ask what `buyItem` answers for an owned Non-consumable; record the answer in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open (needs a TV that stays awake).
- **Drafts:** French and Spanish words are drafts (92e adds "Dans {name}", "Tout rechercher", "En {name}", "Buscar en todo"); the Arabic "في {name}", "ابحث في كل شيء" and earlier step 92 Arabic words are Claude's, worth a native look.
- **Waiting on others:** Paymentwall's reply (then ask whether it covers LG apps in the US and the Gulf).
- **His next manual items** (omar-checklist): brief the lawyer (One and Home, 90b5); Samsung Partner application and DPI bank details; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, and Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 700:** leg 467 is next, 233 left.
