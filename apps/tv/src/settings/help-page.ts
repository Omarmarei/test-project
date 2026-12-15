import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { Navigator, Screen } from '@lablo/ui';
import type { ReportState } from './diag-report';
import type { HelpAction, HelpTopic } from './help-text';
import { HELP_ACTIONS, HELP_TOPICS, helpTopics } from './help-text';
import { SETTINGS_VISIBLE } from './settings-window';

/**
 * Settings › "Help" (RELAY step 40c; as "how do I…" since step 96r1): a list of topics, each with
 * a line under its name as the settings rows have, scrolled in the settings list's window; OK on
 * one opens its page (the words: i18n/help-<language>.ts) with "Close", and before it, on three of
 * them, the button that does the topic's step (`HELP_ACTIONS`, step 96r2). Back closes a page,
 * then the list.
 *
 * A page too long for the screen (the error codes; more of them with larger text) shows in parts of
 * whole blocks: Down and Up (and the pointer's wheel, which are the same Intents) turn them. The
 * page measures itself once drawn (HelpPage.tsx, `helpParts`) and says how many there are.
 *
 * The support topic follows the report (`report`: the settings row's state): sending, the code it
 * gave since Settings was opened, or that it wasn't sent.
 *
 * Over the player (`openOver`, step 96r2): the error card's "Help" opens one topic's page alone,
 * with "Close" only. Its step would put a second page over the player, and the connection check's
 * test stream plays on the player under it. Back returns to the card; STOP closes the player too.
 *
 * Main-safe as the settings are: no `trim`, `.sort(`, regex or object spread.
 */

export const HELP_SCREEN = 'help';
export const HELP_TOPIC_SCREEN = 'help-topic';

export interface HelpOptions {
  readonly nav: Navigator;
  /** The report to support's state (the settings row's); `null` without one. */
  readonly report: ReadonlySignal<ReportState> | null;
  /** What `action`'s button runs; `null`: this app has no such page, and the topic no such button. */
  readonly act: (action: HelpAction) => (() => void) | null;
  /** Whether the settings list shows this row now: its topic is listed with it (`helpTopics`). */
  readonly listed: (row: 'prayer' | 'licence') => boolean;
}

/** A part of a topic's page: its blocks `from` to `to` (exclusive), and where the first one starts. */
export interface HelpPart {
  readonly from: number;
  readonly to: number;
  readonly top: number;
}

/** The parts of a page whose blocks have these `boxes` (top and bottom, in px) in a body `height` tall: as many whole blocks as fit, at least one. */
export function helpParts(boxes: ReadonlyArray<{ readonly top: number; readonly bottom: number }>, height: number): HelpPart[] {
  const parts: HelpPart[] = [];
  let from = 0;
  for (let i = 1; i <= boxes.length; i++) {
    // A pixel's grace: the boxes are whole pixels of fractional lines.
    if (i < boxes.length && boxes[i]!.bottom - boxes[from]!.top <= height + 1) continue;
    parts.push({ from, to: i, top: boxes[from]!.top });
    from = i;
  }
  return parts.length > 0 ? parts : [{ from: 0, to: 0, top: 0 }];
}

export interface HelpPage {
  /** The topics listed, as at the last opening. */
  readonly topics: readonly HelpTopic[];
  /** The topic on the open topic page. */
  readonly topic: ReadonlySignal<HelpTopic>;
  /** The part of its page in view, and how many there are. */
  readonly part: ReadonlySignal<number>;
  readonly parts: ReadonlySignal<number>;
  /** The page drew itself in this many parts. */
  measured(parts: number): void;
  /** Turns the open page's part by one, within its parts. */
  turn(by: 1 | -1): void;
  /** The open page's first button, before "Close" (`null`: "Close" alone). */
  readonly action: ReadonlySignal<HelpAction | null>;
  readonly report: ReadonlySignal<ReportState> | null;
  /** The page last opened is over the player (`openOver`). */
  readonly over: ReadonlySignal<boolean>;
  /** Opens the list of topics. */
  open(): void;
  /** Opens a topic's page. */
  openTopic(topic: HelpTopic): void;
  /** Opens a topic's page over the player; `stop` runs on STOP, once it closed. */
  openOver(topic: HelpTopic, stop: () => void): void;
  /** Closes the page `openOver` opened, if it shows (the player closing, or its card going). */
  closeOver(): void;
}

export function createHelpPage(options: HelpOptions): HelpPage {
  const { nav } = options;
  const topic = signal<HelpTopic>(HELP_TOPICS[0]!);
  const part = signal(0);
  const parts = signal(1);
  const action = signal<HelpAction | null>(null);
  const over = signal(false);
  let topics: readonly HelpTopic[] = HELP_TOPICS;
  let shown: Screen | null = null;
  const turn = (by: 1 | -1): void => {
    const next = part.peek() + by;
    if (next >= 0 && next < parts.peek()) part.value = next;
  };
  const closeOver = (): void => {
    if (over.peek() && shown !== null && shown.open && nav.top === shown) nav.pop();
  };
  /** `stop`: over the player, what STOP runs; `null` from the list. */
  const show = (chosen: HelpTopic, stop: (() => void) | null): void => {
    const step = stop === null ? HELP_ACTIONS[chosen] : undefined;
    const run = step === undefined ? null : options.act(step);
    topic.value = chosen;
    part.value = 0;
    parts.value = 1;
    action.value = step === undefined || run === null ? null : step;
    over.value = stop !== null;
    shown = nav.push({
      id: HELP_TOPIC_SCREEN,
      zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: run === null ? 1 : 2 }],
      onIntent: (intent) => {
        if (intent === 'STOP' && stop !== null) {
          closeOver();
          stop();
          return true;
        }
        if (intent !== 'DOWN' && intent !== 'UP') return false;
        turn(intent === 'DOWN' ? 1 : -1);
        return true;
      },
      onSelect: (focus) => {
        if (run !== null && focus.index === 0) run();
        else nav.pop();
      },
    });
  };
  const openTopic = (chosen: HelpTopic): void => show(chosen, null);
  return {
    get topics() {
      return topics;
    },
    topic,
    part,
    parts,
    measured(count): void {
      parts.value = count;
      // Fewer parts than the one in view (the text size or the words changed under it): the last one.
      if (part.peek() >= count) part.value = count - 1;
    },
    turn,
    action,
    report: options.report,
    over,
    open(): void {
      topics = helpTopics(options.listed);
      nav.push({
        id: HELP_SCREEN,
        zones: [{ kind: 'list', id: 'topics', axis: 'vertical', count: topics.length, visible: SETTINGS_VISIBLE }],
        onSelect: (focus) => {
          const chosen = topics[focus.index];
          if (chosen !== undefined) openTopic(chosen);
        },
      });
    },
    openTopic,
    openOver: show,
    closeOver,
  };
}
