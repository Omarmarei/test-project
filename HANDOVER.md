# Lablo IPTV: relay leg 629 opening prompt (written 2026-12-15 by leg 628)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`). `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`.
- Branch: `relay/iptv-20261101-214120`. Repo `Omarmarei/test-project` (private now).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- **No PR is open.** PR #55 (96u) is merged and live (`471eefa9`), and `origin/main` is merged into the branch.
- The worktree is clean. 96v is committed but not pushed: `22423a73` (data), `0dd93df1` (app and e2e), `919b905e` (the PIN before a new kids profile's allow-list, and the sync spec), plus docs commits.
- `<rd>/96v.patch` is older than these commits: ignore it.

## Next: finish 96v (`RELAY.md`, grep "96v": "Left, in order")
1. **The mutant list, then the run.** `<rd>/mutants-96u.py` is the latest script and has the helpers (`unit`, `e2e`, the controls). Where 96v's behaviour is:
   - `packages/data/src/viewers.ts`: `asKind` and `add`'s `kind`; tests `viewers.test.ts`.
   - `packages/data/src/query-service.ts`: `addViewer` and `held`; tests `query-kids.test.ts`.
   - `apps/tv/src/startup/who.ts`: `add`, `send`, `tiles`; tests `who.test.ts`, and e2e `who` "adds a profile from".
   - `apps/tv/src/startup/viewers-page.ts`: `makeKids`, `read`'s `made` (`ask`), `kidsRow`, `close`; tests `viewers-page.test.ts`, `viewers-view.test.ts`, and e2e `viewers-page` "adds a kids profile in one go".
   - `apps/tv/src/startup/name-form.ts`.
   - `apps/tv/src/settings/parental-page.ts`: `parentalRows`, `read(back)`, the zone's `visible`. `ParentalPage.tsx`: the window. Tests `parental-page.test.ts`, `parental-view.test.ts`.
2. `pnpm verify:engines --self-test`. `dist/` is older than `919b905e`, so run `pnpm build:tv` first.
3. `docs/architecture.md` "Built in step 96v", then the whole `pnpm test` (it last ran before `919b905e`; after that only `apps/tv/src/startup` did).
4. The PR: secrets scan, flip public, `gh pr create`, then arm it with `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`.
5. While CI runs, 96w (`RELAY.md`, just under 96v; spec `docs/design/ux-pass.md`, grep "### F5" and "### F6"), uncommitted. Then 96x to 96z.

## What leg 628 checked, and what it didn't
- Green: typecheck, lint, `build:tv`. e2e: `viewers-page` (again after `919b905e`), `who` (three times over), `parental-settings`, `parental-phone`, `parental-first-pin`, `parental-login`, `kids`, `text-fit`, `who-switch`, and the 81g4 test of `sync-tvs-api`.
- I looked at the en and ar screenshots of the picker, the name form, the allow-list and Profiles, and at two of Parental control. I did not look at fr and es.
- Not run: the mutants, `verify:engines`, the rest of `sync-tvs-api`, any TV.

## Decisions made in 96v (not asked; tell Omar when it ships)
- "+ Add" on the picker asks the PIN whenever the home has a PIN and a kids profile, even with "Ask the PIN for adult profiles" off, and right after an adult's own restart. The query worker checks it too.
- Choosing what a new kids profile can watch asks the PIN, unless it was set in the same go. Leg 627 had it ask nothing; the automated security review of the commit flagged that, and it was right: a kids profile starts with no PIN, so a child in a parent's open session could have kept the access.
- With Larger text, Parental control shows five of its six rows and scrolls, with no arrow saying there is more (Player's page does the same).

## Sizes (Tizen, built before `919b905e`)
- main.js 489.7 of 500 KB; startup.js 31.6 of 200. From leg 627's build: settings.js 193.1 of 200 KB (past about 195 KB, plan a split), the query worker 149.1 of 150 KB (96w needs room there if it adds anything to it).

## Omar's press-these-keys (still to give him)
- **(96v, once its PR is merged)** `pnpm dev`, a home with one profile and no PIN:
  1. Settings › Parental control › "Kids profile": it opens Profiles on "Add a kids profile". OK, type a name, Save, the source's login, a new PIN twice. "What they can watch" opens: OK on a group, Back. The row says "Kids · 1 group allowed".
  2. Back: the app starts again and the tiles show the kids profile.
  3. On the tiles, the last one is "+ Add": OK asks the PIN, then a name; the new tile has the focus.
- **(96u, 96t, 96s)** `git -C <wt> show 80fa280c:HANDOVER.md`, section "Omar's press-these-keys".

## Checks for Omar (TV)
- W1 and W9 on both TVs: a catch-up channel's live timeline (OK/LEFT/RIGHT, the key strip above the bar), and "behind live"/"Go live" at the live end in Arabic.

## Open items for Omar
- UX pass questions 1-9 are open (§2); legs build option (a), and L6 follows its default (the prayer tile only on Arabic or Gulf TVs). F2's two questions are built as the spec answers them: the switch on Parental control, and Back stays on the tiles.
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; 94a's setup (his first sign-in on joudy.lablo.net).
- `LABLO_ALERT_NTFY_URL`: whether the admin Vercel project has it was not checked.
- Native reviews (step 46) in ar/fr/es: the full list is in `git -C <wt> show 80fa280c:HANDOVER.md`, "Open items for Omar" (96v's seven keys are in it).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
- He asked on 2026-12-15 how many legs remain; the answer then was about 15 to 18, and 6 features he isn't needed for (96u to 96z; 96u is done).
