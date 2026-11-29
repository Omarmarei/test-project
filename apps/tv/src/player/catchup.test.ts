import type { CatalogItem, CatchupInfo, EpgProgramme } from '@lablo/core';
import { fixedZone } from '@lablo/core';
import { describe, expect, it } from 'vitest';
import type { LiveRow } from '../live/live-state';
import { HELD_PRESSES, JUMP_STEP_MS, SEEK_STEP_MS, archiveDays, archiveDaysLeft, archiveFrom, canWatchFromStart, catchupRequest, heldProgramme, inArchive, seekStep, startOverProgramme } from './catchup';

const MINUTE_MS = 60_000;
const DAY = 1440;
/** Now: 2026-11-05 12:00 UTC, in minutes. */
const NOW = Date.UTC(2026, 10, 5, 12) / MINUTE_MS;
const NOW_MS = NOW * MINUTE_MS;

function row(catchup: CatchupInfo | null, url = 'http://panel.test:8080/live/u/p/101.ts'): LiveRow {
  const item: CatalogItem = {
    key: 'x:s1:live:101',
    src: 's1',
    kind: 'live',
    name: 'Lablo Test 1',
    normName: '',
    group: '',
    url,
    logo: null,
    epgId: null,
    tvgName: null,
    matchName: null,
    chno: null,
    tvgShift: 0,
    catchup,
    radio: false,
    hints: null,
  };
  return { item, number: 1 };
}

const XC7: CatchupInfo = { mode: 'xc', days: 7, source: null };
/** A programme of `length` minutes that started `ago` minutes before now. */
const programme = (ago: number, length = 60) => ({ start: NOW - ago, end: NOW - ago + length, title: 'Evening News' });

describe('which programmes can be watched from the start (RELAY step 25a)', () => {
  it('a programme gone by within the archive days, up to the oldest minute the archive keeps', () => {
    expect(canWatchFromStart(row(XC7), programme(120), NOW_MS)).toBe(true);
    // Ended this minute.
    expect(canWatchFromStart(row(XC7), programme(60), NOW_MS)).toBe(true);
    // Started exactly seven days ago, and a minute before that.
    expect(canWatchFromStart(row(XC7), programme(7 * DAY), NOW_MS)).toBe(true);
    expect(canWatchFromStart(row(XC7), programme(7 * DAY + 1), NOW_MS)).toBe(false);
    expect(canWatchFromStart(row({ mode: 'xc', days: 1, source: null }), programme(DAY + 1), NOW_MS)).toBe(false);
  });

  it('one on air too, from its start (step 66b: start over), but not one to come', () => {
    // On air: it ends a minute from now (and a millisecond counts).
    expect(canWatchFromStart(row(XC7), programme(59), NOW_MS)).toBe(true);
    expect(canWatchFromStart(row(XC7), programme(60), NOW_MS - 1)).toBe(true);
    // Started a millisecond ago; starting now, or later, it hasn't begun.
    expect(canWatchFromStart(row(XC7), programme(0), NOW_MS + 1)).toBe(true);
    expect(canWatchFromStart(row(XC7), programme(0), NOW_MS)).toBe(false);
    expect(canWatchFromStart(row(XC7), programme(-30), NOW_MS)).toBe(false);
    // Not without catch-up on the channel.
    expect(canWatchFromStart(row(null), programme(30), NOW_MS)).toBe(false);
  });

  it('as far back as the guide reaches when the channel states no days', () => {
    expect(canWatchFromStart(row({ mode: 'xc', days: null, source: null }), programme(30 * DAY), NOW_MS)).toBe(true);
  });

  it('not on a channel without catch-up, with an unknown mode, or whose URL the mode cannot carry', () => {
    expect(canWatchFromStart(row(null), programme(120), NOW_MS)).toBe(false);
    expect(canWatchFromStart(row({ mode: 'ftp-archive', days: 3, source: null }), programme(120), NOW_MS)).toBe(false);
    expect(canWatchFromStart(row(XC7, 'http://cdn.example/ch/index.m3u8'), programme(120), NOW_MS)).toBe(false);
    // An M3U mode that can: `shift` on any URL.
    expect(canWatchFromStart(row({ mode: 'shift', days: 1, source: null }, 'http://cdn.example/ch/index.m3u8'), programme(120), NOW_MS)).toBe(true);
  });
});

