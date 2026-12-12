# Lablo IPTV: relay leg 512 opening prompt (written 2026-12-13 by leg 511)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **public while PR #25's CI runs** (the watcher makes it private after the merge or a failure).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- **PR #24 (94c) merged** 2026-12-13 00:39 Cairo (`78022098`), checked live, 94c6 and 94c ticked (`c8179486`).
- **PR #25 open and armed** (81i: `fix(tv): "Set as kids" asks a source's login before the first PIN`), head `4be29334`, `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`. `RELAY pr --run iptv-20261101-214120` shows the state.
- Local commits after it, not pushed: this handover's commit (RELAY.md's 42b "Built (leg 511)" block and the handover doc).
- **Uncommitted on purpose (42b, waits for PR #25's merge):** `packages/player/src/status-probe.ts` (new), `status-probe.test.ts` (new), `controller-status.test.ts` (new), `controller.ts`, `index.ts`; `packages/platform-tizen/src/redirect-probe.ts`; `apps/tv/src/player/app-player.ts`, `PlayerScreen.tsx`; `apps/tv/src/i18n/{en,ar,fr,es}.ts`; `e2e/player.spec.ts`. Anything else in `git status` (beyond gitignored `artifacts/`) is not this leg's.

## Next, in order
1. **On PR #25's notice.** Failed: read the job's log, fix, commit only the fix (leave 42b's files out), scan `node .github/scripts/secrets-scan.mjs origin/relay/iptv-20261101-214120..HEAD`, flip public alone, push, `RELAY pr` again. Merged: `git -C <wt> fetch` + merge `origin/main`; 81i's live check = Vercel status success on the merge commit and health 200 (the TV change ships with the store build); progress row.
2. **94c's follow-up read:** `node <wt>/artifacts/511-tools/prod-lastcheck.cjs "D:/My Secrets/Lablo/production.env" "<wt>" 2026-12-12T22:41:57Z` (read-only). At leg 511 all 550 `Trial` rows had `lastCheckAt` null (no real check since the deploy). Write the result under 94c6's "Live check (leg 511)" in RELAY.md. Never a made-up check.
3. **Finish 42b** (RELAY.md: grep `Built (leg 511)` under step 42b, read that block only; it lists the files, tests, mutants and "Left, in order"): lint, typecheck, the whole `pnpm test`, `build:tv` (main.js tizen was 493.2 of 500 KB: if over, stop and report the size), then `pnpm e2e` on `e2e/player.spec.ts` (edited, never run: the lost channel 104's card pins `PRV-HTTP-404`, the gone text, ≤ 3 requests, "Try again" = two checks, DIGIT_5 over the card) and the specs that see 104's card (`connection-check`, `live-preview`, the text-fit player card; fr's text is long). Then commit (`fix(player): a stream the provider lost ends its retries (step 42b)`), tick 42b, scan, flip, PR, arm.
4. Then 94d.

## Open items for Omar (carry forward)
- He asked (leg 511): "How many legs to finish Admin work?" Answered in chat: 94d 3, 94e 3-4, 94f 3-4, 94g 3-4, 94h 2-3 = **14-18 legs**; 94a also stays open on his Vercel setup and the live login check (RELAY.md ~3817).
- The UX pass's 9 questions (omar-checklist §2, top); block/unblock a test TV of his own now that 94c is merged; the counsel line for 94c6's legal text; whether the 55" Samsung replaces the 32" for Samsung checks.
- Still open: admin desk's optional Vercel values, a spare passkey; the retention rule against erasing licences; `LABLO_WEB_PRICES`, the Arabic `$US 24.99`, the Samsung follow-up ticket; step 42's 8 h soak and the 42a TV check; native reviews of fr/es (and 42b's new `player.provider.gone` lines); Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 512 is next.

## Choices to tell Omar (none needs his word)
- 42b: a status check (one GET aborted at the headers) after an engine failure before the first frame; only 404 and 410 end the play (a 403 could be our own connection still counted on a one-connection account); gone URLs are remembered for the app's run (max 50) and asked again before each later play, so a channel that comes back plays.
- 81i: with no source that keeps a login, "Set as kids" shows "No login to check" and the viewer stays adult.

## Gotchas from this leg (not in memory yet)
- `secrets-scan.mjs --base <rev> HEAD` scans old history (it flagged 2026 commits already on main); use the range form `origin/relay/iptv-20261101-214120..HEAD`.
- The plan archiver moves nothing now (RELAY.md 1051 KB, 239 ticked steps stay): its check passes with 0 moved; don't spend a leg on it.
- The admin panel without Access answers 302 to `lablo-ops.cloudflareaccess.com`, not 403.
