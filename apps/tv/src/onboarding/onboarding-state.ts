import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { TvTexts } from '@lablo/data';
import type { FileFeed } from '@lablo/data/client';
import { fetchedFileFeed } from '@lablo/data/client';
import type { PickedFile, Platform } from '@lablo/platform-api';
import type { EditorBinding, FocusBinding, Language, Navigator, Screen, ScreenSpec, TextEditorOptions } from '@lablo/ui';
import { bindEditor, bindFocus, createNavigator, createTextEditor } from '@lablo/ui';
import type { Refusal } from '../gate/gate-state';
import type { Languages } from '../i18n';
import type { Pairing } from '../pairing/pair-state';
import type { Parental } from '../parental/parental';
import type { Agreement, TermsHost } from './agree';
import { AGREE_SCREENS, NO_TERMS_HOST, createAgreement } from './agree';
import type { FieldId, FormProblems, FormValues, SourceDraft, SourceType } from './form';
import { FIRST_START_FIELDS, checkForm, firstProblem } from './form';
import type { LoadErrorCode, LoadHandle, LoadProgress, LoadResult, SourceLoader } from './loader';
import { LANGUAGES } from './languages';
import { failedLead } from './load-text';
import { LoadError } from './loader';
import type { LookBack, LookBackHost } from './look-back';
import { LOOKING_SCREEN, USED_SCREEN, createLookBack } from './look-back';
import type { SetupQuestion } from './questions';
import type { RestoreCode, RestoreCodeHost } from './restore-code';
import { createRestoreCode } from './restore-code';

/**
 * Onboarding (RELAY step 13a, PLAN 4.4): the first start, on the router's back stack. Back goes
 * one screen back; on the first screen it follows the platform (an exit dialog on Tizen and in
 * the browser, the launcher on webOS).
 *
 *   language  (English / العربية: picking one switches the app to it)
 *   closed    (after the language, where Lablo isn't offered in this TV's country: setup stops)
 *   agree     (the terms: ten key points, "I agree", or the whole text; before anything is sent for
 *              this TV or added to it. `createAgreement`, ./agree.ts, which also has the question
 *              about data kept in another country, where the TV asks it: `abroad`)
 *   used      ("New here" / "I used Lablo on this TV before", which looks for this TV's backup:
 *              `createLookBack`, and its `looking` screen)
 *   trial     (the free trial's use of the TV's ID: start it / not now; only where a rule locks TVs)
 *   choices   ("Your choices": the backup and the usage reports, each off until turned on here)
 *   source    (an Xtream login or an M3U link; or "Use your phone", step 31c2a; or "Restore with a
 *              backup code", step 32d3c)
 *   form      (the fields, then "Add source": checked on the TV first)
 *   pair      (the code and QR code for the phone page: `createPairing`, step 31c2a; once the
 *              phone's source is added, the done screen)
 *   restore-code (the backup code typed: `createRestoreCode`, step 32d3c; a restore starts the
 *              app again on the restored profile)
 *   loading   (progress; on failure "Edit details" / "Try again")
 *   done      (the counts; the new root: Back no longer goes into onboarding). When the source
 *              brought locked groups and no PIN is set (`LoadResult.askPin`, step 38c3), a note
 *              says where a PIN is set, "Start watching" stays first and focused, and "Set a PIN
 *              now" (step 96g1, U2) opens onboarding's own PIN pad (`pad`: the new PIN typed
 *              twice; Back returns here, and once it is kept onboarding is finished)
 *   pin       (the pad over the done screen, step 38c3)
 *
 * Each answer is handed to `answer` as it is given (the profile keeps the language, `tv.answers`
 * the rest), so a relaunch before the source is added starts again in the
 * language picked (`initial`).
 *
 * **A TV that has its source and not its answers** (`ask`: its profile came back from a backup, say)
 * is shown only the questions it misses, in order, the first as the root; the last one's answer
 * finishes onboarding. Changed terms and a changed privacy policy are shown the same way.
 *
 * **Where Lablo isn't offered** (`closed`): a pick of the language shows why setup stops, with the
 * language's button and "Exit". The TV's country or the config may come later: then setup goes back
 * to that screen from wherever it is (each screen ends its own work, as on Back), unless the source
 * is added. A TV asked only its missing questions isn't stopped.
 *
 * The config's `block-new-sources` (step 30c2b, `refusal`): "Add source" and "Try again" read it
 * first. Refused, the loading screen says so at once (`refused`, with the rule's message) and
 * nothing loads; a load that was already running when the rule came finishes.
 */

