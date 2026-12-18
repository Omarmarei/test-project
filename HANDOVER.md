# Lablo IPTV: relay leg 674, Android (RELAY Phase 29): PR #98's notice, then 101a
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work there, never in the main checkout.

## State
- **PR #98 is open and armed** (100c: the Android proof shell, `pnpm android:dns`, the Lab's spikes, ADR-020; head `1ac75cc4`, 20 checks, `--private-after --deploy-status --health-url`). It carries every commit since main's `f2fe7a49`: the 100a, 100b and 100d ticks, leg 672's shell, and leg 673's `1ac75cc4`. The repo is **public** until the watcher merges it and makes it private. This handover's commit is local only: don't push it until #98 has merged.
- **Leg 673 finished 100c** (ticked in RELAY.md, with the six items' results; details in `docs/spikes/results.md`, "Android: the shell's probe", and `docs/adr/ADR-020-android-shell.md`). Local gates were green: lint, typecheck, 25,359 unit tests, `build:tv`, and 12 of 12 mutants of the DNS guard killed.
- Omar asked in leg 673's tab how Claude Duet could help. Answered in chat (a morning brief of his checklist's open questions; watching vendor and lawyer emails; run it on the account the relay doesn't use). No action for the relay.

## Do now
1. **When PR #98's notice arrives:**
   - **Merged:** `git -C "<wt>" fetch` and `git -C "<wt>" merge origin/main` (main has the merge commit; the branch has this handover). Live check: `/v1/health` is 200 and Vercel is green on the merge commit; nothing user-facing changed. Then add "PR #98 merged (`<sha>`)" to 100c's note and a progress-log row, and commit.
   - **Failed:** read the failed job's log and fix. Then run the secrets scan (range form), flip the repo public, push, and run `RELAY pr` again with `--min-checks 20`.
2. **101a, the build** (RELAY: grep `101a. The build`; PLAN-3 line 84): `android` in `tools/build`: the target, the CSS and syntax gates at Chromium 66, content policy, foreign markers, budgets, `appIdFor`, and `pnpm build:android`. Ask an Explore agent where `tools/build` lists `tizen` and `webos` (file paths and line ranges), then read only those.
   - **From 100c for 101a:** the Android page needs `<meta name="viewport" content="width=1920">` (the webOS page lacks it; the Lab ran 981 px wide). Store builds keep WebView's default mixed-content mode (never allow); the proof's `MIXED_CONTENT_ALWAYS_ALLOW` is for lab and test copies only (ADR-020, decision 3). The shell loads the bundle from `app/src/main/assets/web/` (gitignored and lint-ignored).
   - Until #98 merges, 101a stays uncommitted.

## For Omar, still open (nothing blocks 101a)
- `omar-checklist.md` §2, Android item, point 3: the look (A/B/C); unanswered at 102e → A. Point 7 (room on D:) went unanswered, so (b) was taken: the phone emulator runs only in CI (101b). D-U-N-S waits for the register number.
- TVs: wait for him to say they are on. Vercel's firewall rule. Cloudflare Workers Paid when a store publishes; Neon Launch before the beta. Prices in the panel, and `PAYMENTWALL_TEST_UNTIL`, before a test sale. Mutation scope question (leg 637) unanswered. Older items: `next-670.md` beside this file.
