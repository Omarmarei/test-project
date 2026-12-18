import type { VNode } from 'preact';
import { MARK } from '@lablo/protocol/mark';
import { describe, expect, it } from 'vitest';
import { CHOOSE_LANGUAGE, LANGUAGE_NAMES } from '../i18n';
import { LanguageView, StepDots } from './OnboardingApp';
import { LANGUAGES, SETUP_STEPS, setupStep } from './onboarding-state';

// RELAY step 84a2: onboarding's first screen draws each offered language's own title, the TV's
// language first, from main's table: no catalog is read for it.

type Props = Record<string, unknown> & { children?: unknown };

function walk(node: unknown, out: VNode[] = []): VNode[] {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, out);
    return out;
  }
  if (node === null || typeof node !== 'object' || !('props' in node)) return out;
  const v = node as VNode;
  out.push(v);
  walk((v.props as Props).children, out);
  return out;
}
const props = (v: VNode): Props => v.props as Props;
const titles = (root: VNode): VNode[] => walk(root).filter((v) => String(props(v)['data-testid'] ?? '').indexOf('choose-') === 0);
const buttons = (root: VNode): VNode[] => walk(root).filter((v) => String(props(v).testId ?? '').indexOf('language-') === 0);
const ITEM = { state: 'idle' as const, onHover: () => undefined, onPress: () => undefined };

describe('the language screen as drawn (RELAY step 84a2)', () => {
  it("draws the offered languages' own titles, the TV's first, each in its language and direction", () => {
    const root = LanguageView({ offered: LANGUAGES, tv: 'ar', item: () => ITEM });
    const drawn = titles(root);
    expect(drawn.map((v) => props(v)['data-testid'])).toEqual(['choose-ar', 'choose-en', 'choose-fr', 'choose-es']);
    expect(drawn.map((v) => props(v).children)).toEqual([CHOOSE_LANGUAGE.ar, CHOOSE_LANGUAGE.en, CHOOSE_LANGUAGE.fr, CHOOSE_LANGUAGE.es]);
    expect(drawn.map((v) => [props(v).lang, props(v).dir, props(v).translate])).toEqual([
      ['ar', 'rtl', false],
      ['en', 'ltr', false],
      ['fr', 'ltr', false],
      ['es', 'ltr', false],
    ]);
    const second = 'onboarding__title onboarding__title--second';
    expect(drawn.map((v) => props(v).class)).toEqual(['onboarding__title', second, second, second]);
    // The buttons keep the screen's order, whatever the TV's language.
    expect(buttons(root).map((v) => [props(v).testId, props(v).label, props(v).lang])).toEqual([
      ['language-en', LANGUAGE_NAMES.en, 'en'],
      ['language-ar', LANGUAGE_NAMES.ar, 'ar'],
      ['language-fr', LANGUAGE_NAMES.fr, 'fr'],
      ['language-es', LANGUAGE_NAMES.es, 'es'],
    ]);
  });

  it('draws a test list of three, with a French TV first, and the buttons bound to their places', () => {
    const asked: number[] = [];
    const root = LanguageView({
      offered: ['en', 'ar', 'fr'],
      tv: 'fr',
      item: (index) => {
        asked.push(index);
        return { ...ITEM, state: index === 2 ? ('focused' as const) : ('idle' as const) };
      },
    });
    expect(titles(root).map((v) => [props(v)['data-testid'], props(v).children, props(v).dir])).toEqual([
      ['choose-fr', CHOOSE_LANGUAGE.fr, 'ltr'],
      ['choose-en', CHOOSE_LANGUAGE.en, 'ltr'],
      ['choose-ar', CHOOSE_LANGUAGE.ar, 'rtl'],
    ]);
    expect(buttons(root).map((v) => [props(v).label, props(v).state])).toEqual([
      [LANGUAGE_NAMES.en, 'idle'],
      [LANGUAGE_NAMES.ar, 'idle'],
      [LANGUAGE_NAMES.fr, 'focused'],
    ]);
    expect(asked).toEqual([0, 1, 2]);
  });

  it("starts with the screen's first language when the TV's isn't offered", () => {
    const root = LanguageView({ offered: ['en', 'ar', 'fr'], tv: 'es', item: () => ITEM });
    expect(titles(root).map((v) => props(v)['data-testid'])).toEqual(['choose-en', 'choose-ar', 'choose-fr']);
  });
});

