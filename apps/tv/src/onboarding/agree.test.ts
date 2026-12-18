import type { VNode } from 'preact';
import { signal } from '@preact/signals';
import type { TvTexts } from '@lablo/data';
import type { Intent } from '@lablo/platform-api';
import { LEGAL_DRAFT_MARK, LEGAL_FACTS } from '@lablo/protocol/legal-common';
import { englishKeys } from '@lablo/protocol/legal-key-en';
import { englishLegal } from '@lablo/protocol/legal-en';
import { ABROAD_VERSION, POLICY_VERSION, TERMS_VERSION } from '@lablo/protocol/legal-version';
import type { Language } from '@lablo/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { appI18n } from '../i18n';
import { LEGAL } from '../i18n/loaded';
import { AbroadNoView, AbroadView, AgreeView, PointView, PolicyView } from './AgreePage';
import type { AgreeButton, TermsHost } from './agree';
import { NO_TERMS_HOST, agreeButtons, agreeLines } from './agree';
import type { OnboardingOptions } from './onboarding-state';
import { createOnboarding } from './onboarding-state';
import type { SetupQuestion } from './questions';

// The agreement to the terms: what each button says, in what order the questions come, and the screens as drawn.

const english = LEGAL.en!;
afterEach(() => {
  LEGAL.en = english;
});

const AGREE: readonly Intent[] = ['RIGHT', 'OK'];
const settle = async (): Promise<void> => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

function setup(terms: Partial<TermsHost> = {}, options: { ask?: readonly SetupQuestion[]; closed?: boolean; language?: Language; weeks?: number } = {}) {
  const exitApp = vi.fn();
  const said: TvTexts[] = [];
  const answers: string[] = [];
  const host: TermsHost = { ...NO_TERMS_HOST, ...terms };
  const given: OnboardingOptions = {
    platform: { rootBackPolicy: () => 'exit-dialog', exitApp, textKey: () => null, onSoftKeyboard: () => () => undefined },
    loader: {
      start: () => {
        throw new Error('no source loads in these tests');
      },
    },
    now: () => 0,
    terms: host,
    ...(options.ask === undefined ? {} : { ask: options.ask }),
    ...(options.closed === true ? { closed: signal(true) } : {}),
    ...(options.weeks === undefined ? {} : { trial: { weeks: signal<number | null | undefined>(options.weeks), unknown: null } }),
    initial: { language: options.language ?? null },
    answer: (answer) => {
      if (answer.texts !== undefined) said.push(answer.texts);
      answers.push(Object.keys(answer).join());
    },
  };
  const ob = createOnboarding(given);
  const press = (...keys: Intent[]): void => void keys.map((k) => ob.nav.handle(k));
  const at = (): string => {
    const f = ob.nav.snapshot();
    return `${f.screen} · ${f.zone} ${f.index}`;
  };
  return { ob, exitApp, said, answers, press, at };
}

