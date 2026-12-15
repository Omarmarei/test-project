import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { CatalogItem, ContentKey } from '@lablo/core';
import type { GuideScanRequest, LoadedProfile, ProfileEdit } from '@lablo/data';
import type { Follow, KeyItemsRequest, ProgrammeMatch } from '@lablo/data/client';
import { MAX_FOLLOWS, followText, followsOf, sameFollow, titleFollow } from '@lablo/data/client';
import type { Platform } from '@lablo/platform-api';
import type { EditorBinding, Focus, Navigator, Screen, TextEditorOptions, ZoneSpec } from '@lablo/ui';
import { bindEditor, createTextEditor } from '@lablo/ui';
import type { GuideTextMatches } from '../data/engine';
import type { Details, DetailsEngine, DetailsReminders } from '../guide/programme-details';
import { createDetails } from '../guide/programme-details';
import { KEY_BATCH } from '../live/live-state';
import type { ArchiveProgramme } from '../player/catchup';
import { canWatchFromStart } from '../player/catchup';
import { storedSources } from '../onboarding/engine-loader';
import { localDay } from '../reminders/local-day';
import { GROUPS_VISIBLE } from './groups-state';

/**
 * Settings › "My teams" (RELAY step 68d1, PLAN-2 §6.7 "Follow my team"; architecture.md "Built in
 * step 68d1"): the texts the user follows, each with the programmes to come whose titles hold its
 * words (the engine's `guideMatches`, step 68c), pushed on the live navigator from the settings
 * screen.
 *
 *   follows      rows  (row 0 "Add a team or show", then a row per text in the order added)
 *   follow-add   field, actions  ("Follow", "Cancel": the add dialog, over the page)
 *   follow       rows  (one text: row 0 "Remind me of all", row 1 "Stop following", then its matches by day)
 *
 * - **The texts** are the profile's `follows` (step 68d1, at most `MAX_FOLLOWS`), read at each
 *   opening, then one `guideMatches` for every text (the extras worker's cache makes a text
 *   scanned before cheap). An added text scans again. An answer for an earlier opening, or an
 *   earlier scan, is dropped.
 * - **Add** (row 0) opens the dialog, unless `MAX_FOLLOWS` are followed (the row says so). Its
 *   field types with the app's keyboard (the channel editor's form: `createTextEditor`). "Follow"
 *   takes the text as `followText` leaves it: empty says so; one followed already (case ignored)
 *   closes the dialog on that text's row; else the profile's edit, then the new row is focused and
 *   the page scans again. An edit answering `false` (the profile changed under the page) reads the
 *   texts again and closes; a failed one says so.
 * - **OK on a text** opens its page: its matches from the page's answer (no scan of its own), each
 *   whose channel the worker gives (the stored sources' `itemsByKey`, `KEY_BATCH` keys a call: a
 *   channel gone or locked now is left out, as on the Reminders page). The focus starts on the
 *   first match, or on the switch when there is none, and moves there when the rows come in
 *   before any key was pressed. Each row knows its local day relative to the scan's (`days`) and
 *   whether it is its day's first (`first`): the view names the day on that row only.
 * - **"Remind me of all"** (step 68e1, row 0): OK flips the text's switch in the profile (as Stop's
 *   edit: one at a time; an answer `false` reads the texts again; a failure shows on its row). Once
 *   it is on, main adds the reminders (`host.remindAll`), even when Back left the page meanwhile.
 * - **Stop following** takes the text out (no question: adding it back is quick) and goes back to
 *   the texts, the focus on the row that takes its place (there too when Back left the page before
 *   the edit landed).
 * - **OK on a match** (step 68d2, with main's `host`) opens the guide's details over the page, under
 *   its own id (`FOLLOW_DETAILS`), the buttons by the clock at OK (the page doesn't tick): to come,
 *   "Remind me", "Watch the channel", "Close"; on air, "Watch live", then "Start over" when the
 *   channel's archive holds it from its start (the channel's item, kept from the names' read);
 *   ended meanwhile, the guide's past programme's. Never "Guide channel". Watch and Start over go
 *   to `host.watch` once the dialog has closed: the player opens over the page, and Back from it
 *   returns here. Nothing while "Stop following" is out (its answer leaves the page).
 * - `pending` counts the reads and edits in flight: 0 means the page is settled (e2e).
 */

