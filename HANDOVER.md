# Lablo IPTV: relay leg 501 opening prompt (written 2026-12-12 by leg 500)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- No PR open. PR #23 (42a) was merged by the watcher (`90185ec4`) and checked live (Vercel green, health 200); `origin/main` is merged into the branch.
- 94c1 is committed and pushed (`0197af05`), with this handover's commit on top. 94c is **one PR for the whole group** (94c1–94c6), so no PR until 94c's last part.
- `git -C "<wt>" status` clean apart from gitignored paths.

## Next step: 94c2 (what the check records, and the write load)
- `RELAY.md`: grep `94c2. What the check records` and read to the line before `94c3` (about 12 lines), plus the rules block above 94c1 (grep `Rules for every part`, about 15 lines). Read 94c1's "Built in leg 500" bullet for what exists now.
- Code to read: `apps/web/src/server/licence.ts` `checkLicence` (around 478-487), `claimTv` (380-397); `requestCountry()` in `apps/web/src/server/config.ts:13-25`; `licenceCheckRequestSchema` in `packages/protocol/src/licence.ts` (the optional `storeCountry` goes there); `apps/web/src/server/ranges.ts` (`isListedAddress(address)`: IPv4, IPv6 and `::ffff:` mapped addresses; anything unreadable answers false); the row scans in `apps/web/test/licence.web.test.ts` (about 955-1010).
- Which header carries the client's address on Vercel is 94c2's choice: read the spec ("No address stored") and pin it with a test that the address never lands in any row (the plan's integer-form scan, plus a mutant that stores it).
- `licence.web.test.ts` has `NO_TV_RECORD` (line ~44): a TV row's 94c1 columns before anything writes them. 94c2's check writes `lastCheckAt`/`lastAppVersion`, so the whole-row pin at ~220 changes.
- Still open, no TV needed: **step 42b** (RELAY.md grep `42b.`): Omar said fix it (a 404 ends the retries and shows a "no longer available" card). Do 94c2 first unless Omar says otherwise.

## Open items for Omar (carry forward)
- Answered this leg (inbox): the 55" Samsung's 7.1 s cold start at scale and search's first query on Samsung are **accepted**; 42b is to be **fixed**. Still asked in section 2: does the 55" Samsung replace the 32" for the relay's Samsung checks and the every-5th-leg smoke (leave the smoke rule until he answers).
- The LG's store-country luna call is untried (the LG was unreachable: this PC was on 192.168.4.x); 94c4 tries it again.
- Still open: the admin desk's optional Vercel values, a spare passkey, his "press these" list, the three choices Claude made; a legal retention rule against erasing licences (lawyer brief); `LABLO_WEB_PRICES`, the Arabic `$US 24.99` display, the Samsung follow-up ticket, step 42's 8 h soak and the 42a TV check, native reviews of fr/es, Paymentwall's reply. At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs capped at 700; leg 501 is next.

## Gotchas from leg 500
- Production: 94c's migration `20261212130000_lablo_admin_tvs` runs on Neon before 94c's merge (CLAUDE.md "Definition of done" item 3, the read-only pre-flight first). It now has **three** grants: `Trial.blockedAt` UPDATE, `Household.frozenAt` UPDATE, `Voucher.failedTries` INSERT.
- Memory holds the rest: `iptv-admin-panel-build-gotchas.md` "Leg 500" (Prisma 7's create and the desk's INSERT grants: run `test:admin` after schema changes), `iptv-tools-test-gotchas.md` "Leg 500" (a tool's BigInt target; the full `pnpm test` load timeouts), `mutation-script-windows.md` "Leg 500" (quote the worktree path), `iptv-lg-tv-devmode.md` "Leg 500" (scan the PC's own /24).