describe('the programme the live info bar can start over (RELAY step 66c)', () => {
  it('is the programme on air, from its start, on a channel whose archive holds it', () => {
    expect(startOverProgramme(row(XC7), programme(30), NOW_MS)).toEqual({ start: NOW - 30, end: NOW + 30, title: 'Evening News' });
    // Only what the bar needs: the guide's other fields stay behind.
    const full: EpgProgramme = { ...programme(30), sub: 'Part 2', desc: 'About it', category: 'News', episode: '', flags: 0 };
    expect(startOverProgramme(row(XC7), full, NOW_MS)).toEqual({ start: NOW - 30, end: NOW + 30, title: 'Evening News' });
    // Its last millisecond on air, and its first one after its first minute began.
    expect(startOverProgramme(row(XC7), programme(60), NOW_MS - 1)).toEqual(programme(60));
    expect(startOverProgramme(row(XC7), programme(0), NOW_MS + 1)).toEqual(programme(0));
  });

  it('is none once it has ended, before it has begun, with no programme, without catch-up, or past the archive days', () => {
    // Ended this minute: the guide's now/next is behind, and a programme gone by is the guide's to offer.
    expect(startOverProgramme(row(XC7), programme(60), NOW_MS)).toBeNull();
    expect(startOverProgramme(row(XC7), programme(120), NOW_MS)).toBeNull();
    // Starting now, or later.
    expect(startOverProgramme(row(XC7), programme(0), NOW_MS)).toBeNull();
    expect(startOverProgramme(row(XC7), programme(-10), NOW_MS)).toBeNull();
    expect(startOverProgramme(row(XC7), null, NOW_MS)).toBeNull();
    expect(startOverProgramme(row(null), programme(30), NOW_MS)).toBeNull();
    expect(startOverProgramme(row(XC7, 'http://cdn.example/ch/index.m3u8'), programme(30), NOW_MS)).toBeNull();
    // An archive of no days keeps nothing that started before this minute.
    expect(startOverProgramme(row({ mode: 'xc', days: 0, source: null }), programme(30), NOW_MS)).toBeNull();
  });
});

describe('the programme a pause on live stands in (RELAY step 66d)', () => {
  it("is the now/next's programme on air at the pause time, on a channel with catch-up", () => {
    expect(heldProgramme(row(XC7), { now: programme(30), next: programme(-30) }, NOW_MS)).toEqual({ start: NOW - 30, end: NOW + 30, title: 'Evening News' });
    // Only what the player needs: the guide's other fields stay behind.
    const full: EpgProgramme = { ...programme(30), sub: 'Part 2', desc: 'About it', category: 'News', episode: '', flags: 0 };
    expect(heldProgramme(row(XC7), { now: full, next: null }, NOW_MS)).toEqual({ start: NOW - 30, end: NOW + 30, title: 'Evening News' });
    // The now/next hasn't moved on yet: the next one, from its first millisecond.
    const next = { ...programme(0, 45), title: 'Weather' };
    expect(heldProgramme(row(XC7), { now: programme(60), next }, NOW_MS)).toEqual({ start: NOW, end: NOW + 45, title: 'Weather' });
    // The now's last millisecond is still its own.
    expect(heldProgramme(row(XC7), { now: programme(60), next }, NOW_MS - 1)).toEqual({ start: NOW - 60, end: NOW, title: 'Evening News' });
  });

  it('is none without a now/next holding the time, or without catch-up', () => {
    expect(heldProgramme(row(XC7), { now: programme(120), next: programme(60) }, NOW_MS)).toBeNull();
    expect(heldProgramme(row(XC7), { now: programme(-10), next: programme(-70) }, NOW_MS)).toBeNull();
    expect(heldProgramme(row(XC7), { now: null, next: null }, NOW_MS)).toBeNull();
    expect(heldProgramme(row(XC7), undefined, NOW_MS)).toBeNull();
    expect(heldProgramme(row(null), { now: programme(30), next: null }, NOW_MS)).toBeNull();
    expect(heldProgramme(row(XC7, 'http://cdn.example/ch/index.m3u8'), { now: programme(30), next: null }, NOW_MS)).toBeNull();
  });
});

