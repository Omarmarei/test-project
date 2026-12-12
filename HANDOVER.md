# Lablo IPTV: relay leg 504 opening prompt (written 2026-12-12 by leg 503)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- No PR open. On top of leg 502's handover (`b4c64aa2`): `2295c2f3` (1 progress row archived), **`0e619a72` 94c3a**, and this handover's commit, all pushed. 94c is **one PR for the whole group** (94c1–94c6), so no PR until 94c's last part.
- `git -C "<wt>" status` clean apart from gitignored paths (`artifacts/mutate94c3a.py` and its `-out/` are gitignored).

## What leg 503 did
- **94c3a done** (RELAY.md: grep `94c3a. Block and freeze`; its "Built in leg 503" bullets say what and where). In short: `refusalOf(client, tvIdHash | null, householdId?)` in `apps/web/src/server/licence.ts` decides; every TV route refuses with 403 `blocked` before its first write; a blocked check is `locked` + `blocked: true`; `codeCover` takes a required `blocked` set; paid-then-refused writes a `PaymentIssue` (column **`store`**, not the plan's `platform`). 20/20 mutants killed. Lint, typecheck, `pnpm test`, `test:web` 672, `build:tv` green. **`test:admin` was not run** (no admin code changed; the migration gained `PaymentIssue` and a grant): run it first in 94c3b.

## Next step: 94c3b (block and freeze in the panel)
- `RELAY.md`: grep `94c3b. Block and freeze in the panel` and read to the line before `94c4` (about 8 lines; it now includes a "From 94c3a" line: the erase clears `PaymentIssue`'s `householdId`/`tvIdHash` with a count in `EraseCounts`, and the pages list payment issues). Also the rules block above 94c1 (the **second** `Rules for every part`, about 11 lines: 94b's `guardedAction('write', …)` inside `audited(…)`, preview counts checked by the `do`).
- Files: `apps/admin/src/app/tv/[tvIdHash]/page.tsx` (TV page), the household page beside it, `apps/web/admin/desk.ts` (`householdDesk` ~line 280 already reads `blockedAt`), `apps/web/admin/compliance.ts` (the erase; it must refuse while `frozenAt` is set, plan 94c1's review line). Ask an Explore agent for how 94b's write actions (a seat removal or refund) are built and tested, file paths and line ranges only.
- `lablo_admin`'s grants are in: `UPDATE("blockedAt")` on `Trial`, `UPDATE("frozenAt")` on `Household`, `UPDATE("householdId","tvIdHash")` on `PaymentIssue`.
- Then 94c4 (the TV's store country + the blocked screen), 94c5, 94c6, then 94c's PR (Neon migration before the merge, CLAUDE.md DoD item 3), with 42b and 81i in it or right after.

## Open items for Omar (carry forward)
- **Waiting for Omar: the UX pass's 9 questions** (omar-checklist §2, top; none blocks anything before step 96).
- Still asked in §2: does the 55" Samsung replace the 32" for the relay's Samsung checks and the every-5th-leg smoke.
- The LG's store-country luna call is untried; 94c4 tries it again.
- Still open: the admin desk's optional Vercel values, a spare passkey, his "press these" list, the three choices Claude made; a legal retention rule against erasing licences (lawyer brief); `LABLO_WEB_PRICES`, the Arabic `$US 24.99` display, the Samsung follow-up ticket, step 42's 8 h soak and the 42a TV check, native reviews of fr/es, Paymentwall's reply. At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs capped at 700; leg 504 is next.

## Gotchas
- main.js own code is 492.6 of 500 KB (tizen, unchanged by 94c3a): 94c4's TV-side blocked screen and store country must stay small there (a lazy file if it grows).
- Memory `iptv-web-backend-gotchas.md` "Leg 503": a new table's touch list, snapshot before setup writes, the frozen-schema fixture.
