import { signal } from '@preact/signals';
import type { BackupRestoreResult } from '@lablo/data';
import type { Intent, KeyLike, PickedFile, RootBackPolicy, TextKey } from '@lablo/platform-api';
import { POLICY_VERSION, TERMS_VERSION } from '@lablo/protocol/legal-version';
import type { Catalog, EditableLike } from '@lablo/ui';
import { OK_CLICK_WINDOW_MS } from '@lablo/ui';
import { describe, expect, it, vi } from 'vitest';
import type { Navigator } from '@lablo/ui';
import type { Refusal } from '../gate/gate-state';
import type { MessageKey } from '../i18n';
import { createLanguages } from '../i18n';
import { ENGLISH } from '../i18n/english';
import type { Pairing } from '../pairing/pair-state';
import type { Parental, ParentalEngine } from '../parental/parental';
import { PIN_SCREEN, createParental } from '../parental/parental';
import type { FieldId, SourceDraft } from './form';
import type { FakeLoaderOptions, LoadResult, SourceLoader } from './loader';
import { LoadError, createFakeLoader } from './loader';
import type { OnboardingAnswer, OnboardingOptions } from './onboarding-state';
import { DONE_SET_PIN, DONE_START, LANGUAGES, SOURCE_TYPES, TRIAL_WAIT_MS, createOnboarding, fieldDomId, offeredLanguage, pickedDraft, pickedName, setupStep, titleLanguages } from './onboarding-state';

const TEXT_KEYS: Record<number, TextKey> = { 13: 'done', 27: 'close', 38: 'up', 40: 'down' };

class FakeInput implements EditableLike {
  focused = false;
  focus(): void {
    this.focused = true;
  }
  blur(): void {
    this.focused = false;
  }
}

function setup(
  options: {
    rootBack?: RootBackPolicy;
    loader?: FakeLoaderOptions;
    answer?: OnboardingOptions['answer'];
    initial?: OnboardingOptions['initial'];
    refusal?: OnboardingOptions['refusal'];
    pairing?: OnboardingOptions['pairing'];
    pad?: OnboardingOptions['pad'];
    offered?: OnboardingOptions['offered'];
    catalogs?: OnboardingOptions['catalogs'];
    trial?: OnboardingOptions['trial'];
    ask?: OnboardingOptions['ask'];
    closed?: OnboardingOptions['closed'];
    lookBack?: OnboardingOptions['lookBack'];
    terms?: OnboardingOptions['terms'];
    touch?: OnboardingOptions['platform']['touch'];
  } = {},
) {
  const exitApp = vi.fn();
  const timers: Array<() => void> = [];
  const waits: { run: () => void; ms: number; stopped: boolean }[] = [];
  let clock = 0;
  const inputs = new Map<string, FakeInput>();
  const fake = createFakeLoader({ ...options.loader, setTimeout: (run) => timers.push(run) });
  /** Each load the loader was asked for. */
  let starts = 0;
  /** The drafts the loader was given, in order. */
  const drafts: SourceDraft[] = [];
  const ob = createOnboarding({
    platform: {
      rootBackPolicy: () => options.rootBack ?? 'exit-dialog',
      exitApp,
      textKey: (event: KeyLike) => TEXT_KEYS[event.keyCode] ?? null,
      onSoftKeyboard: () => () => undefined,
      touch: options.touch,
    },
    loader: {
      start: (draft, onProgress) => {
        starts += 1;
        drafts.push(draft);
        return fake.start(draft, onProgress);
      },
    },
    find: (id) => {
      let input = inputs.get(id);
      if (input === undefined) inputs.set(id, (input = new FakeInput()));
      return input;
    },
    now: () => clock,
    answer: options.answer,
    initial: options.initial,
    refusal: options.refusal,
    pairing: options.pairing,
    pad: options.pad,
    offered: options.offered,
    catalogs: options.catalogs,
    trial: options.trial,
    ask: options.ask,
    closed: options.closed,
    terms: options.terms,
    lookBack: options.lookBack,
    later: (run, ms) => {
      const wait = { run, ms, stopped: false };
      waits.push(wait);
      return () => {
        wait.stopped = true;
      };
    },
  });
  const at = (): string => {
    const f = ob.nav.snapshot();
    return `${f.screen} · ${f.zone} ${f.index}`;
  };
  const press = (...keys: Intent[]) => keys.map((k) => ob.nav.handle(k));
  /** Runs the loader's pending steps, in order (each may queue the next). */
  const flush = async (): Promise<void> => {
    while (timers.length > 0) timers.shift()!();
    // Let the loader's promise settle.
    for (let i = 0; i < 3; i++) await Promise.resolve();
  };
  const later = (ms: number): void => {
    clock += ms;
  };
  /** Types into a field the way the remote does: OK, the text, then Enter. */
  const type = (id: FieldId, text: string): void => {
    press('OK');
    expect(ob.editor.editing.value).toBe(fieldDomId(id));
    ob.setValue(id, text);
    ob.editor.field(fieldDomId(id)).onEditInput();
    const event = { keyCode: 13, preventDefault: vi.fn(), stopPropagation: vi.fn() };
    ob.editor.field(fieldDomId(id)).onEditKey(event);
    expect(event.preventDefault).toHaveBeenCalled();
  };
  return { ob, exitApp, at, press, flush, later, type, inputs, waits, drafts, starts: () => starts };
}

/** "I agree", from the first key point. */
const AGREE: readonly Intent[] = ['RIGHT', 'OK'];

/** Language → the terms → your choices → source → the form, by keys. */
function toForm(s: ReturnType<typeof setup>, type: 'xtream' | 'm3u' = 'xtream'): void {
  s.press('OK', ...AGREE, 'OK');
  if (type === 'm3u') s.press('DOWN');
  s.press('OK');
}

describe('onboarding by remote (RELAY step 13a)', () => {
  it('walks from the language to the form, one screen per OK', () => {
    const s = setup();
    expect(s.at()).toBe('language · languages 0');
    expect(LANGUAGES).toEqual(['en', 'ar', 'fr', 'es']);
    s.press('RIGHT');
    expect(s.at()).toBe('language · languages 1');
    s.press('OK');
    expect(s.ob.language.value).toBe('ar');
    expect(s.at()).toBe('agree · points 0');
    s.press(...AGREE);
    expect(s.at()).toBe('choices · actions 0');
    s.press('OK');
    expect(s.at()).toBe('source · types 0');
    expect(SOURCE_TYPES).toEqual(['xtream', 'm3u']);
    s.press('DOWN', 'OK');
    expect(s.ob.type.value).toBe('m3u');
    expect(s.at()).toBe('form · fields 0');
    expect(s.ob.nav.top.zone('fields')).toMatchObject({ count: 3 });
  });

  it('Back goes one screen back, keeping each screen\'s focus and the answers', () => {
    const s = setup();
    s.press('RIGHT', 'OK', ...AGREE, 'UP', 'OK', 'DOWN', 'OK', 'DOWN', 'OK');
    expect(s.at()).toBe('form · fields 0');
    s.ob.nav.back();
    expect(s.at()).toBe('source · types 1');
    s.ob.nav.back();
    expect(s.at()).toBe('choices · actions 0');
    expect(s.ob.choices.reports.value).toBe(true);
    s.ob.nav.back();
    s.ob.nav.back();
    expect(s.at()).toBe('language · languages 1');
    expect(s.ob.language.value).toBe('ar');
  });

  it('Back on the first screen opens the exit dialog (Tizen, the browser)', () => {
    const s = setup();
    expect(s.ob.nav.back()).toBe('exit-dialog');
    expect(s.at()).toBe('exit · actions 0');
    s.press('OK');
    expect(s.exitApp).not.toHaveBeenCalled();
    expect(s.at()).toBe('language · languages 0');
    s.ob.nav.back();
    s.press('RIGHT', 'OK');
    expect(s.exitApp).toHaveBeenCalledOnce();
    expect(s.ob.exitRequested.value).toBe(true);
  });

  it('Back on the first screen goes to the launcher on webOS', () => {
    const s = setup({ rootBack: 'platform-back' });
    expect(s.ob.nav.back()).toBe('exit');
    expect(s.exitApp).toHaveBeenCalledOnce();
  });

  it('preselects the TV\'s language until one is picked', () => {
    const s = setup();
    s.ob.preselect('ar');
    expect(s.at()).toBe('language · languages 1');
    s.ob.preselect('en');
    expect(s.at()).toBe('language · languages 0');
    s.press('OK');
    s.ob.nav.back();
    s.ob.preselect('ar');
    expect(s.at()).toBe('language · languages 0');
  });

  it('a picked language mirrors LEFT and RIGHT once the app sets the direction', () => {
    const s = setup();
    s.ob.nav.setDir('rtl');
    s.press('LEFT');
    expect(s.at()).toBe('language · languages 1');
  });
});