describe('the terms at a first start', () => {
  it('come before everything else, the focus on the first point; "I agree" keeps their version and the policy’s, and answers nothing else', async () => {
    const s = setup();
    s.press('OK');
    await settle();
    expect(s.at()).toBe('agree · points 0');
    // OK on a point agrees to nothing.
    s.press('OK');
    expect([s.at(), s.said]).toEqual(['agree · points 0', []]);
    for (let n = 1; n < 10; n++) {
      s.press('DOWN');
      expect(s.at()).toBe(`agree · points ${n}`);
    }
    s.press('DOWN');
    expect(s.at()).toBe('agree · actions 0');
    s.press('LEFT');
    expect(s.at()).toBe('agree · points 9');
    s.press(...AGREE);
    expect(s.said).toEqual([{ agreed: TERMS_VERSION, policy: POLICY_VERSION }]);
    expect(s.answers).toEqual(['language', 'texts']);
    expect(s.at()).toBe('choices · actions 0');
  });

  it('can be read whole, a section to a page, and Back or "Close" comes back to them', async () => {
    const s = setup();
    s.press('OK');
    await settle();
    s.press('RIGHT', 'DOWN', 'OK');
    expect(s.at()).toBe('about-doc · actions 1');
    expect([s.ob.agreement.docs.doc.value, s.ob.agreement.docs.page.value]).toEqual(['terms', 0]);
    s.press('OK');
    expect(s.ob.agreement.docs.page.value).toBe(1);
    s.press('BACK');
    expect(s.at()).toBe('agree · actions 1');
    s.press('OK', 'RIGHT', 'OK');
    expect([s.at(), s.said]).toEqual(['agree · actions 1', []]);
  });

  it('wait for their text in the language picked; with none nothing is shown to agree to, and the next press asks again', async () => {
    const asked: Array<{ language: Language; in(): void; out(): void }> = [];
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const s = setup({ load: (language) => new Promise((resolve, reject) => asked.push({ language, in: () => resolve(undefined), out: () => reject(new Error('gone')) })) });
    s.press('RIGHT', 'OK');
    await settle();
    expect([s.at(), asked.map((a) => a.language)]).toEqual(['language · languages 1', ['ar']]);
    asked[0]!.out();
    await settle();
    expect([s.at(), s.answers, warn.mock.calls.length]).toEqual(['language · languages 1', [], 1]);
    s.press('OK');
    await settle();
    asked[1]!.in();
    await settle();
    expect([s.at(), s.ob.language.value]).toEqual(['agree · points 0', 'ar']);
    warn.mockRestore();
  });

  it('aren’t asked again of a TV that agreed to them (its sources are all gone), nor shown where Lablo isn’t offered', async () => {
    const s = setup({ due: null });
    s.press('OK');
    await settle();
    expect(s.at()).toBe('choices · actions 0');
    const abroad = setup({ due: null, abroad: () => true });
    abroad.press('OK');
    await settle();
    expect(abroad.at()).toBe('abroad · actions 0');
    const closed = setup({}, { closed: true });
    closed.press('OK');
    await settle();
    expect(closed.at()).toBe('closed · actions 0');
  });
});

describe('may the data be kept in another country', () => {
  it('is asked after "I agree", where the TV’s country needs it; yes keeps its version and goes on', async () => {
    let asks = true;
    const s = setup({ abroad: () => asks }, { weeks: 6 });
    s.press('OK');
    await settle();
    s.press(...AGREE);
    expect(s.at()).toBe('abroad · actions 0');
    asks = false;
    s.press('OK');
    expect(s.said).toEqual([{ agreed: TERMS_VERSION, policy: POLICY_VERSION }, { abroad: ABROAD_VERSION }]);
    expect(s.at()).toBe('trial · actions 0');
  });

  it('"No" says why Lablo stops, keeps nothing and goes nowhere: "Back" asks again, "Exit" leaves', async () => {
    const s = setup({ abroad: () => true });
    s.press('OK');
    await settle();
    s.press(...AGREE, 'RIGHT', 'OK');
    expect(s.at()).toBe('abroad-no · actions 0');
    s.press('OK');
    expect(s.at()).toBe('abroad · actions 1');
    s.press('OK', 'RIGHT', 'OK');
    expect(s.exitApp).toHaveBeenCalledTimes(1);
    expect(s.said).toHaveLength(1);
    expect(s.ob.finished.value).toBe(false);
  });
});

describe('the terms asked alone, at the start of a TV that has its source', () => {
  it('one after the other, in order, then the end', () => {
    const s = setup({ due: 'first', abroad: () => true }, { ask: ['agree', 'abroad', 'trialId', 'choices'], weeks: 6 });
    expect(s.at()).toBe('agree · points 0');
    const seen: string[] = [];
    for (const keys of [AGREE, ['OK'], ['OK'], ['OK']] as const) {
      s.press(...keys);
      seen.push(s.at());
    }
    expect(seen).toEqual(['abroad · actions 0', 'trial · actions 0', 'choices · actions 0', 'choices · actions 0']);
    expect(s.ob.finished.value).toBe(true);
    expect(s.answers).toEqual(['texts', 'texts', 'trialId', 'choices']);
  });

  it('the country known only after they were counted still has its question, and then the next one', () => {
    const s = setup({ abroad: () => true }, { ask: ['agree', 'choices'] });
    s.press(...AGREE);
    expect(s.at()).toBe('abroad · actions 0');
    s.press('OK');
    expect(s.at()).toBe('choices · actions 0');
    const alone = setup({ abroad: () => true }, { ask: ['agree'] });
    alone.press(...AGREE);
    expect(alone.ob.finished.value).toBe(false);
    alone.press('OK');
    expect(alone.ob.finished.value).toBe(true);
  });

  it('a changed privacy policy is told, and "OK" keeps that it was; it can be read first', () => {
    const s = setup({ due: null }, { ask: ['policy'] });
    expect(s.at()).toBe('policy · actions 0');
    s.press('RIGHT', 'OK');
    expect([s.at(), s.ob.agreement.docs.doc.value]).toEqual(['about-doc · actions 1', 'privacy']);
    s.press('BACK', 'LEFT', 'OK');
    expect([s.said, s.ob.finished.value]).toEqual([[{ policy: POLICY_VERSION }], true]);
  });
});