// (Main and settings.js read the offered languages from ./languages: this file is onboarding.js's.)
export { LANGUAGES, offeredLanguage } from './languages';

/**
 * The language screen's titles (RELAY step 84a2): the TV's language first when it is offered, then
 * the others in the screen's order.
 */
export function titleLanguages(tv: Language, offered: readonly Language[] = LANGUAGES): Language[] {
  const titles: Language[] = offered.indexOf(tv) === -1 ? [] : [tv];
  for (let i = 0; i < offered.length; i++) if (offered[i] !== tv) titles.push(offered[i]!);
  return titles;
}

export const SOURCE_TYPES: readonly SourceType[] = ['xtream', 'm3u'];

/**
 * A row of the source screen: a type's form, "Use your phone" (step 31c2a), "A file on this phone"
 * (step 103a2b), "Restore with a backup code" (step 32d3c).
 */
export type SourceRow = SourceType | 'phone' | 'file' | 'restore';

/**
 * The source screen's rows, in screen order: "Use your phone" first when the app can pair (step
 * 96f1, S1: the easiest way, so it has the first focus), then the types, then a file on the phone
 * where it has a file picker, then the code.
 */
export function sourceRows(pairing: boolean, restore: boolean, file = false): SourceRow[] {
  const rows: SourceRow[] = pairing ? ['phone'] : [];
  rows.push(...SOURCE_TYPES);
  if (file) rows.push('file');
  if (restore) rows.push('restore');
  return rows;
}

/** A picked file's name as its source's: without its playlist ending (`My list.m3u8` is `My list`), never empty. */
export function pickedName(name: string): string {
  const bare = name.trim().replace(/\.(m3u8?|txt)$/i, '').trim();
  return bare === '' ? name.trim() : bare;
}

/**
 * The source of a file picked on the phone (step 103a2b): an M3U file, read once from the address
 * the shell serves it at, as a phone's file is from the pairing session. Its feed fails as the
 * load's `file` (the file is gone, or the shell couldn't read it).
 */
export function pickedDraft(picked: PickedFile, feed: (url: string, size: number) => Promise<FileFeed> = fetchedFileFeed): SourceDraft {
  return {
    type: 'm3u-file',
    name: pickedName(picked.name),
    named: true,
    epgUrls: [],
    file: () =>
      feed(picked.url, picked.size).catch(() => {
        throw new LoadError('file');
      }),
  };
}

/** The DOM id of a field's input (the text editor finds it by this). */
export function fieldDomId(id: FieldId): string {
  return `onboarding-${id}`;
}

export type LoadState =
  | { readonly status: 'idle' }
  | { readonly status: 'running'; readonly progress: LoadProgress | null }
  | { readonly status: 'failed'; readonly code: LoadErrorCode; readonly httpStatus: number | null }
  /** The config's kill rule refused the source before anything loaded (step 30c2b). */
  | { readonly status: 'refused'; readonly refusal: Refusal }
  | { readonly status: 'done'; readonly result: LoadResult };

