# Lablo IPTV: relay leg 520 opening prompt (written 2026-12-13 by leg 519)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **public while PR #29's CI runs** (the watcher makes it private after the merge or a failure).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD `343bc1cb` (step 97) on top of `c116e51c` (94d ticked), pushed; main is `51b70b2d` (PR #28's merge). This handover's commit comes after it, local only (nothing more is pushed until PR #29 merges). `git status` clean apart from gitignored `artifacts/` (`artifacts/519/`: logs, `prod-94d.cjs`, PR bodies).
- **94d is done:** PR #28 merged by the watcher at 02:03 UTC, checked live (Vercel success on `lablo` and `lablo-admin`, health 200). The production seal key `MqIhVhVW33M` is in `config/admin-seal.json` (its secret: `D:/My Secrets/Lablo/admin-seal-key.json`). Production migration `20261213120000_voucher_batches` applied 01:39 UTC and checked.

## Open PR
- **PR #29 (step 97: sync pull and backup every 30 minutes)**, armed with `relay.py pr ... --min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`. When its "merged" notice arrives: `git -C <wt> fetch origin` + `merge --ff-only origin/main`; live check = the merge commit's Vercel status (`gh api repos/Omarmarei/test-project/commits/<sha>/status`) and health 200 (no backend change); tick step 97 in RELAY.md (grep `^- \[ \] 97\.`; its "Built (leg 519)" note is below it) and add a progress row. On a failure: read the failed job's log, fix, scan (`secrets-scan.mjs origin/main..HEAD`), flip public, push, arm again.

## Next, in order
1. PR #29's notice (above).
2. **94e. One price book** (RELAY.md: grep `^  - \[ \] 94e\.`, about line 4293; spec `docs/design/admin-panel.md`, its price-book section). 3-4 legs: split it into parts first (as 94c and 94d were, with a code map), then run the `plan-reviewer` agent (it touches prices and permissions) and fold its findings in as review lines before building. Assumption to check: the source of the Samsung 3-month rule.

## Open items for Omar (carry forward)
- Erase CI's 53 test `Trial`/`TvCountry` rows (a) or keep them (b). The redeem-by day ends anywhere on earth: (a), built; (b) is Cairo.
- **Set `ADMIN_SEAL_KEYS` on the panel's Vercel project now that 94d is merged** (admin.md "The seal key" step 3: the file `D:/My Secrets/Lablo/admin-seal-key.json`'s list). Until then the panel can't show, export or re-seal codes. Counsel reviews "Every code we make is also kept encrypted".
- Earlier, unchanged: admin work 94e and 94f (3-4 legs each), 94g (3-4), 94h (2-3); 94a waits on his Vercel setup. Also open: the UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, `LABLO_WEB_PRICES`, the Samsung follow-up ticket, step 42's soak and TV checks, native reviews of fr/es (plus 97's two Arabic lines), and Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 520 is next.

## Choices to tell Omar (none needs his word)
- 519: the TV's "couldn't sync" and backup "send failed" lines said "tries again in a few minutes"; with 30-minute runs that was no longer true, so they say "tries again later" in all four languages.
- 519: the first production code made after the deploy should carry key id `MqIhVhVW33M` (never the dev `XB1doTwzHz0`): `node <wt>/artifacts/519/prod-94d.cjs "D:/My Secrets/Lablo/production.env" <wt> after` ("sealed vouchers by key") once one exists.

## Gotchas found this leg
- `relay.py pr --run <run>` state goes pending → merging → private → deploy → merged; the RELAY PR NOTICE comes only at "merged" (after the deploy check).
- The relay plan is past 400 KB but each archive moves only about 1 progress row (finished steps sit between open ones); run it, commit, go on.