describe('changed terms', () => {
  it('have the buttons that fit this TV', () => {
    const cases: ReadonlyArray<readonly [Parameters<typeof agreeButtons>, readonly AgreeButton[]]> = [
      [['first', false, false], ['agree', 'read']],
      [['first', true, true], ['agree', 'read']],
      [['changed', true, false], ['agree', 'old', 'read']],
      [['changed', false, false], ['agree', 'later', 'read']],
      [['changed', false, true], ['agree', 'later', 'read', 'before']],
      [['over', false, false], ['agree', 'read', 'exit']],
      [['over', false, true], ['agree', 'read', 'before', 'exit']],
      [['over', true, true], ['agree', 'old', 'read', 'before']],
    ];
    for (const [given, buttons] of cases) expect(agreeButtons(...given), given.join()).toEqual(buttons);
  });

  it('a licence may keep the old ones, and a TV without one may wait; neither is an agreement', () => {
    const kept = setup({ due: 'changed', licensed: true }, { ask: ['agree'] });
    kept.press('RIGHT', 'DOWN', 'OK');
    expect([kept.said, kept.ob.finished.value]).toEqual([[{ kept: TERMS_VERSION }], true]);
    const later = setup({ due: 'changed' }, { ask: ['agree'] });
    later.press('RIGHT', 'DOWN', 'OK');
    expect([later.said, later.ob.finished.value]).toEqual([[{ later: TERMS_VERSION }], true]);
    const yes = setup({ due: 'changed' }, { ask: ['agree', 'policy'] });
    yes.press(...AGREE);
    // The policy’s own change is told apart.
    expect([yes.said, yes.at()]).toEqual([[{ agreed: TERMS_VERSION }], 'policy · actions 0']);
  });

  it('once the days are over, a TV without a licence agrees or leaves', () => {
    const s = setup({ due: 'over' }, { ask: ['agree'] });
    s.press('RIGHT', 'DOWN', 'DOWN', 'OK');
    expect([s.exitApp.mock.calls.length, s.said, s.ob.finished.value]).toEqual([1, [], false]);
    s.press('UP', 'UP', 'OK');
    expect([s.said, s.ob.finished.value]).toEqual([[{ agreed: TERMS_VERSION }], true]);
  });

  it('say first what changed, and the old ones can be read while they are in the app', () => {
    LEGAL.en = {
      keys: (facts) => ({ ...englishKeys(facts), changed: { terms: ['We added a way to pay.', 'A law asks for it.'] } }),
      texts: (facts) => ({ ...englishLegal(facts), before: { title: 'Old terms', sections: [{ heading: 'One', paragraphs: ['Old words.'] }] } }),
    };
    expect(agreeLines('en', 'changed', null).map((line) => line.text).slice(0, 3)).toEqual(['We added a way to pay.', 'A law asks for it.', englishKeys(LEGAL_FACTS).points[0]]);
    expect(agreeLines('en', 'first', null)).toHaveLength(10);
    const s = setup({ due: 'changed' }, { ask: ['agree'] });
    expect(s.ob.nav.top.zone('points')).toMatchObject({ count: 12 });
    s.press('RIGHT', 'DOWN', 'DOWN', 'DOWN', 'OK');
    expect([s.at(), s.ob.agreement.docs.doc.value, s.ob.agreement.docs.pages('before')]).toEqual(['about-doc · actions 2', 'before', 1]);
  });
});

