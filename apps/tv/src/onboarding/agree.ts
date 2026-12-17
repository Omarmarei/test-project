import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { TvTexts } from '@lablo/data';
import type { KeyPoint } from '@lablo/protocol/legal-common';
import { keyPoints } from '@lablo/protocol/legal-common';
import { ABROAD_VERSION, POLICY_VERSION, TERMS_VERSION } from '@lablo/protocol/legal-version';
import type { Language, Navigator, ScreenSpec } from '@lablo/ui';
import type { DocPages } from '../legal/doc-page';
import { DOC_SCREEN, createDocPages } from '../legal/doc-page';
import { legalKeys, legalText } from '../legal/legal-text';
import type { AgreeDue } from './questions';

/**
 * The agreement to the terms of use, before anything else this TV is asked:
 *
 *   agree      the ten key points in a list that scrolls, what "I agree" says, "I agree" and "Read
 *              everything"; the focus starts on the first point, so nothing is agreed to unread by a
 *              second press. Changed terms show what changed above the points, and take a "no": with a
 *              licence "Keep the old terms" (never asked again for that version), without one "Not
 *              now", until the notice's days are over and only "I agree" or "Exit" is left
 *   about-doc  the whole text, a section to a page (../legal/doc-page.ts)
 *   abroad     its data may be kept in another country: yes, or no (only where `abroad` says)
 *   abroad-no  why Lablo can't be used there without it: "Back", "Exit"
 *   policy     the privacy policy changed: "OK", or read it
 *
 * Agreeing answers no other question. Each answer is the versions it was given to (`TvTexts`); a "no"
 * to `abroad` is none, and nothing is kept of it.
 */
export const AGREE_SCREEN = 'agree';
export const ABROAD_SCREEN = 'abroad';
export const ABROAD_NO_SCREEN = 'abroad-no';
export const POLICY_SCREEN = 'policy';
/** The agreement's two zones: its points, and its buttons at the end side. */
export const AGREE_POINTS = 'points';
export const AGREE_ACTIONS = 'actions';

/** "Yes", then "No"; on the page after a "no": "Back", then "Exit". On the policy's: "OK", then "Read it". */
export const FIRST_BUTTON = 0;

export type AgreeButton = 'agree' | 'old' | 'later' | 'read' | 'before' | 'exit';

/** The agreement's buttons, in order. `licensed`: this TV has a licence; `before`: the terms until the change are in the app. */
export function agreeButtons(due: AgreeDue, licensed: boolean, before: boolean): AgreeButton[] {
  const buttons: AgreeButton[] = ['agree'];
  if (due !== 'first') {
    if (licensed) buttons.push('old');
    else if (due === 'changed') buttons.push('later');
  }
  buttons.push('read');
  if (due !== 'first' && before) buttons.push('before');
  if (due === 'over' && !licensed) buttons.push('exit');
  return buttons;
}

/** What setup needs to know of the terms. */
export interface TermsHost {
  /** Why the terms are asked about; `null`: this TV has agreed to them, and isn't asked. */
  readonly due: AgreeDue | null;
  /** This TV has a licence, so it may keep older terms. */
  readonly licensed: boolean;
  /** The TV's store's country: it has its own lines in two points. */
  readonly country: ReadonlySignal<string | null>;
  /** Whether this TV has still to say that its data may be kept in another country; read once it has agreed. */
  readonly abroad: () => boolean;
  /** Loads the legal text in a language, before the agreement shows in it. */
  readonly load: (language: Language) => Promise<unknown>;
  /** The terms' page on the website in a language, to print or keep them. */
  readonly page: (language: Language) => string;
}

/** Setup without a host (tests): a first agreement, with the texts in. */
export const NO_TERMS_HOST: TermsHost = {
  due: 'first',
  licensed: false,
  country: signal(null),
  abroad: () => false,
  load: () => Promise.resolve(),
  page: (language) => 'https://lablo.net/terms?lang=' + language,
};

