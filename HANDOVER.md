# Lablo IPTV: relay leg 633 opening prompt (leg 632, 2026-12-15)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. No open PR, nothing uncommitted, the repo private. Local commits from `9024f5b9` (96w) on are not pushed.

## Done in leg 632 (96w, partial)
- `0382bea5`: `e2e/who-intro.spec.ts` (seven tests, en and ar) in part `e2e 2/4`, `e2e/play-steps.ts`, and the intro's step in the engine walks. `80e4b6a2`: the code walk has none, because "Not now" on a store build skips the intro.
- Green: the whole `pnpm test`, typecheck, lint, `build:tv`, e2e who-intro and tips, `verify:engines` (all six walks). The self-test's 31 seeds were caught in the run before the code-walk fix; it was not run again after it.
- The intro was looked at in both languages: fine. "Me"'s circle shows "1", as the header does.

## Next: finish 96w (RELAY.md lines 1296–1308, "Left, in order")
1. `e2e/start-throttled.spec.ts`: `--project throttled --no-deps` (changed in `9024f5b9`, never run).
2. e2e text-fit; `sync-tvs-api` (e2e:web).
3. The mutants: `<rd>/mutants-96w.py` (63 listed, originals checked, none run; it needs `mutants-96v.py` beside it). Add these checks to `e2e/who-intro.spec.ts` first:
   - G3: the rename dialog's hint contains `viewers.me`.
   - H4: after "Not now", a second setup with "Allow" meets the lock at once, with no intro (seen in leg 632).
   - H9, H10: main's `channels` and `progress` seeded with `sources: []` and `tipsShown: []`, then "+ Add" and a start as the new one: no Recent channels and no Continue watching on Home; as "Me", both. Models: `e2e/who.spec.ts` lines 41 (`played`) and 113–126 (`recentOnHome`).
   - H11: `live-who` shows right after "+ Add" and that start, and not after "Me"'s.
   - Not in the list: startup.js not loaded must still reach the live screen (route at `who.spec.ts` line 241).
4. architecture.md "Built in step 96w".
5. The PR (CLAUDE.md "Definition of done" item 2), then 96x, 96y, 96z.

Query worker: 149.4 of 150 KB.

Omar's open items and press-these-keys: `git show 82309e78:HANDOVER.md`. Keys for 96w (`pnpm dev`): `?intro=on` and set up a source, "Start watching" → the intro; Settings › Profiles › a profile › Picture. He can still answer "B" for Microsoft's pictures (MIT, github.com/microsoft/fluentui-emoji, commit `1ffb34c7`).