describe('a channel whose catch-up days are unknown (RELAY step 66f)', () => {
  const NO_DAYS: CatchupInfo = { mode: 'xc', days: null, source: null };

  it('starts over and holds the programme on air as a channel with days does, however long ago it began', () => {
    expect(archiveDays(row(NO_DAYS))).toBe(Infinity);
    expect(startOverProgramme(row(NO_DAYS), programme(30), NOW_MS)).toEqual({ start: NOW - 30, end: NOW + 30, title: 'Evening News' });
    expect(heldProgramme(row(NO_DAYS), { now: programme(30), next: null }, NOW_MS)).toEqual({ start: NOW - 30, end: NOW + 30, title: 'Evening News' });
    // A film that began five hours ago: the provider's answer decides (a refusal from live goes live with the player's hint).
    expect(startOverProgramme(row(NO_DAYS), programme(300, 360), NOW_MS)).toEqual({ start: NOW - 300, end: NOW + 60, title: 'Evening News' });
    // Still nothing to come, or ended.
    expect(startOverProgramme(row(NO_DAYS), programme(-10), NOW_MS)).toBeNull();
    expect(startOverProgramme(row(NO_DAYS), programme(60), NOW_MS)).toBeNull();
  });
});

describe("a programme's catch-up request (RELAY step 25a)", () => {
  it("plays the programme's shown times from the archive, in the panel's zone and the account's formats", () => {
    const p = programme(120, 90);
    expect(catchupRequest(row(XC7), p, { outputFormats: ['m3u8'], zone: fixedZone(180) }, NOW_MS)).toEqual({
      key: 'x:s1:live:101',
      src: 's1',
      mode: 'catchup',
      candidates: [{ url: 'http://panel.test:8080/timeshift/u/p/90/2026-11-05:13-00/101.m3u8', container: 'hls' }],
    });
    // Without the source's facts (not read yet): UTC, both forms.
    expect(catchupRequest(row(XC7), p, undefined, NOW_MS)!.candidates).toEqual([
      { url: 'http://panel.test:8080/timeshift/u/p/90/2026-11-05:10-00/101.ts', container: 'ts' },
      { url: 'http://panel.test:8080/timeshift/u/p/90/2026-11-05:10-00/101.m3u8', container: 'hls' },
    ]);
    // An M3U mode with now in its URL.
    const shift = catchupRequest(row({ mode: 'shift', days: 1, source: null }, 'http://cdn.example/ch/index.m3u8'), p, undefined, NOW_MS)!;
    expect(shift.candidates).toEqual([{ url: `http://cdn.example/ch/index.m3u8?utc=${p.start * 60}&lutc=${NOW * 60}`, container: 'hls' }]);
  });

  it("says a radio channel's archive has no picture (step 37b)", () => {
    const radio = row(XC7);
    const request = catchupRequest({ item: { ...radio.item, radio: true }, number: 1 }, programme(120, 90), undefined, NOW_MS)!;
    expect(request.hints).toEqual({ audioOnly: true });
    expect(request.mode).toBe('catchup');
    expect(request.candidates).toEqual(catchupRequest(radio, programme(120, 90), undefined, NOW_MS)!.candidates);
    expect(Object.keys(catchupRequest(radio, programme(120, 90), undefined, NOW_MS)!)).not.toContain('hints');
  });

  it("asks for a programme on air from its start to its end, ahead of now (step 66b: the archive serves what has aired)", () => {
    const onAir = programme(30, 90);
    expect(catchupRequest(row(XC7), onAir, undefined, NOW_MS)!.candidates[0]).toEqual({ url: 'http://panel.test:8080/timeshift/u/p/90/2026-11-05:11-30/101.ts', container: 'ts' });
    // An M3U `default` source: its end is the programme's, an hour from now.
    const source = 'http://panel.test:8080/catchup/u/p/101.ts?start={utc}&end={utcend}';
    const m3u = catchupRequest(row({ mode: 'default', days: 1, source }), onAir, undefined, NOW_MS)!;
    expect(m3u.candidates[0]!.url).toBe(`http://panel.test:8080/catchup/u/p/101.ts?start=${onAir.start * 60}&end=${onAir.end * 60}`);
  });

  it("is null when the channel's URL can't carry one", () => {
    expect(catchupRequest(row(null), programme(120), undefined, NOW_MS)).toBeNull();
    expect(catchupRequest(row(XC7, 'http://cdn.example/ch/index.m3u8'), programme(120), { outputFormats: null, zone: fixedZone(0) }, NOW_MS)).toBeNull();
  });
});