export interface Agreement {
  readonly due: AgreeDue;
  readonly licensed: boolean;
  readonly buttons: readonly AgreeButton[];
  readonly country: ReadonlySignal<string | null>;
  readonly docs: DocPages;
  readonly page: (language: Language) => string;
}

export interface AgreementOptions {
  readonly nav: () => Navigator;
  readonly host: TermsHost;
  /** The language on show. */
  readonly language: () => Language;
  readonly answer: (texts: TvTexts) => void;
  /** The terms, the question about the data's country or the policy's notice were answered: the next screen. */
  readonly next: (answered: 'agree' | 'abroad' | 'policy') => void;
  readonly exit: () => void;
}

/** The agreement's lines in a language: what the last change changed, where it is the reason, then the ten points. */
export function agreeLines(language: Language, due: AgreeDue, country: string | null): KeyPoint[] {
  const keys = legalKeys(language);
  if (keys === null) return [];
  const changed = due === 'first' || keys.changed === undefined || keys.changed.terms === undefined ? [] : keys.changed.terms;
  return changed.map((text): KeyPoint => ({ text, lines: [] })).concat(keyPoints(keys, country));
}

export function createAgreement(options: AgreementOptions): Agreement & { agreeSpec(): ScreenSpec; readonly abroadSpec: ScreenSpec; readonly policySpec: ScreenSpec } {
  const { nav, host, language, answer, next, exit } = options;
  const due = host.due ?? 'first';
  const docs = createDocPages(nav, language);
  const buttons = agreeButtons(due, host.licensed, legalText(language()).before !== undefined);

  const press = (button: AgreeButton | undefined): void => {
    if (button === 'read') docs.open('terms');
    else if (button === 'before') docs.open('before');
    else if (button === 'exit') exit();
    else if (button !== undefined) {
      answer(button === 'agree' ? (due === 'first' ? { agreed: TERMS_VERSION, policy: POLICY_VERSION } : { agreed: TERMS_VERSION }) : button === 'old' ? { kept: TERMS_VERSION } : { later: TERMS_VERSION });
      next('agree');
    }
  };

  const noSpec: ScreenSpec = {
    id: ABROAD_NO_SCREEN,
    zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 2 }],
    onSelect: (focus) => {
      if (focus.index === FIRST_BUTTON) nav().pop();
      else exit();
    },
  };

  return {
    due,
    licensed: host.licensed,
    buttons,
    country: host.country,
    docs,
    page: host.page,
    agreeSpec: () => ({
      id: AGREE_SCREEN,
      zones: [
        { kind: 'list', id: AGREE_POINTS, axis: 'vertical', count: agreeLines(language(), due, null).length, neighbours: { down: AGREE_ACTIONS, end: AGREE_ACTIONS } },
        { kind: 'list', id: AGREE_ACTIONS, axis: 'vertical', count: buttons.length, neighbours: { up: AGREE_POINTS, start: AGREE_POINTS } },
      ],
      onSelect: (focus) => {
        if (focus.zone === AGREE_ACTIONS) press(buttons[focus.index]);
      },
    }),
    abroadSpec: {
      id: ABROAD_SCREEN,
      zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 2 }],
      onSelect: (focus) => {
        if (focus.index !== FIRST_BUTTON) {
          nav().push(noSpec);
          return;
        }
        answer({ abroad: ABROAD_VERSION });
        next('abroad');
      },
    },
    policySpec: {
      id: POLICY_SCREEN,
      zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 2 }],
      onSelect: (focus) => {
        if (focus.index !== FIRST_BUTTON) {
          docs.open('privacy');
          return;
        }
        answer({ policy: POLICY_VERSION });
        next('policy');
      },
    },
  };
}

/** The screens this file adds to setup, for its step dots. */
export const AGREE_SCREENS: readonly string[] = [AGREE_SCREEN, ABROAD_SCREEN, ABROAD_NO_SCREEN, DOC_SCREEN];
