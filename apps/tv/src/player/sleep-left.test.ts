import type { VNode } from 'preact';
import { describe, expect, it } from 'vitest';
import { appI18n, loadLanguage } from '../i18n';
import { SleepLeftView } from './PlayerScreen';

/**
 * The sleep timer on the info bar's head (RELAY step 96n3, W5): "Stops in 42 min" while it runs,
 * before the clock, its whole minutes from the bar's clock (at its last minute tick) rounded down,
 * at least 1; nothing while it is off or once its time has passed.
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
const NOW = new Date(2026, 11, 14, 21, 17, 15).getTime();

const chip = (left: number | null, i18n = en, now = NOW) => SleepLeftView({ i18n, timer: left === null ? null : { minutes: 60, until: now + left }, now });

describe('the sleep timer on the info bar (RELAY step 96n3, W5)', () => {
  it("says the whole minutes from the bar's clock, rounded down, while it runs; 1 in its last minute", () => {
    const root = chip(41 * MINUTE + 50 * SECOND)!;
    expect(root.type).toBe('span');
    expect(root.props as Props).toMatchObject({ class: 'player__sleep', 'data-testid': 'player-sleep', 'data-until': NOW + 41 * MINUTE + 50 * SECOND });
    expect(textOf(root)).toBe('Stops in 41 min');
    expect(textOf(chip(42 * MINUTE))).toBe('Stops in 42 min');
    expect(textOf(chip(MINUTE + SECOND))).toBe('Stops in 1 min');
    expect(textOf(chip(MINUTE))).toBe('Stops in 1 min');
    expect(textOf(chip(59 * SECOND))).toBe('Stops in 1 min');
    expect(textOf(chip(SECOND))).toBe('Stops in 1 min');
  });

  it('reads what was set when it was just set: the clock is at its last minute tick, up to a minute behind', () => {
    // Set to 30 minutes 20 seconds after the clock's tick: 30 minutes 20 seconds from the clock, "30" (rounded up it read 31).
    expect(textOf(chip(30 * MINUTE + 20 * SECOND))).toBe('Stops in 30 min');
    expect(textOf(chip(30 * MINUTE + 59 * SECOND))).toBe('Stops in 30 min');
    // Set to two hours: "2 h 0 min", not "2 h 1 min".
    expect(textOf(chip(120 * MINUTE + 40 * SECOND))).toBe('Stops in 2 h 0 min');
  });

  it('counts hours past the hour', () => {
    expect(textOf(chip(80 * MINUTE))).toBe('Stops in 1 h 20 min');
    expect(textOf(chip(120 * MINUTE))).toBe('Stops in 2 h 0 min');
  });

  it('shows nothing while it is off, or once its time has passed', () => {
    expect(chip(null)).toBeNull();
    expect(chip(0)).toBeNull();
    expect(chip(-SECOND)).toBeNull();
  });

  it('reads in each language', async () => {
    expect(await loadLanguage('fr')).toBe('fr');
    expect(await loadLanguage('es')).toBe('es');
    // French's units follow a no-break space.
    const plain = (text: string) => text.split(String.fromCharCode(160)).join(' ');
    expect(plain(textOf(chip(42 * MINUTE, appI18n('fr-CA', { isolate: false }))))).toBe('Arrêt dans 42 min');
    expect(plain(textOf(chip(80 * MINUTE, appI18n('es-US', { isolate: false }))))).toBe('Se apaga en 1 h 20 min');
    const ar = appI18n('ar-SA');
    expect(textOf(chip(42 * MINUTE, ar))).toBe(ar.t('player.sleepLeft', { time: ar.t('movie.minutes', { m: ar.number(42) }) }));
    expect(textOf(chip(42 * MINUTE, ar))).toMatch(/^يتوقف بعد /);
  });
});