export const FOLLOWS_SCREEN = 'follows';
/** The add dialog over the page. */
export const FOLLOW_ADD = 'follow-add';
/** One text's page. */
export const FOLLOW_SCREEN = 'follow';
/** A match's details over a text's page (step 68d2): the guide's dialog under its own id. */
export const FOLLOW_DETAILS = 'follow-programme';
/** The screens the page puts on the live navigator. */
export const FOLLOW_SCREENS: readonly string[] = [FOLLOWS_SCREEN, FOLLOW_ADD, FOLLOW_SCREEN, FOLLOW_DETAILS];
/** The add dialog's input (the text editor finds it by this id). */
export const FOLLOW_FIELD = 'follow-text-input';
/** The add dialog's buttons. */
export const FOLLOW_SAVE = 0;
export const FOLLOW_CANCEL = 1;
/** Row 0 of the texts: "Add a team or show". */
export const FOLLOW_ADD_ROW = 0;
/** A text's page: row 0 "Remind me of all" (step 68e1), row 1 "Stop following", the matches from row 2. */
export const FOLLOW_REMIND_ROW = 0;
export const FOLLOW_STOP_ROW = 1;
export const FOLLOW_FIRST_MATCH = 2;

export type FollowsStatus = 'loading' | 'ready' | 'failed';
/** The add dialog's problem (`empty`: nothing typed), a failed edit (the dialog's, or Stop following's), or a failed switch (`remind`, step 68e1). */
export type FollowProblem = 'empty' | 'failed' | 'remind';

/** A text's scan: its matches and the scan's time (ms), or a failed scan. No answer yet: looking. */
export type FollowAnswer = { readonly state: 'done'; readonly matches: readonly ProgrammeMatch[]; readonly capped: boolean; readonly at: number } | { readonly state: 'failed' };

/** A match on a text's page: its channel's name, its local day relative to the scan's, and whether it is that day's first row. */
export interface FollowRow {
  readonly match: ProgrammeMatch;
  readonly channel: string;
  /** 0: the scan's day, 1: the next… (local calendar days, whatever daylight saving does). */
  readonly days: number;
  readonly first: boolean;
}

/** The text whose page is on show, and its rows' state. */
export interface FollowShown {
  readonly text: string;
  readonly status: FollowsStatus;
}

/** What the page needs from the data engine (a `DataEngine` fits; tests pass a fake): a match's details read its programme. */
export interface FollowsEngine extends DetailsEngine {
  profile(): Promise<LoadedProfile | null>;
  editProfile(edit: ProfileEdit): Promise<boolean>;
  guideMatches(request: GuideScanRequest): Promise<GuideTextMatches[]>;
  itemsByKey(req: KeyItemsRequest): Promise<CatalogItem[]>;
}

/** What a match's details need from main (step 68d2). */
export interface FollowsHost {
  /** "Remind me": main's reminders, as the guide's details have them. */
  readonly reminders: DetailsReminders;
  /**
   * "Watch the channel" and "Watch live" (`programme` null), or "Start over" (that programme from
   * the channel's archive): channel `key` from its group, the player over the page. Nothing plays
   * when it is gone, or locked now.
   */
  watch(key: ContentKey, programme: ArchiveProgramme | null): void;
  /** A text's "Remind me of all" turned on (step 68e1): main adds the reminders now. */
  remindAll(): void;
}

export interface FollowsPageOptions {
  readonly nav: Navigator;
  readonly engine: FollowsEngine;
  /** A match's details (step 68d2); absent: OK on a match does nothing. */
  readonly host?: FollowsHost;
  readonly platform: Pick<Platform, 'textKey' | 'onSoftKeyboard'>;
  /** Finds the field's input (tests); default `document.getElementById`. */
  readonly find?: TextEditorOptions['find'];
  /** The wall clock (ms): the scan's time. Default `Date.now`. */
  readonly clock?: () => number;
}