describe('the answers (RELAY step 13b)', () => {
  it('hands out each answer as it is given: the language, the terms agreed to with the policy of today, the two choices at once', () => {
    const answers: OnboardingAnswer[] = [];
    const s = setup({ answer: (a) => answers.push(a) });
    s.press('RIGHT', 'OK');
    expect(answers).toEqual([{ language: 'ar' }]);
    s.press(...AGREE);
    expect(answers[1]).toEqual({ texts: { agreed: TERMS_VERSION, policy: POLICY_VERSION } });
    s.press('OK');
    expect(answers[2]).toEqual({ choices: { backup: false, reports: false } });
    expect(s.at()).toBe('source · types 0');
    // Back and a new answer: handed out again (the profile keeps the last one).
    s.ob.nav.handle('BACK');
    s.press('UP', 'UP', 'OK', 'DOWN', 'DOWN', 'OK');
    expect(answers.slice(3)).toEqual([{ choices: { backup: true, reports: false } }]);
  });

  it('starts in the language an earlier start saved, focused, and the TV language no longer moves the focus', () => {
    const s = setup({ initial: { language: 'ar' } });
    expect(s.ob.language.value).toBe('ar');
    expect(s.at()).toBe('language · languages 1');
    s.ob.preselect('en');
    expect(s.at()).toBe('language · languages 1');
    const none = setup({ initial: { language: null } });
    expect(none.ob.language.value).toBeNull();
    expect(none.at()).toBe('language · languages 0');
  });
});

describe('"Your choices"', () => {
  it('opens with both off and "Continue" focused; OK turns a row on and off again', () => {
    const answers: OnboardingAnswer[] = [];
    const s = setup({ answer: (a) => answers.push(a) });
    s.press('OK', ...AGREE);
    expect(s.at()).toBe('choices · actions 0');
    expect([s.ob.choices.backup.value, s.ob.choices.reports.value]).toEqual([false, false]);
    s.press('UP');
    expect(s.at()).toBe('choices · rows 1');
    s.press('OK');
    expect([s.ob.choices.backup.value, s.ob.choices.reports.value]).toEqual([false, true]);
    s.press('UP', 'OK', 'OK');
    expect([s.ob.choices.backup.value, s.ob.choices.reports.value]).toEqual([false, true]);
    // Nothing is said until "Continue".
    expect(answers.filter((a) => a.choices !== undefined)).toEqual([]);
    s.press('DOWN', 'DOWN', 'OK');
    expect(answers.filter((a) => a.choices !== undefined)).toEqual([{ choices: { backup: false, reports: true } }]);
  });
});

describe("the free trial's question", () => {
  type Weeks = number | null | undefined;
  const trial = (weeks: Weeks, unknown: number | null = null) => ({ weeks: signal<Weeks>(weeks), unknown });

  it('comes after the terms where a trial is at stake: its weeks, yes first, then "Your choices"', () => {
    for (const [keys, trialId] of [[['OK'], true], [['RIGHT', 'OK'], false]] as const) {
      const answers: OnboardingAnswer[] = [];
      const s = setup({ trial: trial(6), answer: (a) => answers.push(a) });
      s.press('OK', ...AGREE);
      expect(s.at()).toBe('trial · actions 0');
      expect(s.ob.trialWeeks.value).toBe(6);
      s.press(...keys);
      expect(answers.slice(2)).toEqual([{ trialId }]);
      expect(s.at()).toBe('choices · actions 0');
    }
  });

  it('isn’t asked where none is at stake', () => {
    const s = setup({ trial: trial(null) });
    s.press('OK', ...AGREE);
    expect(s.at()).toBe('choices · actions 0');
    expect(s.waits).toEqual([]);
  });

  it('waits for a config not known yet, once, then goes by what it says', () => {
    for (const [known, screen] of [[4, 'trial · actions 0'], [null, 'choices · actions 0']] as const) {
      const answers: OnboardingAnswer[] = [];
      const at = trial(undefined, 6);
      const s = setup({ trial: at, answer: (a) => answers.push(a) });
      s.press('OK', ...AGREE, 'OK');
      expect(s.at()).toBe('agree · actions 0');
      expect(answers).toHaveLength(2);
      expect(s.waits.map((w) => w.ms)).toEqual([TRIAL_WAIT_MS]);
      at.weeks.value = known;
      expect(s.at()).toBe(screen);
      expect(s.waits[0]!.stopped).toBe(true);
      // A later answer moves nothing.
      at.weeks.value = 2;
      expect(s.at()).toBe(screen);
    }
  });

  it('goes by the build’s own trial when the config takes too long', () => {
    const s = setup({ trial: trial(undefined, 6) });
    s.press('OK', ...AGREE);
    s.waits[0]!.run();
    expect(s.at()).toBe('trial · actions 0');
    expect(s.ob.trialWeeks.value).toBe(6);
    const none = setup({ trial: trial(undefined, null) });
    none.press('OK', ...AGREE);
    none.waits[0]!.run();
    expect(none.at()).toBe('choices · actions 0');
  });

  it('Back, or leaving, while it waits drops the wait; the next OK waits afresh', () => {
    const at = trial(undefined);
    const s = setup({ trial: at });
    s.press('OK', ...AGREE);
    s.ob.nav.back();
    s.press('OK', ...AGREE);
    expect(s.waits.map((w) => w.stopped)).toEqual([true, false]);
    at.weeks.value = 6;
    expect(s.at()).toBe('trial · actions 0');
    const back = trial(undefined);
    const left = setup({ trial: back });
    left.press('OK', ...AGREE);
    left.ob.nav.back();
    back.weeks.value = 6;
    expect(left.at()).toBe('language · languages 0');
    const gone = trial(undefined);
    const disposed = setup({ trial: gone });
    disposed.press('OK', ...AGREE);
    disposed.ob.dispose();
    expect(disposed.waits[0]!.stopped).toBe(true);
    gone.weeks.value = 6;
    expect(disposed.at()).toBe('agree · actions 0');
  });
});

