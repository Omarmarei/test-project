# Lablo IPTV: relay leg 502 opening prompt (written 2026-12-12 by leg 501)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- No PR open. 94c1 (`0197af05`) and 94c2 (`4c45bd93`) are committed and pushed, with this handover's commit on top. 94c is **one PR for the whole group** (94c1–94c6), so no PR until 94c's last part.
- `git -C "<wt>" status` clean apart from gitignored paths (`artifacts/mutate94c2*`, `artifacts/501-tools/`).

## Next step: 94c3a (block and freeze on the server)
- `RELAY.md`: grep `94c3a. Block and freeze` (line ~4050) and read to the line before `94c3b` (about 10 lines), plus the rules block above 94c1 (the **second** `Rules for every part`, line ~3986, about 11 lines). 94c2's "Built in leg 501" bullet says what the check writes now.
- **The plan's line numbers for `licence.ts` are stale** (94c2 added `recordCheck` before `checkLicence`). Current lines: `codeCover` 291, `claimTv` 381, `tokenFor` 441, `redeemLicence` 632, `lockHousehold` 658, `seatIn` 676, `createHousehold` 708, `removeSeat` 771, `purchaseLicence` 808, `samsungList` 850, `startPayment` 875, `paymentwallPingback` 934. Grep by name before you trust a number.
- `PaymentIssue` goes into 94c's migration `20261212130000_lablo_admin_tvs` (extend it; its `reverse.sql` too), plus the erase's column UPDATE grant (`admin-role.web.test.ts` `DESK_GRANTS`); run `test:admin` after schema changes.
- The "nothing changed" snapshot: `row_to_json` over every table, as `licence.web.test.ts` "checks through the process's services…" (`held()`, about line 1130).
- 94c3a is big (8 routes, a table, the token flag, mutants). If the context check comes mid-step, commit the green parts and split what's left in the plan.

## Open items for Omar (carry forward)
- Still asked in section 2: does the 55" Samsung replace the 32" for the relay's Samsung checks and the every-5th-leg smoke (leave the smoke rule until he answers).
- **Step 42b** (RELAY.md grep `42b.`, Omar said fix it): it can't ship as its own PR now, since the branch carries 94c1–94c2, which need 94c's production migration first. Do it after 94c's PR, or in it.
- The LG's store-country luna call is untried; 94c4 tries it again.
- Still open: the admin desk's optional Vercel values, a spare passkey, his "press these" list, the three choices Claude made; a legal retention rule against erasing licences (lawyer brief); `LABLO_WEB_PRICES`, the Arabic `$US 24.99` display, the Samsung follow-up ticket, step 42's 8 h soak and the 42a TV check, native reviews of fr/es, Paymentwall's reply. At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs capped at 700; leg 502 is next.

## Gotchas from leg 501
- Production: 94c's migration runs on Neon before 94c's merge (CLAUDE.md "Definition of done" item 3, the read-only pre-flight first). It has three grants so far.
- Memory holds the rest: `iptv-web-backend-gotchas.md` "Leg 501" (a data-modifying CTE and one row changed twice; the race tests' stand-in clients need each new raw method; a listed address built from `listedTables()`; the write-load Proxy).
