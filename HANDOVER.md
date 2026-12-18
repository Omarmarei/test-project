# Lablo IPTV: relay leg 672, Android (RELAY Phase 29): 100d, then 100c
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work there, never in the main checkout.

## State
- Branch = main's `f2fe7a49` plus one local docs commit (`9121a67e`, the ticks of 100a and 100b), **not pushed**: it rides with the next PR. No PR is open in this repo (the legal run's #95 merged; its run waits for Omar and the lawyer). Repo is private.
- **Leg 671 did 100a and 100b**, both merged, deployed and checked live:
  - #96 (100a): the TV reads a verified config with `tvConfigDocSchema` (any platform name; a rule for another platform matches no TV); the writers and the server keep the strict `configDocSchema`; `android` in the shared lists. A production server answers a licence request only for `PRODUCTION_PLATFORMS` (`tizen`, `webos`) until 104c adds `android` (PLAN-3 104c says so). Tag `tv-1.1-rc1` on `2cae6123` (`v1` untouched).
  - #97 (100b): `LABLO_STORE_ANDROID` (button only once set), the panel takes every `PLATFORMS` name; migrations `20261230100000_google_channel` (main) and `20261223100000_android_platform` (admin) **applied to production** and read back.
- Production `StoreSubmission` had 0 rows on 2026-12-18: no store build is out.

## Do now
1. **100d, the three looks** (needs nothing from 100c; take it first so Omar can pick while 101 is built). Read `docs/PLAN-3.md` §2 "Calls" (the row on phones keeping the TV's colours) and §3 100d (about line 81). Setup, channels, player, guide, settings, licence; phone and tablet; English and Arabic; on a private page (an artifact: read the artifacts `guide` first). The TV's colours and themes: ask an Explore agent where the theme tokens live (packages/ui or apps/tv CSS) and read only those lines. Then put the question in `Lablo-docs/omar-checklist.md` §2, first item, point 3 (push Lablo-docs), with the page's link. Unanswered by 102e, the relay builds the first look. No code PR needed unless the step adds files to the repo.
2. **100c** next: PLAN-3 100c (about line 76). Check D:'s free space first (23 GB on 2026-12-16); nothing on C:. Smart App Control stays on.
3. The local commit `9121a67e` goes out with the next PR (scan `origin/main..HEAD`).

## Gotchas from leg 671 (not in memory yet)
- **Samsung's main.js is 499.8 of 500 KB** after the legal run (PLAN-3 102a corrected; it said 8.5 KB of room).
- Tests now use the invented platform name `zetaos` where they need an unknown one (`android` is known since 100a).
- A PR that touches only `apps/web`, `apps/admin` and docs listed 19 checks (`--min-checks 19`).
- `artifacts/671-tools/`: `prod-migrate-100b.sh <env> <wt> status|deploy` (main and admin databases), `prod-checks-100b.cjs`, `wait-ci.sh <N> <checks>` (wait for green before a production migration, then arm).
- Lablo-docs `research/09-android.md` §7, last item: a note for step 34's licence rules (read it before step 34 and 105b).

## For Omar, still open (nothing here waits on these)
- **Android:** `Lablo-docs/omar-checklist.md` §2, first item (100d's look joins it). The D-U-N-S number waits for the company's register number.
- **TVs:** both, but not now (Omar 2026-12-18): wait for him to say the TVs are on (RELAY 99c's note). Don't start the 8 h LG soak; don't ask again which TV.
- **Vercel's firewall rule** (part 1 of `Lablo-docs/security/report-2026-12.md`); when published, check lablo.net and joudy.lablo.net still answer.
- **Cloudflare Workers Paid:** remind him when a store has published the app. **Neon Launch:** before the beta.
- `omar-checklist.md` §2: Cloudflare's one rule; one look in the website's Vercel log; 78x1's question.
- Before the sale opens: LG's and the website's prices in the panel's price book; a test sale needs `PAYMENTWALL_TEST_UNTIL` and a deploy.
- Asked in leg 637, unanswered: full mutation runs for every step, or only licence, payment, sync, crypto and data code? Full holds.
- The native reviewers' list (46, 84h) and older items: `next-670.md` beside this file, and `git show bf94c12b:HANDOVER.md`.
