import type { VNode } from 'preact';
import { isolateText } from '@lablo/core';
import { describe, expect, it } from 'vitest';
import { appI18n, loadLanguage } from '../i18n';
import { TimeLeftView } from './PlayerScreen';

/**
 * The time left under a movie's seek bar (RELAY step 92a): "1:23:45 left · Ends at 10:41 PM",
 * the time left and the end moving on as the movie plays or rests, none without a length, and
 * each time isolated inside an Arabic sentence.
 */

type Props = Record<string, unknown> & { children?: unknown };

const textOf = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || typeof node !== 'object' || !('props' in node)) return '';
  return textOf(((node as VNode).props as Props).children);
};

const en = appI18n('en-US', { isolate: false });
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
/** 9:17:15 PM, in the machine's own zone (as `i18n.time` reads it). */
const NOW = new Date(2026, 11, 11, 21, 17, 15).getTime();
/** A 90-minute movie, 6:15 in. */
const LENGTH = 90 * MINUTE;
const AT = 6 * MINUTE + 15 * SECOND;

const line = (lengthMs: number | null, atMs: number, now = NOW, i18n = en) => TimeLeftView({ i18n, lengthMs, atMs, now });

describe('the time left under the seek bar (RELAY step 92a)', () => {
  it('says the time left and when the movie ends', () => {
    const root = line(LENGTH, AT)!;
    expect(root.type).toBe('p');
    expect(root.props as Props).toMatchObject({ class: 'player__left', 'data-testid': 'player-left', 'data-left': 5025, 'data-end': new Date(2026, 11, 11, 22, 41).getTime() });
    expect(textOf(root)).toBe('1:23:45 left · Ends at 10:41 PM');
  });

  it('counts down as it plays, the end staying put; at rest the end moves on', () => {
    // A second later, a second further in.
    expect(textOf(line(LENGTH, AT + SECOND, NOW + SECOND))).toBe('1:23:44 left · Ends at 10:41 PM');
    // Paused: the time left holds, the end goes later with the clock.
    expect(textOf(line(LENGTH, AT, NOW + 2 * MINUTE))).toBe('1:23:45 left · Ends at 10:43 PM');
  });

  it('adds up with the times either side of the bar, counting whole seconds as they do', () => {
    // A length of 10:00.7 shows "10:00"; half a second in shows "0:00" watched: 10:00 left.
    expect(textOf(line(10 * MINUTE + 700, 500))).toMatch(/^10:00 left/);
    // 9:59.9 in shows "9:59" watched: one second left.
    expect(textOf(line(10 * MINUTE + 700, 10 * MINUTE - 100))).toMatch(/^0:01 left/);
    // Under an hour: minutes and seconds.
    expect(textOf(line(45 * MINUTE, 32 * MINUTE + 30 * SECOND))).toMatch(/^12:30 left/);
  });

  it('holds at nothing left past the end, and counts the whole length before the start', () => {
    // Two minutes past it (a stream longer than its panel said): it ends now, not two minutes ago.
    expect(line(LENGTH, LENGTH + 2 * MINUTE)!.props as Props).toMatchObject({ 'data-left': 0 });
    expect(textOf(line(LENGTH, LENGTH + 2 * MINUTE))).toBe('0:00 left · Ends at 9:17 PM');
    expect(textOf(line(2 * HOUR, -5 * SECOND))).toBe('2:00:00 left · Ends at 11:17 PM');
  });

  it('shows nothing while the length is unknown', () => {
    expect(line(null, AT)).toBeNull();
    expect(line(0, AT)).toBeNull();
  });

  it('reads in each language, each time isolated in Arabic', async () => {
    // French and Spanish read English until their files have loaded.
    expect(await loadLanguage('fr')).toBe('fr');
    expect(await loadLanguage('es')).toBe('es');
    expect(textOf(line(LENGTH, AT, NOW, appI18n('fr-CA', { isolate: false })))).toBe('Reste 1:23:45 · Fin à 22 h 41');
    expect(textOf(line(LENGTH, AT, NOW, appI18n('es-US', { isolate: false })))).toMatch(/^Quedan 1:23:45 · Termina: /);
    const ar = appI18n('ar-SA');
    const left = ar.duration(5025);
    const end = ar.time(new Date(NOW + LENGTH - AT));
    // Each time in its own isolate, with the marks the old engines need (memory: FSI/PDI alone do nothing on Chromium 68).
    expect(left).toBe('1:23:45');
    expect(textOf(line(LENGTH, AT, NOW, ar))).toBe(`المتبقي ${isolateText(left, 'rtl')} · ينتهي في ${isolateText(end, 'rtl')}`);
  });
});
