# Lablo IPTV: relay leg 707, PR #129 (step 103b3) open, then 103c (Player, portrait)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #128 (103b2) merged** as `3278162d` (after one re-run of `web 2/2`: a Docker pull failed at container start); live check done (health 200, both Vercel green, repo private, repo watch nothing new).
- **PR #129 (step 103b3, tablets: the Live tab in two panes) is armed** at `43864c5e` with `--min-checks 24`. Body: `<rd>/pr-103b3.md`. The repo is public while its CI runs; the watcher makes it private after the merge.
- Local, not pushed: this handover commit (HANDOVER.md). Push it with the next PR.

## When PR #129's notice arrives
- **Merged:** fetch, merge `origin/main`, live check (health, Vercel statuses on the merge commit, `python -I "<rd>/repo_watch.py"`), a Merged line under 103b3 in RELAY.md, a progress row, and **tick the parent `103b. Tabs and Live`** (all of 103b0–103b3 done).
- **Failed:** `gh run view --job <id> --log-failed` (while the run is in progress, `gh api repos/Omarmarei/test-project/actions/jobs/<id>` shows the failed step; a "Initialize containers" Docker pull failure is infra: `gh run rerun <run> --failed` once the run completes). Likely code spots: `e2e/touch-live.touch.ts` (new "fit" tests, 4 languages x 3 sizes), `android-emulator (phone 36)`. Fix on the PR head with `<rd>/fix-on-head.sh` (the handover commit sits on top), then scan, flip, push, arm with the same command.

## Next: 103c. Player, portrait (RELAY.md: grep `103c.`; read 103b2's/103b3's "Left for later" notes above it)
Likely needs a split into sub-steps first (one PR each), as 103a2 and 103b were. Today a tap on a channel opens the TV's 1920x1080 player (`touchLiveShown` hands every non-live screen back to the TV's drawing).

## For Omar (nothing blocks)
- Unchanged: `next-670.md` and `Lablo-docs/omar-checklist.md` §2 (the look question, §2 Android 3).
