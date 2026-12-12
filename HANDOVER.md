# Lablo IPTV: relay leg 500 opening prompt (written 2026-12-12 by leg 499)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project` (**public while PR #23's CI runs**; the watcher flips it private after the merge or a failure).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- **PR #23 open and armed** (`relay.py pr`, `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`): step 42a at `972958a4` (plus `3ff3af93`, the inbox's plan update). `RELAY pr --run iptv-20261101-214120` shows its state.
- On top, local and **unpushed**: this handover's commit (HANDOVER doc). Push nothing else until #23 merges.
- `git -C "<wt>" status` clean apart from gitignored paths.

## When the PR notice arrives
- **Merged:** `git -C "<wt>" fetch origin`, merge `origin/main` into the branch, push it. Live check: 42a is TV code (no lablo.net change), so the live check is the deploy status + health 200 the watcher reports; note it in the 42a bullet (RELAY.md, grep `Built in leg 499`). The TV check stays open under step 42 (Samsung Wi-Fi cut under the card; whether the LG fires `online`/`offline`).
- **Failed:** read the failed job's log and fix before other work. `player.spec.ts` gained a test (CI's e2e part holding it runs ~20 s longer); a load timeout in an unrelated test gets a re-run (`gh run rerun <id> --failed`). Scan (`node .github/scripts/secrets-scan.mjs origin/relay/iptv-20261101-214120..HEAD`), flip public alone, push, arm again.

## Next step: 94c1 (unchanged from leg 498's plan)
- `RELAY.md`: grep `94c's parts** (leg 498` and read from there to the line before `  - [ ] 94d.` (about 75 lines): the rules, then 94c1-94c6 with their **Review (leg 498)** lines. 94c1: the LG region call on Omar's LG, the VPN and data-centre range list (pin its licence with a URL and a quote; numbers in the file, never dotted addresses), the migration `2026121x_lablo_admin_tvs` with its two grants and their Postgres pairs.
- Read only the code lines 94c1 names: `apps/web/prisma/schema.prisma` (Trial 121-145, Household 148-164, Voucher 255-265), `apps/web/test/admin-role.web.test.ts` (15-33, 114-160), `apps/web/prisma/migrations/20261212120000_lablo_admin_desk/` as the model, `tools/build/src/acg.ts:14-26`.
- Spec: `docs/design/admin-panel.md` "### 3. TVs, countries, blocking and abuse" and "## New data".
- Also open now, no TV needed: **step 42b** (RELAY.md grep `42b.`): a gone channel was requested 75 times in 74 s after a catalog swap (find the repeating path, make a 404 end it, a request-counting test). Do 94c1 first unless Omar says otherwise.

## Open items for Omar (carry forward)
- Answered this leg: 42a ("yes", built; his checklist ticked, Lablo-docs `a4211c3`). Still asked in section 2: does the 55" Samsung (2022, Tizen 6.5) replace the 32" for the relay's Samsung checks and the every-5th-leg smoke (leave the smoke rule until he answers).
- **New, not yet asked (report, don't block):** the 55" Samsung's cold start at scale is 7.09 s (5.7 s accepted with the small catalog): the resume waits for the big catalogs. Search's first query still fails S6 (265–289 ms). Both in step 41.
- Still open: the admin desk's optional Vercel values, a spare passkey, his "press these" list, the three choices Claude made; a legal retention rule against erasing licences (lawyer brief); `LABLO_WEB_PRICES`, the Arabic `$US 24.99` display, the Samsung follow-up ticket, step 42's 8 h soak, native reviews of fr/es, Paymentwall's reply. At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs capped at 700; leg 500 is next.
- **Press these keys for Omar (42a):** `pnpm dev`, open a channel, DevTools → Network → Offline until "No internet connection", then Online: the channel plays again in about 1.5 s with no key.

## Gotchas from leg 499
- main.js (Tizen) is at 492.6 of its 500 KB budget after 42a: the next TV-side feature may hit it.
- Memory holds the rest: `iptv-ui-test-gotchas.md` "Leg 499" (setOffline in e2e, `--workers=2` for player.spec locally, `go()` while closed), `iptv-repo-public-lablo.md` "Leg 499" (the scan's range form).