describe('only the questions a TV misses (its profile came back from a backup)', () => {
  const weeks = { weeks: signal<number | null | undefined>(3), unknown: 3 };

  it('asks them in order and ends, with no other screen', () => {
    const answers: OnboardingAnswer[] = [];
    const s = setup({ ask: ['trialId', 'choices'], trial: weeks, initial: { language: 'ar' }, answer: (a) => answers.push(a) });
    expect(s.ob.asking).toBe(true);
    expect(s.at()).toBe('trial · actions 0');
    expect(s.ob.trialWeeks.value).toBe(3);
    expect(s.ob.language.value).toBe('ar');
    // The TV's language found meanwhile moves no focus.
    s.ob.preselect('fr');
    expect(s.at()).toBe('trial · actions 0');
    s.press('OK');
    expect(s.at()).toBe('choices · actions 0');
    expect(s.ob.finished.value).toBe(false);
    s.ob.nav.back();
    expect(s.at()).toBe('trial · actions 0');
    s.press('OK', 'OK');
    expect(s.ob.finished.value).toBe(true);
    expect(answers).toEqual([{ trialId: true }, { trialId: true }, { choices: { backup: false, reports: false } }]);
  });

  it('asks one alone', () => {
    const choices = setup({ ask: ['choices'] });
    expect(choices.at()).toBe('choices · actions 0');
    choices.press('UP');
    expect(choices.at()).toBe('choices · rows 1');
    choices.press('DOWN', 'OK');
    expect(choices.ob.finished.value).toBe(true);
    const trial = setup({ ask: ['trialId'], trial: weeks });
    trial.press('RIGHT', 'OK');
    expect(trial.ob.finished.value).toBe(true);
    expect(trial.at()).toBe('trial · actions 1');
  });

  it('Back on the first one asks about leaving, over that question', () => {
    const s = setup({ ask: ['trialId', 'choices'], trial: weeks });
    expect(s.ob.nav.back()).toBe('exit-dialog');
    expect(s.at()).toBe('exit · actions 0');
    expect(s.ob.root.value.id).toBe('trial');
    s.press('OK');
    expect(s.at()).toBe('trial · actions 0');
    expect(s.ob.finished.value).toBe(false);
  });
});

/** The catalogs with a French file the test answers by hand (step 84a2), and Arabic not in. */
function frenchFile() {
  const asked: Array<{ resolve(catalog: Catalog<MessageKey>): void; reject(error: Error): void }> = [];
  const file = (): Promise<Catalog<MessageKey>> =>
    new Promise<Catalog<MessageKey>>((resolve, reject) => {
      asked.push({ resolve, reject });
    });
  const catalogs = createLanguages({ fr: file }, { en: ENGLISH }, { set: () => 0, clear: () => undefined });
  return { catalogs, asked };
}
const THREE = ['en', 'ar', 'fr'] as const;
const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe('the languages as a list (RELAY step 84a2)', () => {
  it('offers any list: its count, its picks, the focus of a saved pick and of the TV language', () => {
    const answers: OnboardingAnswer[] = [];
    const s = setup({ offered: THREE, answer: (a) => answers.push(a) });
    expect(s.ob.offered).toEqual(THREE);
    expect(s.ob.home.zone('languages')).toMatchObject({ count: 3 });
    s.ob.preselect('fr');
    expect(s.at()).toBe('language · languages 2');
    s.ob.preselect('es');
    expect(s.at()).toBe('language · languages 0');
    s.press('RIGHT', 'RIGHT', 'RIGHT');
    expect(s.at()).toBe('language · languages 2');
    s.press('OK');
    expect(s.ob.language.value).toBe('fr');
    expect(answers).toEqual([{ language: 'fr' }]);
    expect(s.at()).toBe('agree · points 0');
    expect(setup({ offered: THREE, initial: { language: 'fr' } }).at()).toBe('language · languages 2');
    // A saved language no longer offered: none picked.
    expect(setup({ offered: THREE, initial: { language: 'es' } }).ob.language.value).toBeNull();
    expect(setup({ offered: ['en', 'ar'], initial: { language: 'fr' } }).ob.language.value).toBeNull();
    expect(setup({ initial: { language: 'fr' } }).ob.language.value).toBe('fr');
    expect(setup({ initial: { language: 'es' } }).ob.language.value).toBe('es');
    expect(setup().ob.offered).toBe(LANGUAGES);
  });

  it('waits for a pick’s file before the terms, so they paint in that language', async () => {
    const french = frenchFile();
    const answers: OnboardingAnswer[] = [];
    const s = setup({ offered: THREE, catalogs: french.catalogs, answer: (a) => answers.push(a) });
    s.press('RIGHT', 'RIGHT', 'OK');
    expect(french.asked).toHaveLength(1);
    await settle();
    expect(s.at()).toBe('language · languages 2');
    expect(s.ob.language.value).toBeNull();
    expect(answers).toEqual([]);
    // A second OK while it loads waits for the same file, and goes on once.
    s.press('OK');
    expect(french.asked).toHaveLength(1);
    french.asked[0]!.resolve({ ...ENGLISH, 'exit.stay': 'Rester' });
    await settle();
    expect(french.catalogs.has('fr')).toBe(true);
    expect(s.ob.language.value).toBe('fr');
    expect(answers).toEqual([{ language: 'fr' }]);
    expect(s.at()).toBe('agree · points 0');
    expect(s.ob.nav.snapshot().depth).toBe(2);
  });

  it('goes on at once for a language whose catalog is in (English, a loaded one)', () => {
    const french = frenchFile();
    const s = setup({ offered: THREE, catalogs: french.catalogs });
    s.press('OK');
    expect(s.ob.language.value).toBe('en');
    expect(s.at()).toBe('agree · points 0');
    expect(french.asked).toHaveLength(0);
  });

  it('goes on in English when the file fails, keeping the pick (the next start asks for it again)', async () => {
    const french = frenchFile();
    const answers: OnboardingAnswer[] = [];
    const s = setup({ offered: THREE, catalogs: french.catalogs, answer: (a) => answers.push(a) });
    s.press('RIGHT', 'RIGHT', 'OK');
    expect(s.at()).toBe('language · languages 2');
    french.asked[0]!.reject(new Error('missing'));
    await settle();
    expect(s.at()).toBe('agree · points 0');
    expect(s.ob.language.value).toBe('fr');
    expect(answers).toEqual([{ language: 'fr' }]);
    expect(french.catalogs.has('fr')).toBe(false);
  });

  it('drops a pick still loading once a newer pick, Back or dispose comes', async () => {
    const french = frenchFile();
    const newer = setup({ offered: THREE, catalogs: french.catalogs });
    newer.press('RIGHT', 'RIGHT', 'OK', 'LEFT', 'LEFT', 'OK');
    expect(newer.ob.language.value).toBe('en');
    expect(newer.at()).toBe('agree · points 0');
    newer.ob.nav.back();
    expect(newer.at()).toBe('language · languages 0');
    french.asked[0]!.resolve(ENGLISH);
    await settle();
    expect(newer.at()).toBe('language · languages 0');
    expect(newer.ob.language.value).toBe('en');

    const back = frenchFile();
    const exit = setup({ offered: THREE, catalogs: back.catalogs });
    exit.press('RIGHT', 'RIGHT', 'OK');
    exit.ob.nav.back();
    expect(exit.at()).toBe('exit · actions 0');
    back.asked[0]!.resolve(ENGLISH);
    await settle();
    expect(exit.at()).toBe('exit · actions 0');
    expect(exit.ob.language.value).toBeNull();

    const gone = frenchFile();
    const disposed = setup({ offered: THREE, catalogs: gone.catalogs });
    disposed.press('RIGHT', 'RIGHT', 'OK');
    disposed.ob.dispose();
    gone.asked[0]!.resolve(ENGLISH);
    await settle();
    expect(disposed.ob.language.value).toBeNull();
    expect(disposed.ob.nav.snapshot().depth).toBe(1);
  });

  it('orders the titles with the TV’s language first, when it is offered', () => {
    expect(titleLanguages('ar')).toEqual(['ar', 'en', 'fr', 'es']);
    expect(titleLanguages('en')).toEqual(['en', 'ar', 'fr', 'es']);
    expect(titleLanguages('fr')).toEqual(['fr', 'en', 'ar', 'es']);
    expect(titleLanguages('es')).toEqual(['es', 'en', 'ar', 'fr']);
    expect(titleLanguages('fr', ['en', 'ar'])).toEqual(['en', 'ar']);
    expect(titleLanguages('fr', THREE)).toEqual(['fr', 'en', 'ar']);
    expect(titleLanguages('ar', THREE)).toEqual(['ar', 'en', 'fr']);
    expect(titleLanguages('es', THREE)).toEqual(['en', 'ar', 'fr']);
  });

  it('reads an offered language from a code, else English', () => {
    expect(offeredLanguage('ar')).toBe('ar');
    expect(offeredLanguage('en')).toBe('en');
    expect(offeredLanguage('fr')).toBe('fr');
    expect(offeredLanguage('es')).toBe('es');
    expect(offeredLanguage('de')).toBe('en');
    expect(offeredLanguage('fr', ['en', 'ar'])).toBe('en');
    expect(offeredLanguage('')).toBe('en');
    expect(offeredLanguage('fr', THREE)).toBe('fr');
    expect(offeredLanguage('es', THREE)).toBe('en');
  });
});

