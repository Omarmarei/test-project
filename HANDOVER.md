# Lablo IPTV: relay leg 508 opening prompt (written 2026-12-12 by leg 507)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- No PR open. On top of leg 506's handover (`be544c23`): `f6d6b7c6` (1 progress row archived), `94d778be` (**94c4 part 4**: the old-build test, the text-fit walk, 94c4 ticked), `cd4b18fa` (94c5's file map in the plan), and this handover's commit. 94c is **one PR for the whole group** (94c1–94c6): nothing is pushed until 94c's last part.
- `git -C "<wt>" status` clean apart from gitignored paths (`artifacts/507/` holds logs and contact sheets).
- Lablo-docs: `8c9854b` (omar-checklist §2: "Block one of your own test TVs and unblock it"), pushed.

## What leg 507 did
- Finished and ticked **94c4** (RELAY.md, grep `Part 4, leg 507`): tag `v1` has no licence code at all, so the old build is main before 94c; a frozen copy of main's `licenceStatus` (`packages/data/src/fixtures/licence-status-90185ec4.ts`) locks a blocked TV's stripped token, offline too. The text-fit walk now covers the blocked card, its Licence page and About's TV ID (8/8 runs, screenshots looked at). Key lines in the plan and the checklist. Green: lint, typecheck, the whole `pnpm test` (21,352), text-fit 8/8. No TV code changed, so no `build:tv` this leg.

## Next: 94c5, then 94c6 and the PR
1. **94c5. The abuse watch**: RELAY.md, grep `94c5. The abuse watch`, and read the step plus its **"Map (leg 507 …)"** block under it (file:line for everything; read only those ranges). Key facts from the map:
   - The counter columns exist already (94c1), and the column pins list them. No main migration is needed for the counters. The time column is **`failedTryAt`**, not the plan's `failedCodeAt`.
   - `seatIn`'s `'full'` is at `apps/web/src/server/licence.ts:750`, inside its transaction.
   - The counters go after `refusalOf` (`claimTv`, 424), so a blocked TV's tries don't count.
   - The admin database gets its second migration (`WatchClosed` plus a GRANT to `lablo_admin_app`, and a `reverse.sql`). Pin the table and its grant in `apps/admin/test/database.admin.test.ts`.
   - The new `/watch` page goes into `test/guarded-exports.test.ts`'s page list, and its link goes on the home page.
2. **94c6** (grep `94c6. Legal text`): the legal lines, the admin walk (block/unblock, freeze, the watch with a closed flag), the checks, the production migrations before the merge (the main database has 94c1–94c3's; **the admin database gets 94c5's `WatchClosed`**), then the PR, armed as in CLAUDE.md. 42b and 81i go in it or right after.

## Open items for Omar (carry forward)
- **Waiting for Omar: the UX pass's 9 questions** (omar-checklist §2, top; none blocks anything before step 96).
- Still asked in §2: does the 55" Samsung replace the 32" for the relay's Samsung checks and the every-5th-leg smoke?
- New in §2: block and unblock a test TV of his own, once 94c is merged.
- Still open:
  - the admin desk: its optional Vercel values, a spare passkey, his "press these" list, and the three choices Claude made;
  - for the lawyer brief: a legal retention rule against erasing licences;
  - `LABLO_WEB_PRICES`, the Arabic `$US 24.99` display, the Samsung follow-up ticket;
  - step 42's 8 h soak and the 42a TV check;
  - native reviews of fr/es (now also `licence.blocked`, `licence.tvIdLine`, `lock.blockedTitle`, `settings.tvId`);
  - Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch.
- The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 508 is next.
- The LG's store-country luna call is still untried (the LG was unreachable). Try it when the PC is on the LG's network (results.md "The LG's store country").

## Gotchas (new this leg; also in memory)
- Text-fit: the walk's `textContent = …` injections leave Preact a stale node. A later state of the same box shows the injected text, and the walk stays green on the wrong line. Write the real line in too, and look at the screenshot.