export interface Onboarding {
  readonly nav: Navigator;
  readonly binding: FocusBinding;
  readonly editor: EditorBinding;
  /** The first screen: the language's (the root until the source is added), or the first question asked alone. */
  readonly home: Screen;
  /** The root screen: the first screen, then the done screen once the source is added. */
  readonly root: ReadonlySignal<Screen>;
  /** The languages the first screen offers, in its order. */
  readonly offered: readonly Language[];
  /** The language picked on the first screen (or saved by an earlier start); `null`: the TV's shows. */
  readonly language: ReadonlySignal<Language | null>;
  /** "Is Lablo new on this TV?" and its look-up, when the app can look for a backup. */
  readonly lookBack: LookBack | null;
  /** The weeks of the free trial the trial's question names (0: under one). */
  readonly trialWeeks: ReadonlySignal<number>;
  /** "Your choices": each row as it stands, off until it is turned on here. */
  readonly choices: { readonly backup: ReadonlySignal<boolean>; readonly reports: ReadonlySignal<boolean> };
  /** The terms' screens. */
  readonly agreement: Agreement;
  /** Only the questions this TV misses are asked (`OnboardingOptions.ask`): it had Lablo before. */
  readonly asking: boolean;
  readonly type: ReadonlySignal<SourceType>;
  readonly values: ReadonlySignal<FormValues>;
  /** The fields the last "Add source" refused. A field's problem clears when it changes. */
  readonly problems: ReadonlySignal<FormProblems>;
  /** The source being added. */
  readonly draft: ReadonlySignal<SourceDraft | null>;
  readonly load: ReadonlySignal<LoadState>;
  /** "Start watching" was pressed on the last screen, or the last question asked alone was answered. */
  readonly finished: ReadonlySignal<boolean>;
  /** The pairing screen, when the app can pair (step 31c2a): the source screen's third row. */
  readonly pairing: Pairing | null;
  /** The backup code's screen, when the app can restore (step 32d3c): the source screen's last row. */
  readonly restoreCode: RestoreCode | null;
  /** The source screen has "A file on this phone" (step 103a2b): the platform has a file picker. */
  readonly pickFile: boolean;
  /** The PIN pad of the done screen's "Set a PIN" (step 38c3), when the app gives one. */
  readonly parental: Parental | null;
  /** The done screen offers "Set a PIN" and "Later" (step 38c3): the source brought locked groups, no PIN is set, and there is a pad. */
  readonly asksPin: ReadonlySignal<boolean>;
  readonly exitRequested: ReadonlySignal<boolean>;
  setValue(id: FieldId, value: string): void;
  /** Focuses the TV's language on the first screen (the device info arrives after the first render). */
  preselect(language: Language): void;
  dispose(): void;
}

/** An answer as it is given: the language, what was said to which texts, the trial's, "Your choices" (both at once). */
export interface OnboardingAnswer {
  readonly language?: Language;
  readonly texts?: TvTexts;
  readonly trialId?: boolean;
  readonly choices?: { readonly backup: boolean; readonly reports: boolean };
}