describe('the source form', () => {
  it('OK on a field opens the editor on its input; done moves to the next field', () => {
    const s = setup();
    toForm(s);
    s.press('OK');
    expect(s.ob.editor.editing.value).toBe('onboarding-server');
    expect(s.inputs.get('onboarding-server')!.focused).toBe(true);
    s.later(OK_CLICK_WINDOW_MS);
    s.ob.editor.field('onboarding-server').onEditKey({ keyCode: 13, preventDefault: () => undefined, stopPropagation: () => undefined });
    expect(s.ob.editor.editing.value).toBeNull();
    expect(s.inputs.get('onboarding-server')!.focused).toBe(false);
    expect(s.at()).toBe('form · fields 1');
  });

  it('Add source refuses empty fields and focuses the first one', () => {
    const s = setup();
    toForm(s);
    s.press('DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN');
    expect(s.at()).toBe('form · actions 0');
    s.press('OK');
    expect(s.ob.problems.value).toEqual({ server: 'required', username: 'required', password: 'required' });
    expect(s.at()).toBe('form · fields 0');
    expect(s.ob.load.value.status).toBe('idle');
  });

  it('a changed field loses its problem; the others keep theirs', () => {
    const s = setup();
    toForm(s);
    s.press('DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'OK');
    s.ob.setValue('username', 'u');
    expect(s.ob.problems.value).toEqual({ server: 'required', password: 'required' });
    s.ob.setValue('name', 'x');
    expect(s.ob.problems.value).toEqual({ server: 'required', password: 'required' });
    expect(s.ob.values.value).toEqual({ username: 'u', name: 'x' });
  });

  it('typed by keys, a good login loads and lands on the done screen as the new root', async () => {
    const s = setup();
    toForm(s);
    s.type('server', 'provider.example:8080');
    s.type('username', 'user1');
    s.type('password', 'pw');
    s.press('DOWN', 'DOWN');
    expect(s.at()).toBe('form · actions 0');
    s.press('OK');
    expect(s.at()).toBe('loading · actions 0');
    expect(s.ob.draft.value).toMatchObject({ type: 'xtream', name: 'provider.example' });
    expect(s.ob.load.value).toEqual({ status: 'running', progress: { phase: 'checking', bytes: 0, total: null, items: 0 } });
    await s.flush();
    expect(s.ob.load.value).toEqual({ status: 'done', result: { live: 1240, movies: 380, series: 45 } });
    expect(s.at()).toBe('done · actions 0');
    expect(s.ob.root.value.id).toBe('done');
    // Back no longer goes into onboarding: the done screen is the root.
    expect(s.ob.nav.back()).toBe('exit-dialog');
    s.press('OK');
    expect(s.at()).toBe('done · actions 0');
    s.press('OK');
    expect(s.ob.finished.value).toBe(true);
  });

  it('asks only for the login at first start: three fields, no guide or name (step 96f2, S3)', async () => {
    const s = setup();
    toForm(s);
    expect(s.ob.nav.top.zone('fields')).toMatchObject({ count: 3 });
    s.ob.setValue('server', 'provider.example:8080');
    s.ob.setValue('username', 'user1');
    s.ob.setValue('password', 'pw');
    // Left from the M3U form (values stay when the type changes): the Xtream form doesn't show them.
    s.ob.setValue('epg', 'not a link');
    s.ob.setValue('name', 'Other');
    s.press('DOWN', 'DOWN', 'DOWN');
    expect(s.at()).toBe('form · actions 0');
    s.press('OK');
    expect(s.at()).toBe('loading · actions 0');
    expect(s.ob.draft.value).toMatchObject({ type: 'xtream', name: 'provider.example', epgUrls: [] });
    await s.flush();
  });

  it('reports progress while it loads', async () => {
    const s = setup();
    toForm(s, 'm3u');
    s.ob.setValue('playlist', 'p.example/l.m3u');
    s.press('DOWN', 'DOWN', 'DOWN', 'OK');
    expect(s.at()).toBe('loading · actions 0');
    const seen: string[] = [];
    const stop = s.ob.load.subscribe((state) => {
      if (state.status === 'running' && state.progress !== null) seen.push(`${state.progress.phase} ${state.progress.items}`);
    });
    await s.flush();
    stop();
    expect(seen).toEqual(['checking 0', 'download 416', 'download 833', 'download 1249', 'download 1665', 'saving 1665']);
  });

  it('a failed load offers Edit details and Try again', async () => {
    const s = setup({ loader: { fail: new LoadError('auth') } });
    toForm(s, 'm3u');
    s.ob.setValue('playlist', 'p.example/l.m3u');
    s.press('DOWN', 'DOWN', 'DOWN', 'OK');
    await s.flush();
    expect(s.ob.load.value).toEqual({ status: 'failed', code: 'auth', httpStatus: null });
    expect(s.at()).toBe('loading · actions 0');
    expect(s.ob.nav.top.zone('actions')).toMatchObject({ count: 2 });
    // Try again runs it again (and fails again with this loader).
    s.press('RIGHT', 'OK');
    expect(s.ob.load.value.status).toBe('running');
    expect(s.ob.nav.top.zone('actions')).toMatchObject({ count: 1 });
    await s.flush();
    expect(s.ob.load.value).toMatchObject({ status: 'failed', code: 'auth' });
    // Edit details goes back to the form, the values kept.
    s.press('OK');
    expect(s.at()).toBe('form · actions 0');
    expect(s.ob.values.value).toEqual({ playlist: 'p.example/l.m3u' });
  });

  it('keeps the HTTP status, and turns a non-LoadError into other', async () => {
    const s = setup({ loader: { fail: new LoadError('http', 404) } });
    toForm(s, 'm3u');
    s.ob.setValue('playlist', 'p.example/l.m3u');
    s.press('DOWN', 'DOWN', 'DOWN', 'OK');
    await s.flush();
    expect(s.ob.load.value).toEqual({ status: 'failed', code: 'http', httpStatus: 404 });
    // A second try may pass: "Try again" is focused (S8, step 96g2).
    expect(s.at()).toBe('loading · actions 1');

    const t = setup({ loader: { fail: new Error('boom') as LoadError } });
    toForm(t, 'm3u');
    t.ob.setValue('playlist', 'p.example/l.m3u');
    t.press('DOWN', 'DOWN', 'DOWN', 'OK');
    await t.flush();
    expect(t.ob.load.value).toEqual({ status: 'failed', code: 'other', httpStatus: null });
    expect(t.at()).toBe('loading · actions 1');
  });

  it.each([
    ['network', 1],
    ['storage', 1],
    ['expired', 0],
    ['blocked', 0],
    ['blocklisted', 0],
    ['format', 0],
    ['empty', 0],
  ] as const)('a %s failure focuses action %i (S8: Try again only when a second try may work)', async (code, focused) => {
    const s = setup({ loader: { fail: new LoadError(code) } });
    toForm(s, 'm3u');
    s.ob.setValue('playlist', 'p.example/l.m3u');
    s.press('DOWN', 'DOWN', 'DOWN', 'OK');
    await s.flush();
    expect(s.ob.load.value).toMatchObject({ status: 'failed', code });
    expect(s.at()).toBe(`loading · actions ${focused}`);
    // OK on it: Try again loads again, Edit details goes back to the form.
    s.press('OK');
    expect(s.at()).toBe(focused === 1 ? 'loading · actions 0' : 'form · actions 0');
  });

  it.each(['cancel button', 'back'] as const)('the %s stops the load and goes back to the form', async (how) => {
    const s = setup();
    toForm(s, 'm3u');
    s.ob.setValue('playlist', 'p.example/l.m3u');
    s.press('DOWN', 'DOWN', 'DOWN', 'OK');
    expect(s.at()).toBe('loading · actions 0');
    if (how === 'back') s.press('BACK');
    else s.press('OK');
    expect(s.at()).toBe('form · actions 0');
    await s.flush();
    // The cancelled load never lands.
    expect(s.at()).toBe('form · actions 0');
    expect(s.ob.load.value.status).toBe('idle');
  });

  it('an older load\'s answer is dropped once a newer one runs', async () => {
    const s = setup({ loader: { fail: new LoadError('network') } });
    toForm(s, 'm3u');
    s.ob.setValue('playlist', 'p.example/l.m3u');
    s.press('DOWN', 'DOWN', 'DOWN', 'OK');
    await s.flush();
    // (The network failure focuses Try again, S8.)
    expect(s.at()).toBe('loading · actions 1');
    s.press('OK');
    s.press('OK');
    // Cancelled by the Cancel button: the retry's failure doesn't show.
    await s.flush();
    expect(s.at()).toBe('form · actions 0');
    expect(s.ob.load.value.status).toBe('idle');
  });

  it('dispose stops a running load', async () => {
    const s = setup();
    toForm(s, 'm3u');
    s.ob.setValue('playlist', 'p.example/l.m3u');
    s.press('DOWN', 'DOWN', 'DOWN', 'OK');
    s.ob.dispose();
    await s.flush();
    expect(s.ob.load.value.status).toBe('idle');
    expect(s.at()).toBe('loading · actions 0');
  });
});

describe("the config's block-new-sources (RELAY step 30c2b)", () => {
  const RULE: Refusal = { id: 'no-new', message: { en: 'New sources are paused.', ar: 'إضافة المصادر متوقفة.' } };

  /** The M3U form filled, its "Add source" focused. */
  const filled = (refusal: Refusal | null) => {
    const rule = signal<Refusal | null>(refusal);
    const answers: OnboardingAnswer[] = [];
    const s = setup({ refusal: rule, answer: (a) => answers.push(a) });
    toForm(s, 'm3u');
    s.ob.setValue('playlist', 'p.example/l.m3u');
    s.press('DOWN', 'DOWN', 'DOWN');
    expect(s.at()).toBe('form · actions 0');
    answers.length = 0;
    return { ...s, rule, answers };
  };

  it('refuses "Add source" before anything loads: the rule on the loading screen, Edit details and Try again', async () => {
    const s = filled(RULE);
    s.press('OK');
    expect(s.starts()).toBe(0);
    expect(s.ob.load.value).toEqual({ status: 'refused', refusal: RULE });
    expect(s.at()).toBe('loading · actions 0');
    expect(s.ob.nav.top.zone('actions')).toMatchObject({ count: 2 });
    await s.flush();
    // Nothing loads later either, and no answer is handed out.
    expect(s.starts()).toBe(0);
    expect(s.ob.load.value.status).toBe('refused');
    expect(s.answers).toEqual([]);
    // Edit details: back to the form, the values kept.
    s.press('OK');
    expect(s.at()).toBe('form · actions 0');
    expect(s.ob.values.value).toEqual({ playlist: 'p.example/l.m3u' });
    // Back works on the refusal too.
    s.press('OK');
    expect(s.ob.load.value.status).toBe('refused');
    s.press('BACK');
    expect(s.at()).toBe('form · actions 0');
  });

  it("refuses for a rule without a message too (the screen says the app's own text)", () => {
    const plain: Refusal = { id: 'quiet', message: null };
    const s = filled(plain);
    s.press('OK');
    expect(s.starts()).toBe(0);
    expect(s.ob.load.value).toEqual({ status: 'refused', refusal: plain });
  });

  it('checks the form first: empty fields are pointed out, not refused', () => {
    const rule = signal<Refusal | null>(RULE);
    const s = setup({ refusal: rule });
    toForm(s, 'm3u');
    s.press('DOWN', 'DOWN', 'DOWN', 'OK');
    expect(s.at()).toBe('form · fields 0');
    expect(s.ob.load.value.status).toBe('idle');
  });

  it('Try again reads the rule again: refused while it holds, loaded once a refresh lifts it', async () => {
    const s = filled(RULE);
    s.press('OK', 'RIGHT', 'OK');
    expect(s.starts()).toBe(0);
    expect(s.ob.load.value).toEqual({ status: 'refused', refusal: RULE });
    // Try again leaves the focus on Edit details, as a failure does.
    expect(s.at()).toBe('loading · actions 0');
    s.rule.value = null;
    s.press('RIGHT', 'OK');
    expect(s.starts()).toBe(1);
    expect(s.ob.load.value.status).toBe('running');
    expect(s.ob.nav.top.zone('actions')).toMatchObject({ count: 1 });
    await s.flush();
    expect(s.ob.load.value.status).toBe('done');
    expect(s.at()).toBe('done · actions 0');
  });

  it("a failed load's Try again is refused once the rule arrives", async () => {
    const rule = signal<Refusal | null>(null);
    const s = setup({ refusal: rule, loader: { fail: new LoadError('network') } });
    toForm(s, 'm3u');
    s.ob.setValue('playlist', 'p.example/l.m3u');
    s.press('DOWN', 'DOWN', 'DOWN', 'OK');
    await s.flush();
    expect(s.ob.load.value).toMatchObject({ status: 'failed', code: 'network' });
    expect(s.at()).toBe('loading · actions 1');
    rule.value = RULE;
    s.press('OK');
    expect(s.starts()).toBe(1);
    expect(s.ob.load.value).toEqual({ status: 'refused', refusal: RULE });
    // Refused: Edit details leads.
    expect(s.at()).toBe('loading · actions 0');
  });

  it('lets a load already running finish when the rule arrives', async () => {
    const s = filled(null);
    s.press('OK');
    expect(s.starts()).toBe(1);
    s.rule.value = RULE;
    await s.flush();
    expect(s.ob.load.value.status).toBe('done');
    expect(s.at()).toBe('done · actions 0');
  });

  it('adds as before without a rule, or with none given', async () => {
    const s = filled(null);
    s.press('OK');
    await s.flush();
    expect(s.ob.load.value.status).toBe('done');
    expect(s.starts()).toBe(1);
  });
});

describe('where Lablo isn’t offered in this TV’s country (`closed`)', () => {
  it('the language’s pick shows why setup stops: "Language" and Back go back to it, "Exit" leaves; no other answer is taken', () => {
    const answer = vi.fn();
    const s = setup({ closed: signal(true), answer });
    expect(s.at()).toBe('language · languages 0');
    s.press('RIGHT', 'OK');
    expect([s.at(), s.ob.language.value, (s.ob.nav.top.zone('actions') as { count: number }).count]).toEqual(['closed · actions 0', 'ar', 2]);
    s.press('OK');
    expect(s.at()).toBe('language · languages 1');
    s.press('OK', 'BACK');
    expect(s.at()).toBe('language · languages 1');
    s.press('OK', 'RIGHT', 'OK');
    expect([s.exitApp.mock.calls.length, s.ob.exitRequested.value, s.ob.finished.value]).toEqual([1, true, false]);
    expect(answer.mock.calls).toEqual([[{ language: 'ar' }], [{ language: 'ar' }], [{ language: 'ar' }]]);
  });

  it('known late, it takes setup back there from any screen before the source is added; a pick once it is offered goes on', () => {
    const steps: Array<[string, Intent[]]> = [
      ['agree', ['OK']],
      ['about-doc', ['OK', 'RIGHT', 'DOWN', 'OK']],
      ['choices', ['OK', ...AGREE]],
      ['source', ['OK', ...AGREE, 'OK']],
      ['form', ['OK', ...AGREE, 'OK', 'OK']],
    ];
    for (const [screen, keys] of steps) {
      const closed = signal(false);
      const s = setup({ closed });
      s.press(...keys);
      expect(s.ob.nav.top.id, screen).toBe(screen);
      closed.value = true;
      expect([s.at(), s.ob.nav.snapshot().depth], screen).toEqual(['closed · actions 0', 2]);
      closed.value = false;
      s.press('OK', 'OK');
      expect(s.at(), screen).toBe('agree · points 0');
    }
  });

  it('on the language’s screen, and its exit dialog, the pick says it', () => {
    const closed = signal(false);
    const s = setup({ closed });
    closed.value = true;
    expect(s.at()).toBe('language · languages 0');
    closed.value = false;
    s.press('BACK');
    closed.value = true;
    expect(s.ob.nav.top.id).toBe('exit');
    s.press('BACK', 'OK');
    expect(s.ob.nav.top.id).toBe('closed');
  });

  it('a load running is cancelled, and a text being typed is closed', async () => {
    const closed = signal(false);
    const s = setup({ closed });
    toForm(s, 'm3u');
    s.ob.setValue('playlist', 'p.example/l.m3u');
    s.press('DOWN', 'DOWN', 'DOWN', 'OK');
    expect([s.ob.nav.top.id, s.ob.load.value.status]).toEqual(['loading', 'running']);
    closed.value = true;
    expect([s.ob.nav.top.id, s.ob.load.value.status]).toEqual(['closed', 'idle']);
    await s.flush();
    expect([s.ob.nav.top.id, s.ob.load.value.status]).toEqual(['closed', 'idle']);
    const typing = signal(false);
    const u = setup({ closed: typing });
    toForm(u, 'm3u');
    u.press('OK');
    expect(u.ob.editor.editing.value).toBe(fieldDomId('playlist'));
    typing.value = true;
    expect([u.ob.nav.top.id, u.ob.editor.editing.value]).toEqual(['closed', null]);
  });

  it('a look-up for this TV’s backup is dropped; one that found it is starting the app again, and keeps its screen', async () => {
    for (const found of [false, true]) {
      const closed = signal(false);
      const restart = vi.fn();
      const restores: Array<(answer: BackupRestoreResult) => void> = [];
      const s = setup({
        closed,
        lookBack: {
          engine: { restoreBackup: () => new Promise((resolve) => restores.push(resolve)), profile: () => Promise.resolve(null) },
          request: () => Promise.resolve({ platform: 'browser', appId: 'a', secret: 's', base: 'http://127.0.0.1:1' }),
          slotFree: () => Promise.resolve(),
          restart,
        },
      });
      s.press('OK', ...AGREE, 'DOWN', 'OK');
      await settle();
      expect([s.ob.nav.top.id, restores.length]).toEqual(['looking', 1]);
      if (found) {
        restores[0]!({ state: 'restored', language: null, sources: 1 });
        await settle();
      }
      closed.value = true;
      expect(s.ob.nav.top.id).toBe(found ? 'looking' : 'closed');
      // (A late answer of the one dropped changes nothing.)
      restores[0]!({ state: 'none' });
      await settle();
      expect([s.ob.nav.top.id, restart.mock.calls.length]).toEqual(found ? ['looking', 1] : ['closed', 0]);
    }
  });

  it('stops nothing once the source is added, nor a TV asked only the questions it misses; nothing after `dispose`', async () => {
    const closed = signal(false);
    const s = setup({ closed });
    toForm(s, 'm3u');
    s.ob.setValue('playlist', 'p.example/l.m3u');
    s.press('DOWN', 'DOWN', 'DOWN', 'OK');
    await s.flush();
    expect(s.ob.nav.top.id).toBe('done');
    // (No key of its own either: Back there would open the exit dialog.)
    const seen: string[] = [];
    s.ob.nav.subscribe(() => seen.push(s.ob.nav.top.id));
    closed.value = true;
    expect([s.ob.nav.top.id, seen]).toEqual(['done', []]);
    const asked = setup({ closed, ask: ['choices'] });
    expect(asked.ob.nav.top.id).toBe('choices');
    const later = signal(false);
    const second = setup({ closed: later, ask: ['trialId', 'choices'], trial: { weeks: signal(3), unknown: 3 } });
    second.press('OK');
    expect(second.ob.nav.top.id).toBe('choices');
    later.value = true;
    expect(second.ob.nav.top.id).toBe('choices');
    const gone = signal(false);
    const left = setup({ closed: gone });
    left.press('OK');
    left.ob.dispose();
    gone.value = true;
    expect(left.ob.nav.top.id).toBe('agree');
  });

  it('is on setup’s first step', () => {
    expect(setupStep('closed')).toBe(1);
  });
});

describe('loads that answer late', () => {
  /** A loader driven by hand: its answers come whenever the test says, cancelled or not (a reply already on its way). */
  function manual() {
    const loads: Array<{ resolve: (r: LoadResult) => void; reject: (e: unknown) => void; cancelled: number }> = [];
    const loader: SourceLoader = {
      start: () => {
        let resolve: (r: LoadResult) => void = () => undefined;
        let reject: (e: unknown) => void = () => undefined;
        const done = new Promise<LoadResult>((res, rej) => {
          resolve = res;
          reject = rej;
        });
        const entry = { resolve, reject, cancelled: 0 };
        loads.push(entry);
        return { done, cancel: () => (entry.cancelled += 1) };
      },
    };
    const ob = createOnboarding({
      platform: { rootBackPolicy: () => 'exit-dialog', exitApp: () => undefined, textKey: () => null, onSoftKeyboard: () => () => undefined },
      loader,
      find: () => ({ focus: () => undefined, blur: () => undefined }),
      now: () => 0,
    });
    const at = (): string => `${ob.nav.snapshot().screen} · ${ob.nav.snapshot().zone} ${ob.nav.snapshot().index}`;
    const settle = async (): Promise<void> => {
      for (let i = 0; i < 3; i++) await Promise.resolve();
    };
    // English, I agree, Continue, M3U link, a playlist, Add source.
    for (const k of ['OK', ...AGREE, 'OK', 'DOWN', 'OK'] as const) ob.nav.handle(k);
    ob.setValue('playlist', 'p.example/l.m3u');
    for (const k of ['DOWN', 'DOWN', 'DOWN', 'OK'] as const) ob.nav.handle(k);
    return { ob, loads, at, settle };
  }

  it('tells the loader to cancel, and drops what the cancelled load answers later', async () => {
    const m = manual();
    expect(m.at()).toBe('loading · actions 0');
    m.ob.nav.handle('OK');
    expect(m.loads[0]!.cancelled).toBe(1);
    expect(m.at()).toBe('form · actions 0');
    // Add source again: a second load runs; the first one's late answers change nothing.
    m.ob.nav.handle('OK');
    expect(m.loads).toHaveLength(2);
    m.loads[0]!.resolve({ live: 1, movies: 0, series: 0 });
    await m.settle();
    m.loads[0]!.reject(new LoadError('auth'));
    await m.settle();
    expect(m.ob.load.value).toEqual({ status: 'running', progress: null });
    expect(m.at()).toBe('loading · actions 0');
    m.loads[1]!.resolve({ live: 2, movies: 3, series: 4 });
    await m.settle();
    expect(m.ob.load.value).toEqual({ status: 'done', result: { live: 2, movies: 3, series: 4 } });
    expect(m.at()).toBe('done · actions 0');
  });

  it('drops a late failure of a cancelled load too', async () => {
    const m = manual();
    // BACK as the remote sends it (through the screen's onIntent).
    m.ob.nav.handle('BACK');
    expect(m.loads[0]!.cancelled).toBe(1);
    m.ob.nav.handle('OK');
    m.loads[0]!.reject(new LoadError('network'));
    await m.settle();
    expect(m.ob.load.value.status).toBe('running');
    expect(m.ob.nav.top.zone('actions')).toMatchObject({ count: 1 });
  });
});

describe('"Use your phone" (RELAY step 31c2a)', () => {
  function withPairing() {
    let made: { nav: Navigator; added: (draft: SourceDraft, result: LoadResult) => void } | null = null;
    const pairing = { open: vi.fn(), dispose: vi.fn() } as unknown as Pairing;
    const s = setup({
      pairing: (nav, added) => {
        made = { nav, added };
        return pairing;
      },
    });
    return { s, pairing, made: () => made! };
  }

  it("is the source screen's first row (step 96f1, S1), and opens the pairing screen on onboarding's navigator", () => {
    const { s, pairing, made } = withPairing();
    expect(s.ob.pairing).toBe(pairing);
    expect(made().nav).toBe(s.ob.nav);
    s.press('OK', ...AGREE, 'OK');
    expect(s.at()).toBe('source · types 0');
    expect((s.ob.nav.top.zone('types') as { count: number }).count).toBe(SOURCE_TYPES.length + 1);
    s.press('OK');
    expect(pairing.open).toHaveBeenCalledTimes(1);
    // The pairing screen pushes itself: the source screen stays on top here.
    expect(s.at()).toBe('source · types 0');
    expect(s.ob.type.value).toBe('xtream');
    // The types follow it: the next row opens the Xtream form.
    s.press('DOWN', 'OK');
    expect(s.at()).toBe('form · fields 0');
    expect(s.ob.type.value).toBe('xtream');
    expect(pairing.open).toHaveBeenCalledTimes(1);
  });

  it("takes the phone's source to the done screen, as the new root", () => {
    const { s, made } = withPairing();
    s.press('OK', ...AGREE, 'OK');
    const draft: SourceDraft = { type: 'm3u', name: 'Phone list', url: 'http://lists.test/a.m3u', epgUrls: [] };
    made().added(draft, { live: 4, movies: 0, series: 0 });
    expect(s.at()).toBe('done · actions 0');
    expect(s.ob.draft.value).toEqual(draft);
    expect(s.ob.load.value).toEqual({ status: 'done', result: { live: 4, movies: 0, series: 0 } });
    expect(s.ob.root.value).toBe(s.ob.nav.top);
    s.press('OK');
    expect(s.ob.finished.value).toBe(true);
  });

  it('disposes the pairing with onboarding', () => {
    const { s, pairing } = withPairing();
    s.ob.dispose();
    expect(pairing.dispose).toHaveBeenCalledTimes(1);
  });

  it('keeps two rows without a way to pair', () => {
    const s = setup();
    expect(s.ob.pairing).toBeNull();
    s.press('OK', ...AGREE, 'OK');
    expect((s.ob.nav.top.zone('types') as { count: number }).count).toBe(SOURCE_TYPES.length);
  });
});

describe('"A file on this device" (RELAY step 103a2b)', () => {
  /** A touch screen whose picker answers when the test says (`answer`). */
  function withPicker() {
    const answers: Array<(file: PickedFile | null) => void> = [];
    const pickFile = vi.fn(() => new Promise<PickedFile | null>((resolve) => answers.push(resolve)));
    const touch = { phone: true, metrics: () => ({ fontScale: 1, insets: { top: 0, right: 0, bottom: 0, left: 0 } }), onMetrics: () => () => undefined, pickFile };
    const s = setup({ touch, loader: { result: { live: 3, movies: 0, series: 0 } } });
    const answer = async (file: PickedFile | null): Promise<void> => {
      answers.shift()!(file);
      for (let i = 0; i < 3; i++) await Promise.resolve();
    };
    return { s, pickFile, answer };
  }
  const PICKED: PickedFile = { name: 'My list.m3u', size: 2048, url: 'blob:picked' };

  it('is the row after the types, and loads the picked file as an M3U file, then done', async () => {
    const { s, pickFile, answer } = withPicker();
    expect(s.ob.pickFile).toBe(true);
    s.press('OK', ...AGREE, 'OK');
    expect((s.ob.nav.top.zone('types') as { count: number }).count).toBe(SOURCE_TYPES.length + 1);
    s.press('DOWN', 'DOWN', 'OK');
    expect(pickFile).toHaveBeenCalledTimes(1);
    // The picker is open: setup stays on the source screen until it answers.
    expect(s.at()).toBe('source · types 2');
    expect(s.starts()).toBe(0);
    await answer(PICKED);
    expect(s.at()).toBe('loading · actions 0');
    expect(s.starts()).toBe(1);
    const draft = s.drafts[0]!;
    expect(draft).toMatchObject({ type: 'm3u-file', name: 'My list', named: true, epgUrls: [] });
    expect(s.ob.draft.value).toBe(draft);
    await s.flush();
    expect(s.at()).toBe('done · actions 0');
  });

  it('stays on the source screen when the person backs out of the picker', async () => {
    const { s, answer } = withPicker();
    s.press('OK', ...AGREE, 'OK', 'DOWN', 'DOWN', 'OK');
    await answer(null);
    expect(s.at()).toBe('source · types 2');
    expect(s.starts()).toBe(0);
  });

  it('drops a pick that answers after setup moved on (Back) or ended', async () => {
    const back = withPicker();
    back.s.press('OK', ...AGREE, 'OK', 'DOWN', 'DOWN', 'OK', 'BACK');
    await back.answer(PICKED);
    expect(back.s.starts()).toBe(0);
    const ended = withPicker();
    ended.s.press('OK', ...AGREE, 'OK', 'DOWN', 'DOWN', 'OK');
    ended.s.ob.dispose();
    await ended.answer(PICKED);
    expect(ended.s.starts()).toBe(0);
  });

  it('has no such row without a picker (a TV, an older shell)', () => {
    const s = setup({ touch: { phone: true, metrics: () => ({ fontScale: 1, insets: { top: 0, right: 0, bottom: 0, left: 0 } }), onMetrics: () => () => undefined } });
    expect(s.ob.pickFile).toBe(false);
    s.press('OK', ...AGREE, 'OK');
    expect((s.ob.nav.top.zone('types') as { count: number }).count).toBe(SOURCE_TYPES.length);
    expect(setup().ob.pickFile).toBe(false);
  });

  it("names the source by the file, without its playlist ending, and reads the file from the picker's address", async () => {
    expect(['My list.m3u', 'tv.M3U8', 'a.txt', 'plain', '.m3u', ' x.m3u '].map(pickedName)).toEqual(['My list', 'tv', 'a', 'plain', '.m3u', 'x']);
    const feeds: Array<[string, number]> = [];
    const feed = { port: {} as never, size: 9 };
    const draft = pickedDraft(PICKED, (url, size) => (feeds.push([url, size]), Promise.resolve(feed)));
    expect(feeds).toEqual([]);
    expect(draft.type === 'm3u-file' && (await draft.file())).toBe(feed);
    expect(feeds).toEqual([['blob:picked', 2048]]);
    // A file that's gone (the shell's 404) or a broken read: the load's `file`.
    const gone = pickedDraft(PICKED, () => Promise.reject(new Error('gone')));
    const error = await (gone.type === 'm3u-file' ? gone.file() : null)?.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LoadError);
    expect((error as LoadError).code).toBe('file');
  });
});

