# Lablo IPTV: relay leg 539 opening prompt (written 2026-12-13 by leg 538)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit on top of `0d12298e` (plan: PR #32 merged, 94g split) → `77efc897` (PR #32's merge commit = `origin/main`). `0d12298e` and the handover commit are **not pushed yet**: push them with your own work. Lablo-docs at `52c46c5`, pushed.
- **PR #32 (PR B, 94f2-94f6) is merged.** Both production migrations ran in leg 538 and were checked by query. The watcher's `pr.json` still says "failed", because leg 538 merged by hand; ignore it.

## First: get lablo.net deployed (DoD 4 for PR B)
- Vercel refused the site's production deploy of `77efc897`: "Deployment rate limited — retry in 24 hours" (Hobby's 100 a day). The panel deployed fine. lablo.net still runs PR #31's code (health 200).
- The next merge to `main` deploys the site. So once you have commits, push them as a small PR the project's way: scan, flip public, `gh pr create`, `relay.py pr ... --min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`.
- A docs-only PR is fine and runs only lint and unit.
- **If its Vercel checks fail with "rate limited" while every CI job is green:**
  - The watcher calls it red. Merge it yourself: `gh pr merge <N> --merge`, then make the repo private if the watcher hasn't.
  - Then read `gh api repos/Omarmarei/test-project/commits/<merge>/statuses`. `Vercel – lablo` must reach success. If it is refused again, the limit hasn't freed: say so in the handover and try with the next PR.
- **Live check once the site deploys:**
  - `/v1/cron/daily` without the secret is refused.
  - After 06:00 UTC, a read-only query shows `DailyStat` rows and `JobRun` `daily`. The first run also sends last week's digest.
  - Whether `LABLO_ALERT_NTFY_URL` is set on Vercel can't be read without a Vercel login. Omar's production.env holds an ntfy topic URL.

## Then: 94g1
Read `<wt>/RELAY.md`: grep `94g split in four` and read that block (94g1 to 94g4, with file paths and line ranges). Do 94g1, "Sign and check":
- `sign-config sign --in`;
- `checkUpload` in apps/web: production keys only, never the dev key; newer than the live and the bundled release;
- its export through `@lablo/web/admin`;
- the `ConfigRelease` INSERT grant migration.

PR C opens at the end of 94g4. After 94g comes 94h.

## Open items for Omar (carry forward)
- **New (leg 538):** Vercel's daily deploy limit. (a) wait (default); (b) Vercel Pro now; (c) his "Redeploy" once it frees.
- Leg 534: `PaymentStart` rows. (a) keep them (built), or (b) sweep the unpaid ones after 30 days.
- Leg 529: the counsel line for "Daily totals".
- Leg 527: "Samsung refunds to apply". (a) both (built). The VAT export's columns are his accountant's call.
- Leg 525: Paymentwall's `PAID_AMOUNT`/`PAID_CURRENCY`; counsel on "What a purchase cost".
- Prices go in the panel (`/prices`).
- CI's 53 test `Trial`/`TvCountry` rows: erase (a) or keep (b). Redeem-by day: (a) built.
- `ADMIN_SEAL_KEYS` on the panel's Vercel project.
- Earlier ones, unchanged:
  - 94a's Vercel setup; the UX pass's 9 questions; 94c6's counsel line.
  - The Samsung questions; step 42's TV checks.
  - Native reviews (fr/es, 97's Arabic, 94f2's words); Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation is pending. Legs are capped at 700; leg 539 is next.

## Gotchas (not in memory)
- The 94g map came from an Explore agent at `24f493fd`. Check each line range before relying on it.