export interface OnboardingOptions {
  /** `touch`'s file picker gives the source screen "A file on this phone" (step 103a2b). */
  readonly platform: Pick<Platform, 'rootBackPolicy' | 'exitApp' | 'textKey' | 'onSoftKeyboard' | 'touch'>;
  readonly loader: SourceLoader;
  /** Called with each answer as it is given (the app saves it in the profile). */
  readonly answer?: (answer: OnboardingAnswer) => void;
  /** The answers saved by an earlier start that didn't finish: the language is shown and focused. */
  readonly initial?: { readonly language: Language | null };
  /** The languages the first screen offers, in its order (default `LANGUAGES`; tests offer others). */
  readonly offered?: readonly Language[];
  /**
   * The catalogs (RELAY step 84a2): a pick whose catalog isn't in waits for its file, so the next
   * screen paints in it. A newer pick, Back to the exit dialog, or `dispose` while it loads drops
   * it. Without them a pick goes on at once.
   */
  readonly catalogs?: Languages;
  /** Finds a field's input (tests); default `document.getElementById`. */
  readonly find?: TextEditorOptions['find'];
  /** The clock (the click pairing, in the navigator and the editor). */
  readonly now?: () => number;
  /** The config's rule refusing new sources (step 30c2b): read at "Add source" and "Try again". */
  readonly refusal?: ReadonlySignal<Refusal | null>;
  /**
   * Makes the pairing screen on onboarding's navigator (step 31c2a); `added` takes onboarding to
   * its done screen. Without it the source screen has its two rows only.
   */
  readonly pairing?: (nav: Navigator, added: (draft: SourceDraft, result: LoadResult) => void) => Pairing;
  /**
   * The backup code's restore (step 32d3c): the request's build half, the data engine, the
   * refresh slot's wait and the restart. Without it the source screen has no "Restore" row.
   */
  readonly restoreCode?: RestoreCodeHost;
  /**
   * Makes the PIN pad on onboarding's navigator (step 38c3: parental control without a lifecycle).
   * Without it the done screen never offers "Set a PIN".
   */
  readonly pad?: (nav: Navigator) => Parental;
  /**
   * The weeks of the free trial a "Not now" to the TV's ID costs (main's `trialWeeks`): `null` where
   * none is at stake, so it isn't asked about; `undefined` while the config isn't known, which the
   * screen before the question waits for (`TRIAL_WAIT_MS` at most, then `unknown`). Without it none is at stake.
   */
  readonly trial?: { readonly weeks: ReadonlySignal<number | null | undefined>; readonly unknown: number | null };
  /** The look-up behind "I used Lablo on this TV before". Without it that screen isn't shown. */
  readonly lookBack?: LookBackHost;
  /** Lablo isn't offered in this TV's country (main's `notOffered`): setup stops after the language. Without it, never. */
  readonly closed?: ReadonlySignal<boolean>;
  /** The terms (default: a first agreement whose text is in, for tests). */
  readonly terms?: TermsHost;
  /** Only these questions, for a TV that has its source (`missingQuestions`). */
  readonly ask?: readonly SetupQuestion[];
  /** Runs `run` after `ms` (default `setTimeout`), answering what stops it. */
  readonly later?: (run: () => void, ms: number) => () => void;
}

/** The screen before the trial's question waits this long at most for the config, to know whether a trial is at stake. */
export const TRIAL_WAIT_MS = 2_000;

/** Why setup stops, where Lablo isn't offered: its two buttons. */
export const CLOSED_SCREEN = 'closed';
export const CLOSED_LANGUAGE = 0;
export const CLOSED_EXIT = 1;

/** The trial's question: its two buttons. */
export const TRIAL_SCREEN = 'trial';
export const TRIAL_START = 0;
/** "Your choices": the rows, then "Continue", which has the first focus. */
export const CHOICES_SCREEN = 'choices';
export const CHOICE_ROWS = 'rows';
export const CHOICE_BACKUP = 0;
export const CHOICE_REPORTS = 1;

/**
 * The done screen's buttons with the prompt (step 96g1, U2): "Start watching" first and focused,
 * so OK always starts watching, then "Set a PIN now".
 */
export const DONE_START = 0;
export const DONE_SET_PIN = 1;

/** Setup's steps as its dots count them (step 96g4, S7): language, the terms, new here, what this TV allows, source, done. */
export const SETUP_STEPS = 6;

/**
 * The step (1 to `SETUP_STEPS`) a setup screen belongs to: the source's form, its loading and its
 * failure, the phone's pairing screen and the backup code's all count as "source" (5).
 */
export function setupStep(screen: string): number {
  if (screen === 'language' || screen === CLOSED_SCREEN) return 1;
  if (AGREE_SCREENS.indexOf(screen) !== -1) return 2;
  if (screen === USED_SCREEN || screen === LOOKING_SCREEN) return 3;
  if (screen === TRIAL_SCREEN || screen === CHOICES_SCREEN) return 4;
  if (screen === 'done') return SETUP_STEPS;
  return 5;
}

const ONE: ScreenSpec['zones'] = [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 1 }];
const TWO: ScreenSpec['zones'] = [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 2 }];

function formZones(type: SourceType): ScreenSpec['zones'] {
  return [
    { kind: 'list', id: 'fields', axis: 'vertical', count: FIRST_START_FIELDS[type].length, neighbours: { down: 'actions' } },
    { kind: 'list', id: 'actions', axis: 'horizontal', count: 1, neighbours: { up: 'fields' } },
  ];
}