describe('as drawn', () => {
  type Props = Record<string, unknown> & { children?: unknown };
  const ITEM = { state: 'idle' as const, onHover: () => undefined, onPress: () => undefined };
  function walk(node: unknown, out: Props[] = []): Props[] {
    if (Array.isArray(node)) {
      for (const child of node) walk(child, out);
      return out;
    }
    if (node === null || typeof node !== 'object' || !('props' in node)) return out;
    const { type, props } = node as VNode;
    out.push(props as Props);
    if (typeof type === 'function' && (type.name === 'TwoButtons' || type.name === 'PageQr')) walk((type as (p: unknown) => unknown)(props), out);
    walk((props as Props).children, out);
    return out;
  }
  const byId = (props: Props[], id: string): Props | undefined => props.find((p) => p['data-testid'] === id || p['testId'] === id);
  const en = appI18n('en-US', { isolate: false });
  const ar = appI18n('ar-SA', { isolate: false });
  const draw = (due: 'first' | 'changed' | 'over', licensed: boolean, i18n = en): Props[] =>
    walk(AgreeView({ i18n, agreement: { due, licensed, buttons: agreeButtons(due, licensed, false), page: NO_TERMS_HOST.page }, action: () => ITEM, children: null }));

  it('"I agree" says what it means beside it: the terms, the age, the country', () => {
    const drawn = draw('first', false);
    expect(byId(drawn, 'onboarding-title')!.children).toBe('The terms of use in ten points');
    expect(byId(drawn, 'agree-declare')!.children).toBe('By pressing "I agree" you agree to the terms of use. You also say that you are of full age where you live, or that a parent or guardian agrees, and that you live in a country where Lablo is offered.');
    expect([byId(drawn, 'agree-agree')!['label'], byId(drawn, 'agree-read')!['label']]).toEqual(['I agree', 'Read everything']);
    expect(byId(drawn, 'agree-note')).toBeUndefined();
    expect(String(byId(drawn, 'about-draft')!.children)).toBe(LEGAL_DRAFT_MARK.en);
  });

  it('gives the page that prints, in the language on show, as a QR code and as an address', () => {
    expect(byId(draw('first', false), 'agree-qr')!['data-link']).toBe('https://lablo.net/terms?lang=en');
    const arabic = draw('first', false, ar);
    expect(byId(arabic, 'agree-qr')!['data-link']).toBe('https://lablo.net/terms?lang=ar');
    expect(byId(arabic, 'agree-scan')!.children).toContain('lablo.net/terms');
    expect(byId(arabic, 'agree-scan')!.children).not.toContain('https');
  });

  it('changed terms say what a no means here', () => {
    expect(byId(draw('changed', true), 'agree-note')!.children).toBe('You have a licence, so you may choose "Keep the old terms": nothing is taken from you.');
    expect(byId(draw('over', true), 'agree-note')!.children).toBe('You have a licence, so you may choose "Keep the old terms": nothing is taken from you.');
    expect(byId(draw('changed', false), 'agree-note')!.children).toBe('With "Not now", the old terms hold for 30 more days. After that, Lablo needs your agreement to go on.');
    expect(byId(draw('over', false), 'agree-note')!.children).toBe('The 30 days of the old terms are over. To go on, Lablo needs your agreement.');
    expect(byId(draw('changed', false), 'onboarding-title')!.children).toBe('The terms of use have changed');
  });

  it('a point has its number, its sentences and its lines; a line about the change has no number', () => {
    const point = walk(PointView({ i18n: en, point: { text: 'If you change your mind:', lines: ['Egypt: 14 days.'] }, number: 6, item: { ...ITEM, state: 'focused' } }));
    expect(point.map((p) => p.children).filter((c) => typeof c === 'string')).toEqual(['6', 'If you change your mind:', 'Egypt: 14 days.']);
    expect(point[0]!['class']).toBe('agree__point is-focused');
    expect(walk(PointView({ i18n: en, point: { text: 'New.', lines: [] }, number: 0, item: ITEM })).map((p) => p.children)).toContain('');
  });

  it('the question about the country, its "no" and the policy’s notice each have two buttons', () => {
    const buttons = (drawn: Props[]): unknown[] => ['action-0', 'action-1'].map((id) => byId(drawn, id)!['label']);
    expect(buttons(walk(AbroadView({ i18n: en, item: () => ITEM })))).toEqual(['Yes, keep it there', 'No']);
    expect(buttons(walk(AbroadNoView({ i18n: en, item: () => ITEM })))).toEqual(['Back', 'Exit']);
    expect(buttons(walk(PolicyView({ i18n: en, item: () => ITEM })))).toEqual(['OK', 'Read it']);
    LEGAL.en = { ...english, keys: (facts) => ({ ...englishKeys(facts), changed: { policy: ['Backups stay 90 days.'] } }) };
    expect(walk(PolicyView({ i18n: en, item: () => ITEM })).map((p) => p.children)).toContain('Backups stay 90 days.');
  });
});