export interface FollowsPage {
  /** The texts' page while it is on the stack. */
  readonly screen: ReadonlySignal<Screen | null>;
  readonly status: ReadonlySignal<FollowsStatus>;
  readonly texts: ReadonlySignal<readonly Follow[]>;
  /** Each text's scan, by the text (none yet: looking). */
  readonly answers: ReadonlySignal<ReadonlyMap<string, FollowAnswer>>;
  /** The add dialog shows. */
  readonly adding: ReadonlySignal<boolean>;
  /** The add dialog's text as typed. */
  readonly text: ReadonlySignal<string>;
  readonly problem: ReadonlySignal<FollowProblem | null>;
  readonly editor: EditorBinding;
  /** The text whose page shows (`null`: none). */
  readonly shown: ReadonlySignal<FollowShown | null>;
  /** That page while it is on the stack (its list paints under a match's details). */
  readonly textScreen: ReadonlySignal<Screen | null>;
  /** A match's details (step 68d2; `null` without a host). */
  readonly details: Details | null;
  readonly rows: ReadonlySignal<readonly FollowRow[]>;
  /** Whether `text`'s "Remind me of all" is on (step 68e1; reads the texts). */
  reminds(text: string): boolean;
  /** Reads and edits in flight: 0 means settled (e2e). */
  readonly pending: ReadonlySignal<number>;
  setText(value: string): void;
  /** Opens the texts' page and reads them. */
  open(): void;
  /**
   * Opens the texts' page, then, once they are read, the add form on top: empty (step 96q1, Home's
   * "Follow a team or a show"), or filled in with programme `title`'s follow and the focus on
   * "Follow" (step 96q2, the programme's details). A title followed already: its row has the focus,
   * no form. No room left: the page, whose "Add" says so.
   */
  openAdd(title?: string): void;
  dispose(): void;
}

const MINUTE_MS = 60_000;

// (In main.js since step 68e2: Home's "Coming up for you" says "Today" with it too.)
export { localDay };

/**
 * A text's page's rows: its matches in their order, each whose channel has a name in `names`,
 * with its local day relative to `at`'s (the scan's) and whether it is that day's first row.
 */
export function followRows(matches: readonly ProgrammeMatch[], names: ReadonlyMap<ContentKey, string>, at: number): FollowRow[] {
  const today = localDay(at);
  const rows: FollowRow[] = [];
  let last: number | null = null;
  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i]!;
    const channel = names.get(match.key);
    if (channel === undefined) continue;
    const days = localDay(match.start * MINUTE_MS) - today;
    rows.push({ match, channel, days, first: days !== last });
    last = days;
  }
  return rows;
}

/** The distinct channel keys of `matches`, in order. */
function keysOf(matches: readonly ProgrammeMatch[]): ContentKey[] {
  const seen = new Set<ContentKey>();
  const keys: ContentKey[] = [];
  for (let i = 0; i < matches.length; i += 1) {
    const key = matches[i]!.key;
    if (seen.has(key)) continue;
    seen.add(key);
    keys.push(key);
  }
  return keys;
}

const FORM_ZONES: ZoneSpec[] = [
  { kind: 'list', id: 'field', axis: 'vertical', count: 1, neighbours: { down: 'actions' } },
  { kind: 'list', id: 'actions', axis: 'horizontal', count: 2, neighbours: { up: 'field' } },
];