/** A function component's drawing (BrandMark has no hooks). */
function expand(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(expand);
  if (node === null || typeof node !== 'object' || !('props' in node)) return node;
  const v = node as VNode;
  if (typeof v.type === 'function') return expand((v.type as (p: unknown) => unknown)(v.props));
  return { ...v, props: { ...(v.props as Props), children: expand((v.props as Props).children) } };
}

describe('where setup is (RELAY step 96g4, S7)', () => {
  it('puts the mark and the Latin "Lablo" over the language screen\'s titles, left to right, untranslated', () => {
    const drawn = walk(expand(LanguageView({ offered: LANGUAGES, tv: 'ar', item: () => ITEM })));
    const testIds = drawn.map((v) => props(v)['data-testid']).filter((id) => id !== undefined);
    // The mark first, before the first title.
    expect(testIds.slice(0, 2)).toEqual(['onboarding-mark', 'choose-ar']);
    const mark = drawn.find((v) => props(v)['data-testid'] === 'onboarding-mark')!;
    expect([props(mark).dir, props(mark).translate]).toEqual(['ltr', false]);
    const inside = walk(mark);
    expect(inside.map((v) => v.type)).toEqual(['div', 'svg', 'rect', 'path', 'circle', 'span']);
    expect(inside.find((v) => v.type === 'span')!.props).toMatchObject({ children: 'Lablo' });
    // protocol's shapes, drawn as they are (the website draws the same ones).
    const svg = inside.find((v) => v.type === 'svg')!;
    expect(props(svg)).toMatchObject({ viewBox: `0 0 ${MARK.size} ${MARK.size}`, 'aria-hidden': 'true' });
    expect(props(inside.find((v) => v.type === 'rect')!)).toMatchObject({ ...MARK.screen, 'stroke-width': MARK.stroke });
    expect(props(inside.find((v) => v.type === 'path')!)).toMatchObject({ d: MARK.stand });
    expect(props(inside.find((v) => v.type === 'circle')!)).toMatchObject({ ...MARK.dot, class: 'onboarding__mark-dot' });
  });

  it('counts every setup screen as one of six steps: the form, loading, the phone and the backup code as "source"', () => {
    expect(SETUP_STEPS).toBe(6);
    const steps = ['language', 'agree', 'about-doc', 'abroad', 'abroad-no', 'used', 'looking', 'trial', 'choices', 'source', 'form', 'loading', 'pair', 'restore-code', 'done'].map(setupStep);
    expect(steps).toEqual([1, 2, 2, 2, 2, 3, 3, 4, 4, 5, 5, 5, 5, 5, 6]);
  });

  it('draws six dots, hidden from a screen reader, with the current step filled and the ones before it done', () => {
    for (let step = 1; step <= SETUP_STEPS; step++) {
      const root = StepDots({ step });
      expect(props(root)).toMatchObject({ 'data-testid': 'step-dots', 'data-step': step, 'aria-hidden': 'true' });
      const dots = walk(props(root).children);
      expect(dots).toHaveLength(SETUP_STEPS);
      const classes = dots.map((v) => props(v).class);
      expect(classes.filter((c) => c === 'onboarding__dot is-current')).toHaveLength(1);
      expect(classes.indexOf('onboarding__dot is-current')).toBe(step - 1);
      expect(classes.slice(0, step - 1).every((c) => c === 'onboarding__dot is-done')).toBe(true);
      expect(classes.slice(step).every((c) => c === 'onboarding__dot')).toBe(true);
    }
  });
});