describe("a channel's archive, as the guide marks it (RELAY step 25c)", () => {
  it('holds the stated days, every day the guide reaches when none are stated, and none without a usable URL', () => {
    expect(archiveDays(row(XC7))).toBe(7);
    expect(archiveDays(row({ mode: 'shift', days: 1.5, source: null }))).toBe(1.5);
    expect(archiveDays(row({ mode: 'xc', days: null, source: null }))).toBe(Infinity);
    expect(archiveDays(row(null))).toBeNull();
    expect(archiveDays(row({ mode: 'ftp-archive', days: 3, source: null }))).toBeNull();
    expect(archiveDays(row(XC7, 'http://cdn.example/ch/index.m3u8'))).toBeNull();
  });

  it('starts at the first whole minute the archive keeps', () => {
    expect(archiveFrom(7, NOW_MS)).toBe(NOW - 7 * DAY);
    // Half a minute on: a programme that started at the minute before is half a minute too old.
    expect(archiveFrom(7, NOW_MS + 30_000)).toBe(NOW - 7 * DAY + 1);
    expect(archiveFrom(0.5, NOW_MS)).toBe(NOW - DAY / 2);
    expect(archiveFrom(Infinity, NOW_MS)).toBe(-Infinity);
  });

  it('holds a programme that has started, at its first minute or later, as canWatchFromStart (step 66b: on air too)', () => {
    const from = archiveFrom(7, NOW_MS);
    for (const [ago, length] of [
      [120, 60],
      [60, 60],
      [59, 60],
      [1, 60],
      [0, 60],
      [-30, 60],
      [7 * DAY, 60],
      [7 * DAY + 1, 60],
      [7 * DAY + 1, 2],
    ] as const) {
      const p = programme(ago, length);
      expect(inArchive(from, p, NOW_MS), `${ago} ${length}`).toBe(canWatchFromStart(row(XC7), p, NOW_MS));
    }
    expect(inArchive(from, programme(120), NOW_MS)).toBe(true);
    expect(inArchive(from, programme(7 * DAY + 1), NOW_MS)).toBe(false);
    expect(inArchive(from, programme(59), NOW_MS)).toBe(true);
    expect(inArchive(from, programme(0), NOW_MS)).toBe(false);
    expect(inArchive(-Infinity, programme(300 * DAY), NOW_MS)).toBe(true);
  });

  it('counts the local calendar days left before a programme leaves the archive', () => {
    const local = (d: number, h: number, m = 0): number => new Date(2026, 10, d, h, m).getTime();
    const at = (ms: number) => ({ start: Math.floor(ms / MINUTE_MS) });
    const now = local(5, 20, 17);
    // It leaves at 21:00 today, at 19:00 tomorrow, and at 01:00 the day after tomorrow.
    expect(archiveDaysLeft(1, at(local(4, 21)), now)).toBe(0);
    expect(archiveDaysLeft(1, at(local(5, 19)), now)).toBe(1);
    expect(archiveDaysLeft(7, at(local(5, 19)), now)).toBe(7);
    expect(archiveDaysLeft(2, at(local(5, 1)), now)).toBe(2);
    expect(archiveDaysLeft(1, at(local(5, 1)), now)).toBe(1);
    // Left already (the guide never asks then): no fewer than none.
    expect(archiveDaysLeft(1, at(local(3, 19)), now)).toBe(0);
    expect(archiveDaysLeft(Infinity, at(local(5, 19)), now)).toBeNull();
  });

  it('counts whole days across a change of daylight saving time', () => {
    // 2026-03-29 and 2026-10-25 change the clocks in Europe, 2026-03-08 and 2026-11-01 in North America.
    for (const [month, day] of [
      [2, 29],
      [9, 25],
      [2, 8],
      [10, 1],
    ] as const) {
      const now = new Date(2026, month, day - 2, 12).getTime();
      const start = Math.floor(new Date(2026, month, day - 3, 23, 30).getTime() / MINUTE_MS);
      // Seven days of archive from 23:30 three days before the change: it leaves about 23:30 four days after it.
      const leaves = new Date(start * MINUTE_MS + 7 * 86_400_000);
      const want = Math.round((Date.UTC(leaves.getFullYear(), leaves.getMonth(), leaves.getDate()) - Date.UTC(2026, month, day - 2)) / 86_400_000);
      expect(archiveDaysLeft(7, { start }, now)).toBe(want);
      expect(Number.isInteger(want)).toBe(true);
    }
  });
});