export function createOnboarding(options: OnboardingOptions): Onboarding {
  const { platform, loader } = options;
  const answer = options.answer ?? ((): void => undefined);
  const offered = options.offered ?? LANGUAGES;
  const saved = options.initial?.language ?? null;
  const language = signal<Language | null>(saved !== null && offered.indexOf(saved) !== -1 ? saved : null);
  const ask = options.ask ?? [];
  const asking = ask.length > 0;
  const trial = options.trial ?? { weeks: signal<number | null | undefined>(null), unknown: null };
  const trialWeeks = signal(0);
  const backup = signal(false);
  const reports = signal(false);
  const later =
    options.later ??
    ((run: () => void, ms: number) => {
      const timer = setTimeout(run, ms);
      return () => clearTimeout(timer);
    });
  /** The wait for the config before the trial's question, and the screen it waits on. */
  let waiting: { readonly screen: Screen; stop(): void } | null = null;
  const type = signal<SourceType>('xtream');
  const values = signal<FormValues>({});
  const problems = signal<FormProblems>({});
  const draft = signal<SourceDraft | null>(null);
  const load = signal<LoadState>({ status: 'idle' });
  const finished = signal(false);
  const asksPin = signal(false);
  const exitRequested = signal(false);

  /** The load running, if any: answers from an older one are dropped. */
  let current: { handle: LoadHandle | null } | null = null;
  let loading: Screen | null = null;
  /** Counts the language screen's picks: a pick waiting for its file goes on only while it is the last. */
  let picks = 0;
  let disposed = false;

  /** Stops the running load, if any; its answer will never land. */
  const cancelLoad = (): void => {
    if (current === null) return;
    current.handle?.cancel();
    current = null;
    load.value = { status: 'idle' };
  };

  const startLoad = (source: SourceDraft): void => {
    cancelLoad();
    const mine: { handle: LoadHandle | null } = { handle: null };
    current = mine;
    load.value = { status: 'running', progress: null };
    // A loader may report progress before start() returns: `mine` is current already.
    const handle = loader.start(source, (progress) => {
      if (current === mine) load.value = { status: 'running', progress };
    });
    mine.handle = handle;
    handle.done.then(
      (result) => {
        if (current !== mine) return;
        current = null;
        load.value = { status: 'done', result };
        // The source is added: onboarding leaves the back stack.
        showDone(result);
      },
      (error: unknown) => {
        if (current !== mine) return;
        current = null;
        const failure = error instanceof LoadError ? error : new LoadError('other');
        load.value = { status: 'failed', code: failure.code, httpStatus: failure.status };
        loading?.update(TWO[0]!);
        // "Try again" leads when a second try may work, else "Edit details" (S8, step 96g2).
        loading?.focus('actions', failedLead(failure.code));
      },
    );
  };

  /** Loads `source`, unless the config refuses new sources: then the screen says so with its two buttons. */
  const begin = (source: SourceDraft): void => {
    const refusal = options.refusal === undefined ? null : options.refusal.peek();
    if (refusal === null) {
      loading?.update(ONE[0]!);
      startLoad(source);
      return;
    }
    load.value = { status: 'refused', refusal };
    loading?.update(TWO[0]!);
    loading?.focus('actions', 0);
  };

  const loadingSpec: ScreenSpec = {
    id: 'loading',
    zones: ONE,
    onIntent: (intent) => {
      if (intent === 'BACK') cancelLoad();
      return false;
    },
    onSelect: (focus) => {
      const state = load.value;
      if (state.status === 'failed' || state.status === 'refused') {
        if (focus.index === 1 && draft.value !== null) {
          begin(draft.value);
          return;
        }
        nav.pop();
        return;
      }
      // Cancel.
      cancelLoad();
      nav.pop();
    },
  };

  /** The done screen as the new root: "Start watching" finishes; with the prompt, "Set a PIN now" opens the pad (Back returns here). */
  const showDone = (result: LoadResult): void => {
    const prompt = result.askPin === true && parental !== null;
    asksPin.value = prompt;
    root.value = nav.reset({
      id: 'done',
      zones: prompt ? TWO : ONE,
      onSelect: (focus) => {
        if (prompt && focus.index === DONE_SET_PIN) {
          parental!.choose(() => {
            finished.value = true;
          });
          return;
        }
        finished.value = true;
      },
    });
  };

  const submit = (): void => {
    const fields = FIRST_START_FIELDS[type.value];
    const checked = checkForm(type.value, values.value, fields);
    problems.value = checked.problems;
    if (checked.draft === null) {
      const first = firstProblem(type.value, checked.problems, fields);
      if (first >= 0) nav.top.focus('fields', first);
      return;
    }
    draft.value = checked.draft;
    textEditor.close();
    loading = nav.push(loadingSpec);
    begin(checked.draft);
  };

  const formSpec = (source: SourceType): ScreenSpec => ({
    id: 'form',
    zones: formZones(source),
    onSelect: (focus) => {
      if (focus.zone === 'actions') {
        submit();
        return;
      }
      const field = FIRST_START_FIELDS[source][focus.index];
      if (field !== undefined) textEditor.open(fieldDomId(field.id));
    },
  });

  // A TV's build folds it away (`__PLATFORM__` is a literal there), and with it the file's feed:
  // the modules it brings would sit in their main.js.
  const pickFile = __PLATFORM__ === 'android' || __PLATFORM__ === 'browser' ? platform.touch?.pickFile : undefined;
  const rows = sourceRows(options.pairing !== undefined, options.restoreCode !== undefined, pickFile !== undefined);
  /** "A file on this phone" (step 103a2b): the system's picker, then the picked file loads as a typed source does. */
  const pickSource = (pick: () => Promise<PickedFile | null>): void => {
    const from = nav.top;
    void pick().then((picked) => {
      // Backed out, or setup moved on meanwhile (Back, a dispose): nothing.
      if (picked === null || disposed || nav.top !== from) return;
      const source = pickedDraft(picked);
      draft.value = source;
      loading = nav.push(loadingSpec);
      begin(source);
    });
  };
  const sourceSpec: ScreenSpec = {
    id: 'source',
    zones: [{ kind: 'list', id: 'types', axis: 'vertical', count: rows.length }],
    onSelect: (focus) => {
      const row = rows[focus.index] ?? 'xtream';
      // The rows after the types: "Use your phone", "Restore with a backup code".
      if (row === 'phone') {
        pairing?.open();
        return;
      }
      if (row === 'restore') {
        restoreCode?.open();
        return;
      }
      if (row === 'file') {
        if (pickFile !== undefined) pickSource(pickFile);
        return;
      }
      const picked = row;
      type.value = picked;
      problems.value = {};
      nav.push(formSpec(picked));
    },
  };

  /** The screen of a question asked alone. */
  const specOf = (question: SetupQuestion): ScreenSpec =>
    question === 'agree' ? agreement.agreeSpec() : question === 'abroad' ? agreement.abroadSpec : question === 'policy' ? agreement.policySpec : question === 'trialId' ? trialSpec : choicesSpec;
  const pushAsked = (question: SetupQuestion): void => {
    if (question === 'choices') pushChoices();
    else nav.push(specOf(question));
  };

  /** After `question`: the next one asked alone, or the end of them. */
  const askNext = (question: SetupQuestion): void => {
    const after = ask[ask.indexOf(question) + 1];
    if (after === undefined) finished.value = true;
    else pushAsked(after);
  };

  const choicesSpec: ScreenSpec = {
    id: CHOICES_SCREEN,
    zones: [
      { kind: 'list', id: CHOICE_ROWS, axis: 'vertical', count: 2, neighbours: { down: 'actions' } },
      { kind: 'list', id: 'actions', axis: 'horizontal', count: 1, neighbours: { up: CHOICE_ROWS } },
    ],
    initial: 'actions',
    onSelect: (focus) => {
      if (focus.zone === CHOICE_ROWS) {
        const row = focus.index === CHOICE_BACKUP ? backup : reports;
        row.value = !row.value;
        return;
      }
      answer({ choices: { backup: backup.value, reports: reports.value } });
      if (asking) askNext('choices');
      else nav.push(sourceSpec);
    },
  };

  const trialSpec: ScreenSpec = {
    id: TRIAL_SCREEN,
    zones: TWO,
    onSelect: (focus) => {
      answer({ trialId: focus.index === TRIAL_START });
      if (asking) askNext('trialId');
      else pushChoices();
    },
  };

  /** "Continue" has the focus; UP from it goes to the row above it, not the first. */
  const pushChoices = (): void => nav.push(choicesSpec).remember(CHOICE_ROWS, CHOICE_REPORTS);

  /** The trial's question where one is at stake, else "Your choices". */
  const askFrom = (weeks: number | null): void => {
    if (weeks === null) {
      pushChoices();
      return;
    }
    trialWeeks.value = weeks;
    nav.push(trialSpec);
  };

  /** From the screen on top to the trial's question or "Your choices", once the config says whether a trial is at stake. */
  const toTrial = (): void => {
    const screen = nav.top;
    if (waiting !== null) {
      if (waiting.screen === screen) return;
      waiting.stop();
    }
    const known = trial.weeks.peek();
    if (known !== undefined) {
      askFrom(known);
      return;
    }
    // The config first: where no rule locks the TV there is no trial to ask about. Back meanwhile drops it.
    const go = (weeks: number | null): void => {
      waiting?.stop();
      if (!disposed && nav.top === screen) askFrom(weeks);
    };
    const stopTimer = later(() => go(trial.unknown), TRIAL_WAIT_MS);
    const unsubscribe = trial.weeks.subscribe((weeks) => {
      if (weeks !== undefined) go(weeks);
    });
    waiting = {
      screen,
      stop() {
        waiting = null;
        stopTimer();
        unsubscribe();
      },
    };
  };

  const leave = (): void => {
    exitRequested.value = true;
    platform.exitApp();
  };
  const closedSpec: ScreenSpec = {
    id: CLOSED_SCREEN,
    zones: TWO,
    onSelect: (focus) => {
      if (focus.index === CLOSED_EXIT) leave();
      else nav.pop();
    },
  };
  /** Back to the language, then why setup stops. On the language's screen itself (or its exit dialog) the pick says it. */
  const stopSetup = (): void => {
    if (asking || root.peek() !== home || nav.top === home || nav.top.id === CLOSED_SCREEN || nav.top.id === 'exit') return;
    textEditor.close();
    // Each screen ends its own work on Back (a load, a phone's code, a look-up); some take two.
    for (let left = 2 * nav.snapshot().depth; left > 0 && nav.top !== home; left--) nav.handle('BACK');
    // (A restore that has just ended starts the app again: it keeps its screen.)
    if (nav.top === home) nav.push(closedSpec);
  };

  const lookBack = options.lookBack === undefined ? null : createLookBack(() => nav, options.lookBack, toTrial);

  /** After the terms (and the question about the data's country, where it is asked): "Is Lablo new on this TV?", else the trial. */
  const afterTerms = (): void => {
    if (lookBack === null) toTrial();
    else nav.push(lookBack.spec);
  };
  const terms = options.terms ?? NO_TERMS_HOST;
  const agreement = createAgreement({
    nav: () => nav,
    host: terms,
    language: () => language.peek() ?? 'en',
    // (A second press while the config is waited for is the same answer.)
    answer: (texts) => {
      if (waiting === null || waiting.screen !== nav.top) answer({ texts });
    },
    next: (answered) => {
      // The TV's country may have come since the questions were counted.
      if (answered === 'agree' && ask.indexOf('abroad') === -1 && terms.abroad()) nav.push(agreement.abroadSpec);
      else if (asking) askNext(answered === 'abroad' && ask.indexOf('abroad') === -1 ? 'agree' : answered);
      else afterTerms();
    },
    exit: leave,
  });

  const languageSpec: ScreenSpec = {
    id: 'language',
    zones: [{ kind: 'list', id: 'languages', axis: 'horizontal', count: offered.length }],
    onSelect: (focus) => {
      const picked = offered[focus.index] ?? 'en';
      const pick = ++picks;
      const go = (): void => {
        language.value = picked;
        answer({ language: picked });
        if (options.closed?.peek() === true) nav.push(closedSpec);
        else if (terms.due !== null) nav.push(agreement.agreeSpec());
        else if (terms.abroad()) nav.push(agreement.abroadSpec);
        else afterTerms();
      };
      const catalogs = options.catalogs;
      const ready = catalogs === undefined || catalogs.has(picked);
      if (ready && options.terms === undefined) {
        go();
        return;
      }
      // Its files first (step 84a2), so the next screen never paints in the language before; a catalog
      // that fails shows English, and the saved pick asks for the file again at the next start. With
      // no terms to show nothing can be agreed to: the pick stays, and the next press asks again.
      void (ready ? Promise.resolve(picked) : catalogs!.load(picked))
        .then((shown) => terms.load(shown))
        .then(
          () => {
            if (!disposed && pick === picks && nav.top === home) go();
          },
          (error: unknown) => console.warn('The terms did not load', error),
        );
    },
  };
  if (asking) trialWeeks.value = trial.weeks.peek() ?? trial.unknown ?? 0;

  const nav = createNavigator({
    root: asking ? specOf(ask[0]!) : languageSpec,
    rootBack: platform.rootBackPolicy(),
    now: options.now,
    exit: leave,
    exitDialog: () => {
      nav.push({
        id: 'exit',
        zones: TWO,
        onSelect: (focus) => {
          // The browser can't close its tab, so the dialog closes either way.
          if (focus.index === 1) leave();
          nav.pop();
        },
      });
    },
  });

  /** The phone's source was added (step 31c2a): onboarding leaves the back stack, as after a load. */
  const pairAdded = (source: SourceDraft, result: LoadResult): void => {
    draft.value = source;
    load.value = { status: 'done', result };
    showDone(result);
  };
  const pairing = options.pairing === undefined ? null : options.pairing(nav, pairAdded);
  const parental = options.pad === undefined ? null : options.pad(nav);

  const textEditor = createTextEditor({ platform, nav, find: options.find, now: options.now });
  const editor = bindEditor(textEditor);
  const restoreCode = options.restoreCode === undefined ? null : createRestoreCode({ nav, editor: textEditor, host: options.restoreCode });
  const binding = bindFocus(nav);
  const home = nav.top;
  const root = signal<Screen>(home);
  const unwatchClosed = options.closed?.subscribe((closed) => {
    if (closed) stopSetup();
  });
  if (home.id === CHOICES_SCREEN) home.remember(CHOICE_ROWS, CHOICE_REPORTS);
  if (language.value !== null && !asking) home.focus('languages', offered.indexOf(language.value));

  return {
    nav,
    binding,
    editor,
    home,
    root,
    offered,
    language,
    lookBack,
    trialWeeks,
    choices: { backup, reports },
    agreement,
    asking,
    type,
    values,
    problems,
    draft,
    load,
    finished,
    exitRequested,
    pairing,
    restoreCode,
    pickFile: pickFile !== undefined,
    parental,
    asksPin,
    setValue(id: FieldId, value: string): void {
      values.value = { ...values.value, [id]: value };
      if (problems.value[id] !== undefined) {
        const rest: FormProblems = { ...problems.value };
        delete rest[id];
        problems.value = rest;
      }
    },
    preselect(device: Language): void {
      if (asking || nav.top !== home || language.value !== null) return;
      home.focus('languages', Math.max(0, offered.indexOf(device)));
    },
    dispose(): void {
      disposed = true;
      unwatchClosed?.();
      waiting?.stop();
      lookBack?.dispose();
      cancelLoad();
      pairing?.dispose();
      restoreCode?.dispose();
      parental?.dispose();
      editor.dispose();
      textEditor.dispose();
      binding.dispose();
    },
  };
}
