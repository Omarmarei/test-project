# Lablo IPTV: relay leg 623 opening prompt (written 2026-12-15 by leg 622)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`). `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`.
- Branch: `relay/iptv-20261101-214120`. Repo `Omarmarei/test-project`.
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- **PR #54 (96t, the simpler Prayer times page) is open and armed** at `e9b2a0a2`; the repo is public until the watcher merges it. `python "C:/Users/Omarm/.claude/skills/relay/relay.py" pr --run iptv-20261101-214120` shows its state (in CI when this was written).
- One local commit is not pushed: this handover (`HANDOVER.md`). The tree is clean.
- PR #53 (96s) is merged, live and ticked.

## Next
1. **When the notice for PR #54 comes:**
   - Merged: `git -C <wt> fetch`, merge `origin/main` into the branch, check that the repo is private, Vercel's status on the merge commit is green and https://lablo.net/v1/health answers 200. It changes only the TV app, so there is nothing else to see live. Then tick 96t in `RELAY.md` (line 1243, grep `96t`), with a progress row.
   - Failed: read the failed job's log, fix it alone, scan, flip public, push, arm again with `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`.
2. **96u: a PIN for adult profiles** (F2). The spec: `docs/design/ux-pass.md`, grep `### F2` (about 16 lines: the change, every path to guard, the tests). Until PR #54 is merged, keep the work uncommitted. Code to read first:
   - `packages/data/src/query-service.ts` 410-420 and 1400-1430 (`setViewer` and its answers); `packages/data/src/parental.ts`; `packages/data/src/sync-sections.ts`, grep `parental`.
   - `apps/tv/src/startup/who.ts` (about 200 lines; Back at 110, the stored viewer's shortcut at 145) and `who.test.ts`; `e2e/who.spec.ts`, grep "startup.js".
   - **Room first:** the query worker is at 149.7 of 150 KB and F2 adds `startAs` and the `adults` register to it. Find room before building (memory `iptv-settings-sources-gotchas.md`, "Where code lives is a budget question"). settings.js has 7.7 KB left, main.js 10.7 KB.
   - F2 changes who can open an adult profile, so list every path into an adult session (the spec's "Cons to guard against") and give each one a guard and a test. Split the step in the plan if it doesn't fit one leg: data and worker first, then the picker, then the switch row and the header.
3. Then 96v (a kids profile in one flow, F1 and F4).

## Sizes (Tizen, with 96t)
- main.js 489.3 of 500 KB; settings.js 192.3 of 200 KB (past about 195 KB, plan a split, as search.js in 96r0); cities.js 114.3; the query worker 149.7 of 150 KB.

## The 3 riskiest changes in PR #54
- "Alert for all prayers" overwrites the five prayers' alerts in one press. From "Mixed", OK gives Notice for all; a pause or mute length set on one prayer is lost once all are put on Off or Notice.
- The calculation method, Asr and the far-north rule are one level deeper, and the far-north rule is hidden for cities under 48 degrees unless one is stored.
- The rows' order changed, so a remote habit (DOWN n times) lands on another row.

## Omar's press-these-keys (still to give him)
- **(96t)** `pnpm dev`, open `?country=SA`, then Settings › "Prayer times":
  1. With no city: OK on the city's row lists eight Saudi cities before anything is typed; DOWN and OK pick one.
  2. "Alert for all prayers": RIGHT to Notice, and each prayer's line ends with "Notice". Open Isha, put its alert on Pause, Back: the row says "Mixed".
  3. "Calculation": RIGHT on the method moves the times in the line above.
- **(96s)** `git -C <wt> show d3ce0fdd:HANDOVER.md`, section "Omar's press-these-keys"; it also lists where 96o to 96r2's are.

## Checks for Omar (TV)
- W1 and W9 on both TVs: a catch-up channel's live timeline (OK/LEFT/RIGHT, the key strip above the bar), and "behind live"/"Go live" at the live end in Arabic.

## Open items for Omar
- UX pass questions 1-9 are open (§2); legs build option (a), and L6 follows its default (the prayer tile only on Arabic or Gulf TVs). F2 has two open questions of its own in `ux-pass.md` (where the switch lives, what Back does): build the spec's answer.
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; 94a's setup (his first sign-in on joudy.lablo.net).
- `LABLO_ALERT_NTFY_URL`: whether the admin Vercel project has it was not checked.
- Native reviews (step 46) in ar/fr/es: the list in `git -C <wt> show 10a1c3b7:HANDOVER.md` ("Native reviews"), leg 620's rewordings (French `helpers.openRemote` and `groups.intro`, Spanish `groups.intro` and `viewers.intro`), and 96t's eight new keys (`prayer.calc`, `calcHint`, `alert.mixed`, `alertOff`, `alertAll`, `alertAllHint`, `hijriAdjust.none`, `enabledHint.noCity`).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
