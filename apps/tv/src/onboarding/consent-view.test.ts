import type { VNode } from 'preact';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../i18n';
import { AR } from '../i18n/ar';
import { COUNSEL_PENDING } from '../i18n/counsel';
import { ENGLISH } from '../i18n/english';
import { ES } from '../i18n/es';
import { FR } from '../i18n/fr';
import { ConsentView } from './OnboardingApp';

// RELAY step 96y (S5): the consent to the TV's ID in plain words, with what "Not now" costs on its button.

const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });
const ITEM = { state: 'idle' as const, onHover: () => undefined, onPress: () => undefined };

type Props = Record<string, unknown> & { children?: unknown };
function walk(node: unknown, out: Props[] = []): Props[] {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, out);
    return out;
  }
  if (node === null || typeof node !== 'object' || !('props' in node)) return out;
  out.push((node as VNode).props as Props);
  walk(((node as VNode).props as Props).children, out);
  return out;
}
const draw = (trial: number | null, i18n = en): Props[] => walk(ConsentView({ i18n, trial, item: () => ITEM }));
const use = (props: Props[]): unknown => props.find((p) => p['data-testid'] === 'consent-use')!.children;
const label = (props: Props[], id: string): unknown => props.find((p) => p.testId === id)!.label;

describe('the consent screen as drawn (step 96y)', () => {
  it('with a trial at stake: its weeks, the backup, and "Not now (no free trial)"', () => {
    const drawn = draw(6);
    expect(use(drawn)).toBe('It starts your 6-week free trial and keeps an encrypted backup of your channels and favourites.');
    expect([label(drawn, 'action-0'), label(drawn, 'action-1')]).toEqual(['Allow', 'Not now (no free trial)']);
    expect(use(draw(6, ar))).toContain('لمدة 6 أسابيع');
    // A trial under a week: no number, the cost all the same.
    expect(use(draw(0))).toBe('It starts your free trial and keeps an encrypted backup of your channels and favourites.');
    expect(label(draw(0), 'action-1')).toBe('Not now (no free trial)');
  });

  it('with none at stake: the backup alone, the plain "Not now", and no word of a trial', () => {
    const drawn = draw(null);
    expect(use(drawn)).toBe('It keeps an encrypted backup of your channels and favourites.');
    expect(label(drawn, 'action-1')).toBe('Not now');
    expect(JSON.stringify(drawn.map((p) => [p.children, p.label]))).not.toMatch(/trial/i);
  });

  it('says what is made of the ID, and has one note, where the privacy policy is, after the buttons', () => {
    const texts = draw(null).map((p) => p.children);
    expect(texts).toContain("Lablo makes a number from the TV's ID and sends that number, not the ID.");
    const notes = draw(6).filter((p) => String(p.class ?? '').indexOf('onboarding__note') === 0);
    expect(notes.map((p) => p['data-testid'])).toEqual(['consent-policy']);
  });
});

describe('the words that wait for counsel (step 96y)', () => {
  it('are keys of every catalog, each once', () => {
    expect(new Set(COUNSEL_PENDING).size).toBe(COUNSEL_PENDING.length);
    for (const [name, catalog] of Object.entries({ ENGLISH, AR, FR, ES })) for (const key of COUNSEL_PENDING) expect((catalog as Record<string, string>)[key], `${name} ${key}`).toBeTruthy();
  });
});