describe("a seek by URL: the programme from a later start, in each mode (RELAY step 25d)", () => {
  /** A 90-minute programme two hours ago, played from 25 minutes in. */
  const p = programme(120, 90);
  const from = (p.start + 25) * MINUTE_MS;
  const url = (info: CatchupInfo, stream: string): string => catchupRequest(row(info, stream), p, undefined, NOW_MS, from)!.candidates[0]!.url;
  const start = from / 1000;
  const end = p.end * 60;

  it("asks each mode for the new start, to the programme's end", () => {
    // Xtream: the minutes left, from 10:25 (UTC here).
    expect(catchupRequest(row(XC7), p, { outputFormats: null, zone: fixedZone(180) }, NOW_MS, from)!.candidates.map((c) => c.url)).toEqual([
      'http://panel.test:8080/timeshift/u/p/65/2026-11-05:13-25/101.ts',
      'http://panel.test:8080/timeshift/u/p/65/2026-11-05:13-25/101.m3u8',
    ]);
    expect(url({ mode: 'default', days: 3, source: 'http://cdn.example/arc/{utc}-{utcend}.ts' }, 'http://cdn.example/ch/102.ts')).toBe(`http://cdn.example/arc/${start}-${end}.ts`);
    expect(url({ mode: 'append', days: 3, source: '?start={utc}&dur={duration}' }, 'http://cdn.example/ch/103.ts')).toBe(`http://cdn.example/ch/103.ts?start=${start}&dur=${end - start}`);
    expect(url({ mode: 'shift', days: 1, source: null }, 'http://cdn.example/ch/105.ts')).toBe(`http://cdn.example/ch/105.ts?utc=${start}&lutc=${NOW * 60}`);
    expect(url({ mode: 'flussonic', days: 2, source: null }, 'http://cdn.example/ch106/index.m3u8')).toBe(`http://cdn.example/ch106/index-${start}-${end - start}.m3u8`);
    expect(url({ mode: 'flussonic', days: 2, source: null }, 'http://cdn.example/ch106/mpegts')).toBe(`http://cdn.example/ch106/timeshift_abs-${start}.ts`);
    // No start given: the programme's own.
    expect(catchupRequest(row({ mode: 'shift', days: 1, source: null }, 'http://cdn.example/ch/105.ts'), p, undefined, NOW_MS)!.candidates[0]!.url).toBe(`http://cdn.example/ch/105.ts?utc=${p.start * 60}&lutc=${NOW * 60}`);
  });

  it('moves a minute per LEFT or RIGHT and five per FF or RW, five and ten once a key is held', () => {
    expect([SEEK_STEP_MS, JUMP_STEP_MS, HELD_PRESSES]).toEqual([60_000, 300_000, 8]);
    expect([0, HELD_PRESSES - 1, HELD_PRESSES, 40].map((n) => seekStep('step', n))).toEqual([60_000, 60_000, 300_000, 300_000]);
    expect([0, HELD_PRESSES - 1, HELD_PRESSES, 40].map((n) => seekStep('jump', n))).toEqual([300_000, 300_000, 600_000, 600_000]);
  });
});