describe('the PIN prompt on the done screen (RELAY step 38c3)', () => {
  const LOCKED: LoadResult = { live: 5, movies: 2, series: 0, askPin: true };

  /** A pad that only records what it was asked (`chosen`: the `done` of each `choose`). */
  function stubPad() {
    const chosen: Array<() => void> = [];
    const made: Navigator[] = [];
    const pad = { choose: (done: () => void) => chosen.push(done), dispose: vi.fn() } as unknown as Parental;
    return { pad: (nav: Navigator) => (made.push(nav), pad), stub: pad, chosen, made };
  }

  /** The typed Xtream add up to the done screen. */
  async function toDone(s: ReturnType<typeof setup>): Promise<void> {
    toForm(s);
    s.type('server', 'provider.example:8080');
    s.type('username', 'user1');
    s.type('password', 'pw');
    s.press('DOWN', 'DOWN', 'OK');
    await s.flush();
  }

  const buttons = (s: ReturnType<typeof setup>): number => (s.ob.nav.top.zone('actions') as { count: number }).count;

  it('opens on "Start watching" and offers "Set a PIN now" second when the source brought locked groups and no PIN is set; OK finishes with no pad (step 96g1, U2)', async () => {
    const { pad, chosen, made } = stubPad();
    const s = setup({ loader: { result: LOCKED }, pad });
    expect(made).toEqual([s.ob.nav]);
    await toDone(s);
    expect(DONE_START).toBe(0);
    expect(DONE_SET_PIN).toBe(1);
    expect(s.at()).toBe(`done · actions ${DONE_START}`);
    expect(s.ob.asksPin.value).toBe(true);
    expect(buttons(s)).toBe(2);
    expect(s.ob.root.value.id).toBe('done');
    s.press('OK');
    expect(s.ob.finished.value).toBe(true);
    expect(chosen).toEqual([]);
  });

  it('"Set a PIN now" asks the pad for a new PIN and finishes only once it is kept', async () => {
    const { pad, chosen } = stubPad();
    const s = setup({ loader: { result: LOCKED }, pad });
    await toDone(s);
    s.press('RIGHT');
    expect(s.at()).toBe(`done · actions ${DONE_SET_PIN}`);
    s.press('OK');
    expect(chosen).toHaveLength(1);
    expect(s.ob.finished.value).toBe(false);
    chosen[0]!();
    expect(s.ob.finished.value).toBe(true);
  });

  it('with the real pad: the new PIN typed twice over the done screen, kept, then finished; Back on the pad returns to the two buttons', async () => {
    const kept: string[] = [];
    const engine: ParentalEngine = {
      lockState: () => Promise.resolve({ pin: false, unlocked: false, kinds: ['live'] }),
      unlock: () => Promise.reject(new Error('never asked')),
      checkPin: () => Promise.reject(new Error('never asked')),
      setPin: (pin) => {
        kept.push(pin);
        return Promise.resolve(true);
      },
      relock: () => Promise.resolve(),
    };
    const s = setup({ loader: { result: LOCKED }, pad: (nav) => createParental({ nav, engine, changed: () => undefined, restart: () => undefined }) });
    await toDone(s);
    s.press('RIGHT', 'OK');
    expect(s.at()).toBe(`${PIN_SCREEN} · pad 0`);
    expect(s.ob.parental!.pad.value).toMatchObject({ purpose: 'set', typed: 0 });
    // Back: the done screen and its two buttons again, nothing kept.
    s.press('BACK');
    expect(s.at()).toBe(`done · actions ${DONE_SET_PIN}`);
    expect(buttons(s)).toBe(2);
    expect(s.ob.parental!.pad.value).toBeNull();
    s.press('OK', 'OK', 'OK', 'OK', 'OK');
    expect(s.ob.parental!.pad.value).toMatchObject({ purpose: 'again', typed: 0 });
    s.press('OK', 'OK', 'OK', 'OK');
    expect(s.ob.finished.value).toBe(false);
    for (let i = 0; i < 3; i++) await Promise.resolve();
    expect(kept).toEqual(['1111']);
    expect(s.ob.finished.value).toBe(true);
    expect(s.ob.parental!.pad.value).toBeNull();
  });

  it('keeps the one "Start watching" when nothing is locked, when a PIN is set, or when the loader says nothing of it', async () => {
    for (const result of [
      { live: 1, movies: 0, series: 0, askPin: false },
      { live: 1, movies: 0, series: 0 },
    ]) {
      const { pad, chosen } = stubPad();
      const s = setup({ loader: { result }, pad });
      await toDone(s);
      expect(s.ob.asksPin.value).toBe(false);
      expect(buttons(s)).toBe(1);
      s.press('OK');
      expect(s.ob.finished.value).toBe(true);
      expect(chosen).toEqual([]);
    }
  });

  it('keeps the one "Start watching" without a pad, whatever the loader says', async () => {
    const s = setup({ loader: { result: LOCKED } });
    expect(s.ob.parental).toBeNull();
    await toDone(s);
    expect(s.ob.asksPin.value).toBe(false);
    expect(buttons(s)).toBe(1);
    s.press('OK');
    expect(s.ob.finished.value).toBe(true);
  });

  it("asks for the phone's source too", () => {
    const { pad, chosen } = stubPad();
    let added: ((draft: SourceDraft, result: LoadResult) => void) | null = null;
    const s = setup({
      pad,
      pairing: (_nav, done) => {
        added = done;
        return { open: vi.fn(), dispose: vi.fn() } as unknown as Pairing;
      },
    });
    s.press('OK', ...AGREE, 'OK');
    added!({ type: 'm3u', name: 'Phone list', url: 'http://lists.test/a.m3u', epgUrls: [] }, LOCKED);
    expect(s.at()).toBe(`done · actions ${DONE_START}`);
    expect(s.ob.asksPin.value).toBe(true);
    expect(buttons(s)).toBe(2);
    s.press('RIGHT', 'OK');
    expect(chosen).toHaveLength(1);
  });

  it('disposes the pad with onboarding', () => {
    const { pad, stub } = stubPad();
    const s = setup({ pad });
    s.ob.dispose();
    expect(stub.dispose).toHaveBeenCalledTimes(1);
  });
});
