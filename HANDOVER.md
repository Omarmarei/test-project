# Lablo IPTV: relay leg 506 opening prompt (written 2026-12-12 by leg 505)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- No PR open. On top of leg 504's handover (`824032a8`): `66134233` (1 progress row archived), `fc097860` (**94c3b ticked**: 13/13 mutants, `test:web` 673, `build:admin` + `e2e:admin` 5), **`58527116` 94c4 part 1** (the data layer), and this handover's commit. 94c is **one PR for the whole group** (94c1–94c6): nothing is pushed until 94c's last part.
- `git -C "<wt>" status` clean apart from gitignored paths (`artifacts/505/` holds logs, `artifacts/mutate94c3b.py` the runner).

## What leg 505 did
- **94c3b done:** the mutant list and its run are under 94c3b in RELAY.md (grep `The 94c3b mutant list`).
- **94c4 part 1 (partial):** RELAY.md: grep `Part 1, leg 505` and read it plus the "Left for the next leg" list under it (about 12 lines). In short: `LicenceLockReason` has `'blocked'` (holds offline past the grace); a 403 `{error:'blocked'}` is failure `'blocked'`, the check then runs at once; `LicenceResult.tvId?` (the TV ID label) from the new subpath `@lablo/protocol/tv-id`. Green: lint, typecheck, the whole `pnpm test` (its one failure, `test/licence-worker-bundle.test.ts` pinning the new `tvId`, fixed and rerun alone: 5/5).

## Next: finish 94c4, in the list's order
1. Main's `LicenceView.tvId`, the lock hint and `env.d.ts` (tiny: main.js own code is 492.6 of 500 KB on tizen).
2. The lock card (blocked title and line with the TV ID; only Check now and Settings/Who; `screen.update` for the zone count), the Licence page (hide Buy, voucher and join while blocked; a TV ID line), About's TV ID, the voucher's `blocked` notice.
3. Words en/ar/fr/es; the store country (Platform `storeCountry`, Samsung reader, try the LG's luna call, the check sends it).
4. Unit tests, the built-bundle e2e (blocked screen, still blocked offline, a later trial plays), text-fit, screenshots, the "press these keys" lines. Then 94c5, 94c6, 94c's PR (Neon migration before the merge), with 42b and 81i in it or right after.

## Open items for Omar (carry forward)
- **Waiting for Omar: the UX pass's 9 questions** (omar-checklist §2, top; none blocks anything before step 96).
- Still asked in §2: does the 55" Samsung replace the 32" for the relay's Samsung checks and the every-5th-leg smoke.
- Still open: the admin desk's optional Vercel values, a spare passkey, his "press these" list, the three choices Claude made; a legal retention rule against erasing licences (lawyer brief); `LABLO_WEB_PRICES`, the Arabic `$US 24.99` display, the Samsung follow-up ticket, step 42's 8 h soak and the 42a TV check, native reviews of fr/es, Paymentwall's reply. At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs capped at 700; leg 506 is next.

## Gotchas (new this leg)
- The lock card's zones are fixed at `nav.push` (`lock-card.ts`): a reason that turns `blocked` while the card is open needs `screen.update({ ...ACTIONS[0], count })`, and `onSelect` must map the index through the current action list.
- licence-service.test's fake asks `respond()` twice a request: use its `inTurn(...)` (memory `iptv-data-layer-test-gotchas`, leg 505).