export function createFollowsPage(options: FollowsPageOptions): FollowsPage {
  const { nav, engine } = options;
  const clock = options.clock ?? Date.now;
  const screen = signal<Screen | null>(null);
  const status = signal<FollowsStatus>('loading');
  const texts = signal<readonly Follow[]>([]);
  const answers = signal<ReadonlyMap<string, FollowAnswer>>(new Map());
  const adding = signal(false);
  const text = signal('');
  const problem = signal<FollowProblem | null>(null);
  const shown = signal<FollowShown | null>(null);
  const textScreen = signal<Screen | null>(null);
  const rows = signal<readonly FollowRow[]>([]);
  const pending = signal(0);
  const textEditor = createTextEditor({ platform: options.platform, nav, find: options.find });
  const editor = bindEditor(textEditor);
  let disposed = false;
  /** Bumps when the page closes or is disposed: a read for an earlier opening is dropped. */
  let opening = 0;
  /** Bumps with each scan: an earlier scan's answer is dropped. */
  let scans = 0;
  /** Bumps when a text's page opens or closes: its names' read for an earlier one is dropped. */
  let page = 0;
  /** The stored sources' ids, as this opening's profile read gave them. */
  let sources: string[] = [];
  /** An edit is out: OK on "Follow" or "Stop following" waits for it. */
  let saving = false;
  /** A key was pressed on the text's page: the rows coming in leave the focus alone. */
  let keyed = false;
  /** The answer whose names the text's page read (or reads). */
  let named: FollowAnswer | null = null;
  /** The text's page's channels, as its names' read gave them (Start over reads their archive). */
  let items: ReadonlyMap<ContentKey, CatalogItem> = new Map();
  /** Stops following the answers (the text's page closed). */
  let unfollow: (() => void) | null = null;

  const track = <T>(request: Promise<T>): Promise<T> => {
    pending.value += 1;
    const settle = (): void => {
      pending.value -= 1;
    };
    request.then(settle, settle);
    return request;
  };

  const zone = (count: number): ZoneSpec => ({ kind: 'list', id: 'rows', axis: 'vertical', count, visible: GROUPS_VISIBLE });

  const host = options.host;
  const details =
    host === undefined
      ? null
      : createDetails({
          nav,
          id: FOLLOW_DETAILS,
          engine,
          track: (request) => track(request()),
          reminders: host.reminders,
          watch: (target) => host.watch(target.key, null),
          fromStart: (target) => host.watch(target.key, { start: target.start, end: target.end, title: target.title }),
        });

  /** The texts' zone follows the texts (row 0 is "Add"); `focus`: the row to focus, clamped. */
  const showTexts = (focus?: number): void => {
    const shownScreen = screen.peek();
    if (shownScreen === null) return;
    const count = 1 + texts.peek().length;
    shownScreen.update(zone(count));
    if (focus !== undefined) shownScreen.focus('rows', Math.min(focus, count - 1));
  };

  /** Scans every text for opening `mine`. */
  const scan = (mine: number): void => {
    const list = texts.peek().map((f) => f.text);
    if (list.length === 0) return;
    scans += 1;
    const seq = scans;
    const at = clock();
    track(engine.guideMatches({ texts: list, at })).then(
      (found) => {
        if (mine !== opening || seq !== scans) return;
        const next = new Map(answers.peek());
        for (let i = 0; i < found.length; i += 1) next.set(found[i]!.text, { state: 'done', matches: found[i]!.matches, capped: found[i]!.capped, at });
        answers.value = next;
      },
      (error: unknown) => {
        if (mine !== opening || seq !== scans) return;
        console.warn('The guides could not be scanned for the followed texts', error);
        const next = new Map(answers.peek());
        for (let i = 0; i < list.length; i += 1) if (!next.has(list[i]!)) next.set(list[i]!, { state: 'failed' });
        answers.value = next;
      },
    );
  };

  /** Reads the profile's texts for opening `mine` (the opening's read, or again after an edit answered `false`); `then` once they are in. */
  const read = (mine: number, first: boolean, then?: () => void): Promise<void> =>
    track(engine.profile()).then(
      (profile) => {
        if (mine !== opening) return;
        sources = storedSources(profile).map((s) => s.id);
        texts.value = followsOf(profile === null ? null : profile.doc);
        status.value = 'ready';
        showTexts();
        scan(mine);
        then?.();
      },
      (error: unknown) => {
        if (mine !== opening) return;
        console.warn('The followed texts could not be read', error);
        if (first) status.value = 'failed';
      },
    );

  const closeAdd = (): void => {
    textEditor.close();
    adding.value = false;
    nav.pop();
  };

  /** "Follow": the dialog's text added, or the row of the same text focused. */
  const save = (): void => {
    if (saving) return;
    const typed = followText(text.peek());
    if (typed === '') {
      problem.value = 'empty';
      return;
    }
    const list = texts.peek();
    for (let i = 0; i < list.length; i += 1) {
      if (!sameFollow(list[i]!.text, typed)) continue;
      closeAdd();
      showTexts(1 + i);
      return;
    }
    const mine = opening;
    saving = true;
    problem.value = null;
    track(engine.editProfile({ kind: 'follow', change: { op: 'add', text: typed } })).then(
      (wrote) => {
        saving = false;
        if (mine !== opening) return;
        // (Back may have closed the dialog meanwhile: the focus then stays where it went.)
        const open = adding.peek();
        if (open) closeAdd();
        if (!wrote) {
          void read(mine, false);
          return;
        }
        texts.value = texts.peek().concat([{ text: typed }]);
        showTexts(open ? texts.peek().length : undefined);
        scan(mine);
      },
      (error: unknown) => {
        saving = false;
        if (mine !== opening) return;
        console.warn('The followed text was not saved', error);
        problem.value = 'failed';
      },
    );
  };

  /** The add form, empty with the focus on its field; with `typed`, filled in and the focus on "Follow" (step 96q). */
  const openForm = (typed = ''): void => {
    text.value = typed;
    problem.value = null;
    adding.value = true;
    nav.push({
      id: FOLLOW_ADD,
      zones: FORM_ZONES,
      initial: typed === '' ? 'field' : 'actions',
      onIntent: (intent) => {
        if (intent !== 'BACK') return false;
        closeAdd();
        return true;
      },
      onSelect: (focus: Focus) => {
        if (focus.zone === 'field') textEditor.open(FOLLOW_FIELD);
        else if (focus.index === FOLLOW_SAVE) save();
        else closeAdd();
      },
    });
  };

  /** The text's page's rows from `answer` (its names read, or a failed scan). */
  const showRows = (answer: FollowAnswer, names: ReadonlyMap<ContentKey, string>): void => {
    const on = shown.peek();
    if (on === null) return;
    const next = answer.state === 'done' ? followRows(answer.matches, names, answer.at) : [];
    rows.value = next;
    shown.value = { text: on.text, status: answer.state === 'done' ? 'ready' : 'failed' };
    const top = nav.top;
    if (top.id !== FOLLOW_SCREEN) return;
    top.update(zone(FOLLOW_FIRST_MATCH + next.length));
    if (!keyed && next.length > 0) top.focus('rows', FOLLOW_FIRST_MATCH);
  };

  /** Reads the names of `answer`'s channels for page `mine`, `KEY_BATCH` keys a call. */
  const readNames = (mine: number, answer: FollowAnswer): void => {
    named = answer;
    if (answer.state !== 'done') {
      showRows(answer, new Map());
      return;
    }
    const keys = keysOf(answer.matches);
    const calls: Promise<CatalogItem[]>[] = [];
    for (let i = 0; i < keys.length; i += KEY_BATCH) {
      const batch = keys.slice(i, i + KEY_BATCH);
      calls.push(engine.itemsByKey({ keys: batch, kind: 'live', sources, limit: batch.length }));
    }
    track(Promise.all(calls)).then(
      (found) => {
        if (mine !== page) return;
        const names = new Map<ContentKey, string>();
        const kept = new Map<ContentKey, CatalogItem>();
        for (let c = 0; c < found.length; c += 1) {
          for (let i = 0; i < found[c]!.length; i += 1) {
            const channel = found[c]![i]!;
            names.set(channel.key, channel.name);
            kept.set(channel.key, channel);
          }
        }
        items = kept;
        showRows(answer, names);
      },
      (error: unknown) => {
        if (mine !== page) return;
        console.warn('The followed text’s channels could not be read', error);
        showRows({ state: 'failed' }, new Map());
      },
    );
  };

  const closeText = (): void => {
    page += 1;
    unfollow?.();
    unfollow = null;
    shown.value = null;
    textScreen.value = null;
    rows.value = [];
    problem.value = null;
    nav.pop();
  };

  const reminds = (followed: string): boolean => texts.value.some((f) => f.text === followed && f.remind === true);

  /** "Remind me of all" flipped for `followed` (step 68e1); on, main adds the reminders. */
  const remind = (followed: string): void => {
    if (saving) return;
    const on = !reminds(followed);
    const mine = opening;
    saving = true;
    problem.value = null;
    track(engine.editProfile({ kind: 'follow', change: { op: 'remind', text: followed, on } })).then(
      (wrote) => {
        saving = false;
        // (The switch is on whether or not the page is still open.)
        if (wrote && on) host?.remindAll();
        if (mine !== opening) return;
        if (!wrote) {
          void read(mine, false);
          return;
        }
        texts.value = texts.peek().map((f) => (f.text !== followed ? f : on ? { text: followed, remind: true } : { text: followed }));
      },
      (error: unknown) => {
        saving = false;
        if (mine !== opening) return;
        console.warn('"Remind me of all" was not saved', error);
        problem.value = 'remind';
      },
    );
  };

  /** "Stop following": the text out of the profile, back to the texts on the row that takes its place. */
  const stop = (followed: string): void => {
    if (saving) return;
    const mine = opening;
    saving = true;
    problem.value = null;
    track(engine.editProfile({ kind: 'follow', change: { op: 'remove', text: followed } })).then(
      (wrote) => {
        saving = false;
        if (mine !== opening) return;
        // (Back may have left the text's page meanwhile, maybe for another text's.)
        const open = shown.peek()?.text === followed;
        if (open) closeText();
        if (!wrote) {
          void read(mine, false);
          return;
        }
        const list = texts.peek();
        let at = 0;
        while (at < list.length && list[at]!.text !== followed) at += 1;
        texts.value = list.filter((f) => f.text !== followed);
        showTexts(1 + at);
      },
      (error: unknown) => {
        saving = false;
        if (mine !== opening) return;
        console.warn('The followed text was not taken out', error);
        problem.value = 'failed';
      },
    );
  };

  /**
   * OK on match `at` of the text's page (step 68d2): its details, the buttons by the clock now. (A
   * row is there only for a channel the names' read gave, so its item is kept.)
   */
  const openMatch = (at: number): void => {
    if (details === null || saving) return;
    const { match, channel } = rows.peek()[at]!;
    const now = clock();
    const coming = match.start * MINUTE_MS > now;
    details.open({
      key: match.key,
      channel: { name: channel },
      start: match.start,
      end: match.end,
      title: match.title,
      archive: canWatchFromStart({ item: items.get(match.key)! }, match, now),
      coming,
      onAir: !coming && match.end * MINUTE_MS > now,
    });
  };

  /** OK on a text: its page. */
  const openText = (followed: string): void => {
    page += 1;
    const mine = page;
    keyed = false;
    named = null;
    problem.value = null;
    rows.value = [];
    shown.value = { text: followed, status: 'loading' };
    textScreen.value = nav.push({
      id: FOLLOW_SCREEN,
      zones: [zone(FOLLOW_FIRST_MATCH)],
      onIntent: (intent) => {
        keyed = true;
        if (intent !== 'BACK') return false;
        closeText();
        return true;
      },
      onSelect: (focus) => {
        if (focus.index === FOLLOW_REMIND_ROW) remind(followed);
        else if (focus.index === FOLLOW_STOP_ROW) stop(followed);
        else openMatch(focus.index - FOLLOW_FIRST_MATCH);
      },
    });
    // (`subscribe` calls at once: an answer in already is read now, a later one when it lands.)
    unfollow = answers.subscribe((map) => {
      const answer = map.get(followed);
      if (answer !== undefined && answer !== named) readNames(mine, answer);
    });
  };

  const open = (then?: () => void): void => {
    if (disposed) return;
    opening += 1;
    status.value = 'loading';
    texts.value = [];
    answers.value = new Map();
    sources = [];
    screen.value = nav.push({
      id: FOLLOWS_SCREEN,
      zones: [zone(0)],
      onSelect: (focus) => {
        if (focus.index === FOLLOW_ADD_ROW) {
          if (texts.peek().length < MAX_FOLLOWS) openForm();
          return;
        }
        openText(texts.peek()[focus.index - 1]!.text);
      },
      onIntent: (intent) => {
        if (intent !== 'BACK') return false;
        opening += 1;
        screen.value = null;
        nav.pop();
        return true;
      },
    });
    void read(opening, true, then);
  };

  return {
    screen,
    status,
    texts,
    answers,
    adding,
    text,
    problem,
    editor,
    shown,
    textScreen,
    details,
    rows,
    reminds,
    pending,
    setText(value: string): void {
      text.value = value;
      if (problem.peek() === 'empty') problem.value = null;
    },
    open,
    openAdd(title = ''): void {
      const typed = titleFollow(title);
      open(() => {
        // (A key meanwhile opened something on the page: no form over it.)
        if (nav.top !== screen.peek()) return;
        const list = texts.peek();
        const at = list.findIndex((f) => sameFollow(f.text, typed));
        if (at !== -1) showTexts(at + 1);
        else if (list.length < MAX_FOLLOWS) openForm(typed);
      });
    },
    dispose(): void {
      disposed = true;
      opening += 1;
      page += 1;
      unfollow?.();
      textEditor.dispose();
      details?.dispose();
    },
  };
}
