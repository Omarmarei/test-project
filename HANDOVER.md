# Lablo IPTV: relay leg 507 opening prompt (written 2026-12-12 by leg 506)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- No PR open. On top of leg 505's handover (`0f1c4a2c`): `aa260b3a` (2 progress rows archived), `4fc59f20` (**94c4 part 2**: blocked card, TV ID, store country), `32c3db74` (**94c4 part 3**: the e2e), `331659a2` (plan notes), and this handover's commit. 94c is **one PR for the whole group** (94c1–94c6): nothing is pushed until 94c's last part.
- `git -C "<wt>" status` clean apart from gitignored paths (`artifacts/506/` holds logs).

## What leg 506 did
- 94c4 items 1-5 and most of 6: RELAY.md, grep `Parts 2 and 3, leg 506` and read it plus the "Left for 94c4" line under it (about 4 lines). Green: lint, typecheck, the whole `pnpm test` (21,350), `build:tv` (main.js tizen 493.1 of 500 KB), the touched e2e (`licence-lock`, `about`, `licence-no-trial`: 17/17).

## Next: finish 94c4, then 94c5
1. **The old build** (a): a unit test with a fixture copy of tag `v1`'s token schema (`git -C "<wt>" show v1:packages/protocol/src/licence.ts`, the token part only) proving a `locked` token with `blocked: true` still parses and reads locked on a v1 TV (find whether v1's zod object strips the unknown key or refuses it; a refusal means v1 keeps its old token: say so in the plan).
2. **Text-fit** (b): the blocked lock card and the blocked Licence page in en/ar/fr/es at Larger text (memory `iptv-text-fit-check`); the longest line is French `licence.blocked`.
3. **"Press these keys"** (c): lines for the blocked screen and the TV ID (desktop: `pnpm dev`, the stand-in can't be driven by hand, so say what a real block in the admin panel shows); put them under 94c4 in RELAY.md and in omar-checklist §2's "press these" list. Then tick 94c4, a progress row.
4. Then 94c5 (RELAY.md, grep `94c5. The abuse watch`), 94c6, 94c's PR (Neon migrations before the merge, both databases), with 42b and 81i in it or right after.

## Open items for Omar (carry forward)
- **Waiting for Omar: the UX pass's 9 questions** (omar-checklist §2, top; none blocks anything before step 96).
- Still asked in §2: does the 55" Samsung replace the 32" for the relay's Samsung checks and the every-5th-leg smoke.
- Still open: the admin desk's optional Vercel values, a spare passkey, his "press these" list, the three choices Claude made; a legal retention rule against erasing licences (lawyer brief); `LABLO_WEB_PRICES`, the Arabic `$US 24.99` display, the Samsung follow-up ticket, step 42's 8 h soak and the 42a TV check, native reviews of fr/es (now also `licence.blocked`, `licence.tvIdLine`, `lock.blockedTitle`, `settings.tvId`), Paymentwall's reply. At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs capped at 700; leg 507 is next.
- The LG's store-country luna call is still untried (the PC was on 192.168.4.x, LG unreachable): 1.1 sends none from webOS; try it when the PC is on the LG's network (results.md "The LG's store country").

## Gotchas (new this leg)
- A licence.js word read anywhere else fails `en-licence.test` ("read by licence.js alone"): About's label lives in en-settings as `settings.tvId`.
- eslint `prefer-const` flags `let x; … x = v` even when a closure reads `x` first: hold test values in an object (`held.id`).
