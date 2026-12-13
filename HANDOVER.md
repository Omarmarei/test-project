# Lablo IPTV: relay leg 538 opening prompt (written 2026-12-13 by leg 537)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit on top of `08701ec2` (94f6c part: Samsung's cancellations) → `205a176b` (archive), all pushed. Clean tree. Lablo-docs unchanged at `53323e4`.
- **No PR is open.** 94f2-94f6 go out together as PR B, opened at the end of 94f6c. Neither `20261215100000_daily_stat` nor `20261216100000_daily_stat_three_decimals` is in production yet.

## Next, in order: finish 94f6c
Read `<wt>/RELAY.md`: grep `Left for 94f6c` (the item is right under `94f6c. Samsung cancellations`). It has the full list. In short:
1. **Fix an admin test flake** that `verify:admin` hit: 4 failures, `Licence_pkey` in `home.admin`, in `reports.admin` "pages by 100" and in `actions.admin`'s Origin check.
   - Cause: `apps/admin/test/desk.admin.test.ts:78-81` creates licences with explicit ids `1n`-`4n` and never deletes them (its `afterAll` at line 98 only disconnects). `desk-writes` (`101n`-`103n`) and `compliance` (`9401n`-`9402n`) use explicit ids too. Nothing moves the id sequence, so a later file's automatic ids collide. Whether that happens depends on Vitest's cached file order.
   - Fix: after explicit-id inserts, run `setval(pg_get_serial_sequence('"Licence"', 'id'), max(id))`, and make desk.admin delete its rows.
   - Then run `pnpm verify:admin` again, on its own.
2. `pnpm build:tv`.
3. Run the production migrations and check them, with the helpers in the step's text (`artifacts/510-tools/prod-migrate.sh ... main`, then `artifacts/537-tools/prod-94f.cjs ... after`). The pre-flight and a rolled-back dry run passed in leg 537. If the classifier refuses `migrate deploy`, it is a tool block: see memory `iptv-web-backend-gotchas`.
4. Tick 94f6c, add the progress row, commit. Then the secrets scan, the flip to public, and PR B with `<wt>/artifacts/537-tools/prb-body.md` as its body (fill in verify:admin's count). Arm it: `relay.py pr ... --min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`.
5. After the merge, the live check:
   - Is `LABLO_ALERT_NTFY_URL` set on the site's Vercel project?
   - The first daily run sends last week's digest at once.
6. Then 94g (control room, 3-4 legs) and 94h (2-3 legs).

## Open items for Omar (carry forward)
- Leg 534 (omar-checklist §2): `PaymentStart` rows: (a) keep them with the licence record (built), or (b) sweep the unpaid ones after 30 days.
- Leg 529: the counsel line for the privacy text's "Daily totals" section.
- Leg 527: which "Samsung refunds to apply": (a) both (recommended, built), (b) only Samsung's cancellations, or (c) only the panel refunds still to cancel at Samsung. The VAT export's columns are his accountant's call.
- Leg 525: Paymentwall's optional `PAID_AMOUNT`/`PAID_CURRENCY` pingback parameters; counsel on "What a purchase cost".
- Prices go in the panel (`/prices`). The sale on lablo.net opens with the book's first live `web` row.
- CI's 53 test `Trial`/`TvCountry` rows: erase them (a) or keep them (b). The redeem-by day: (a) is built.
- Set `ADMIN_SEAL_KEYS` on the panel's Vercel project. Counsel on "Every code we make is also kept encrypted".
- Earlier, unchanged:
  - 94a waits on his Vercel setup.
  - The UX pass's 9 questions; the counsel line for 94c6; the 55" Samsung question; the Samsung follow-up ticket; step 42's soak and TV checks.
  - Native reviews of fr/es, of 97's two Arabic lines and of 94f2's "Daily totals" in fr/es/ar.
  - Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation is pending. Legs are capped at 700; leg 538 is next.

## Gotchas (not in memory)
- PR B's notes already list the choices no step asked for: 94f6b's, and 94f6c's re-read by hash in the TV's `storeCountry`, its daily-changing order, and its push outside the 50-a-day count.
- `blobSweep` in daily.ts is now generic. Its log for Samsung reads "daily: the Samsung sweep failed (…)".
