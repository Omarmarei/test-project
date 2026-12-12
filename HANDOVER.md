# Lablo IPTV: relay leg 503 opening prompt (written 2026-12-12 by leg 502)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- No PR open. On top of 94c1 (`0197af05`) and 94c2 (`4c45bd93`): leg 502's plan commit `c004f21e` and this handover's commit, all pushed. 94c is **one PR for the whole group** (94c1–94c6), so no PR until 94c's last part.
- `git -C "<wt>" status` clean apart from gitignored paths.

## What leg 502 did (no code)
- Omar's inbox (a side session, 2026-12-12): he chose 66 of a UX audit's 67 changes. Leg 502 planned them as **phase 26, step 96 (96a–96z)**, after step 94; spec `docs/design/ux-pass.md`. Nothing to build there until 94 is done.
- **Two new standing rules, now in RELAY.md (top, "Definition of done" item 3 and "Never idle on a decision") and CLAUDE.md "Merge policy":** production data writes and every production deploy need no word (guard rails: pre-flight counts, a copy of the rows, a check after); only destructive DB actions need his word. A decision that waits for him is parked (`[waits for Omar: …]` + omar-checklist §2) and the leg goes on; needs-you only when nothing at all can proceed.
- Filed **81i** (RELAY grep `81i.`): "Set as kids" sets the first PIN with no login check. Like 42b, it ships in 94c's PR or right after it.

## Next step: 94c3a (block and freeze on the server)
- `RELAY.md`: grep `94c3a. Block and freeze` and read to the line before `94c3b` (about 10 lines), plus the rules block above 94c1 (the **second** `Rules for every part`, about 11 lines). 94c2's "Built in leg 501" bullet says what the check writes now. Line numbers in RELAY.md moved (leg 502 added about 20 lines above): grep, don't trust numbers.
- **`licence.ts` line numbers in the plan are stale.** At leg 501: `codeCover` 291, `claimTv` 381, `tokenFor` 441, `redeemLicence` 632, `lockHousehold` 658, `seatIn` 676, `createHousehold` 708, `removeSeat` 771, `purchaseLicence` 808, `samsungList` 850, `startPayment` 875, `paymentwallPingback` 934. Grep by name.
- `PaymentIssue` goes into 94c's migration `20261212130000_lablo_admin_tvs` (extend it and its `reverse.sql`), plus the erase's column UPDATE grant (`admin-role.web.test.ts` `DESK_GRANTS`); run `test:admin` after schema changes.
- The "nothing changed" snapshot: `row_to_json` over every table, as `licence.web.test.ts` "checks through the process's services…" (`held()`, about line 1130).
- 94c3a is big (8 routes, a table, the token flag, mutants). If the context check comes mid-step, commit the green parts and split what's left in the plan.

## Open items for Omar (carry forward)
- **Waiting for Omar: the UX pass's 9 questions** (omar-checklist §2, top; none blocks anything before step 96: an open one gets the recommended option when its part starts).
- Still asked in §2: does the 55" Samsung replace the 32" for the relay's Samsung checks and the every-5th-leg smoke (leave the smoke rule until he answers).
- Step 42b and 81i: after 94c's PR, or in it.
- The LG's store-country luna call is untried; 94c4 tries it again.
- Still open: the admin desk's optional Vercel values, a spare passkey, his "press these" list, the three choices Claude made; a legal retention rule against erasing licences (lawyer brief); `LABLO_WEB_PRICES`, the Arabic `$US 24.99` display, the Samsung follow-up ticket, step 42's 8 h soak and the 42a TV check, native reviews of fr/es, Paymentwall's reply. At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs capped at 700; leg 503 is next.

## Gotchas
- Production: 94c's migration runs on Neon before 94c's merge (CLAUDE.md "Definition of done" item 3, the read-only pre-flight first). It has three grants so far.
- main.js own code was 492.6 of 500 KB at leg 499; any 94c TV-side change (94c4's store country) must stay small there.
- Memory holds the rest: `iptv-web-backend-gotchas.md` "Leg 501".
