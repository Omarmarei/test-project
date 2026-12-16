'use client';

/**
 * The remote page `/r` (RELAY step 77d2, ADR-017): the phone's end of the TV's phone remote. The TV's
 * QR opens it with the room and the TV's key in the fragment; `remote.ts` joins the room with this
 * phone's seat key for it (`seats.ts`, in `localStorage`) over the page's one socket (`socket.ts`),
 * and `state.ts` turns what the client says into the view. With no link, the page asks for the
 * code the TV shows (step 78a2a, `code-entry.ts`) and opens its room as the QR's link would. Once
 * the TV takes the phone, the pad sends the remote's keys (step 78b1, `pad.ts`), and the box above it
 * types into the TV's focused field (step 78c). A second tab searches the TV's channels, movies and
 * series, and a hit's tap opens it on the TV (step 78d). A third lists the TV's favourites lists,
 * sources, groups and channels as its own screens list them, and a channel's tap plays it on the TV
 * (step 78e2). A group's or a channel's Edit opens its actions under it: a group hidden, shown or
 * moved, a channel renamed, renumbered, hidden, shown or put back (step 78f2a); a favourites list
 * renamed, moved or deleted (after a question), a list's channel moved or taken out, a group's
 * channel added to a list (a picker of the lists, read when it opens), and home's "New list" (step
 * 78f2b). Under the tabs, "Keep this phone as a helper" (step 79a3) asks the TV to keep this phone
 * (`helper-store.ts` keeps the TV's key on this phone), and its done note links to the helper's
 * page. That page, `/h` (step 79c2), is this one in its helper entry: no fragment, the list of this
 * phone's TVs and a connect to one (`remote.ts`'s `startHelpers`), drawn by `HelperTvs.tsx`. Both
 * offer `/h` on the phone's home screen (step 96x, `install.ts`). Every text comes from `catalog.ts`.
 */
import type { ReactNode, RefObject } from 'react';
import { useEffect, useMemo, useReducer, useRef, useSyncExternalStore } from 'react';
import type { RelayEdit, RelayRow, RelaySoundOp } from '@lablo/protocol/relay-frames';
import { RELAY_CHANNEL_NAME_MAX, RELAY_CHANNEL_NUMBER_MAX, RELAY_HELPER_NAME_MAX, RELAY_LIST_NAME_MAX, RELAY_QUERY_MAX_CHARS, RELAY_SEARCH_ROWS_MAX } from '@lablo/protocol/relay-frames';
import { createRemoteApi } from '../phone/api';
import type { MessageKey } from '../phone/catalog';
import { t as translate } from '../phone/catalog';
import { firstProblem } from '../phone/form';
import type { Lang } from '../phone/lang';
import { dirOf } from '../phone/lang';
import { LangButtons } from '../phone/LangSwitch';
import { submitRemoteCode } from './code-entry';
import { openHelperStore } from './helper-store';
import type { HelperActs, HelperPage } from './HelperTvs';
import { helperView } from './HelperTvs';
import { pageInstall } from './install';
import type { InstallView } from './InstallNote';
import { InstallNote } from './InstallNote';
import { manifestUrl } from './manifest';
import type { KeyRepeat, PadPress } from './pad';
import { createKeyRepeat, PAD_ARROWS, PAD_CHANNELS, PAD_COLOURS, PAD_DIGITS, PAD_LABELS, PAD_SOUND, PAD_TOP, SOUND_OPS, isPadSound, padDigit } from './pad';
import type { PhoneEndReason } from './phone-relay';
import { REAL_PHONE_TIMERS } from './phone-relay';
import type { Helpers, Remote } from './remote';
import { startHelpers, startRemote } from './remote';
import type { SeatStorage } from './seats';
import { Seats } from './seats';
import { browserSocket } from './socket';
import type {
  HelperNote,
  LineupAct,
  LineupEdit,
  LineupForm,
  LineupScope,
  LineupShelf,
  LineupTarget,
  LineupView,
  ListRow,
  RemoteField,
  RemoteHelper,
  RemoteHit,
  RemoteLineup,
  RemoteLink,
  RemoteRefusal,
  RemoteSearch,
  RemoteSearchNote,
  RemoteTab,
  RemoteView,
} from './state';
import {
  EMPTY_LINEUP,
  END_ACTIONS,
  HOME,
  actEdit,
  actionsOf,
  backOf,
  blankQuery,
  editBusy,
  formEdit,
  helperName,
  initialRemoteState,
  lineupStuck,
  listsRoom,
  newListEdit,
  phoneKind,
  pickEdit,
  reduceRemote,
  rereadOf,
  sameTarget,
  scopesOf,
  searchHasMore,
  shelfHasMore,
  targetOf,
} from './state';
import { Mark } from '../ui/Mark';
import '../ui/site.css';
import '../phone/phone.css';

export interface RemotePageProps {
  readonly initialLang: Lang;
  /** The relay's http(s) origin: the build's `LABLO_RELAY_ORIGIN`. */
  readonly base: string;
  /** `/r`'s remote (the default: the QR's link or the typed code), or `/h`'s helper's page (step 79c2). */
  readonly entry?: 'remote' | 'helper';
}

const END_TEXT: Readonly<Record<PhoneEndReason, { readonly title: MessageKey; readonly body: MessageKey; readonly action?: MessageKey }>> = {
  time: { title: 'remote.timeTitle', body: 'remote.time' },
  gone: { title: 'remote.goneTitle', body: 'remote.gone' },
  taken: { title: 'remote.takenTitle', body: 'remote.taken' },
  replaced: { title: 'remote.replacedTitle', body: 'remote.replaced', action: 'remote.replacedAction' },
  refused: { title: 'remote.refusedTitle', body: 'remote.refused' },
  declined: { title: 'remote.declinedTitle', body: 'remote.declined', action: 'remote.declinedAction' },
  bye: { title: 'remote.byeTitle', body: 'remote.bye' },
  version: { title: 'remote.versionTitle', body: 'remote.version', action: 'remote.versionAction' },
};

const LINK_TEXT: Readonly<Record<RemoteLink, MessageKey>> = { up: 'remote.up', down: 'remote.down', away: 'remote.away' };

/** A code as the TV shows it, for the format's hint (`/p`'s too). */
const EXAMPLE_CODE = '7K3M Q9XD';

/** The page's `localStorage`, or null where the browser refuses it. */
function pageStorage(): SeatStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** The page's IndexedDB, or null where the browser has none or refuses it (step 79a3). */
function pageIndexedDb(): IDBFactory | null {
  try {
    return window.indexedDB ?? null;
  } catch {
    return null;
  }
}

export function RemotePage({ initialLang, base, entry = 'remote' }: RemotePageProps): ReactNode {
  const [state, dispatch] = useReducer(reduceRemote, initialLang, initialRemoteState);
  const { lang, view } = state;
  const t: T = (key, values) => translate(lang, key, values);
  const remote = useRef<Remote | null>(null);
  // The page on the phone's home screen (step 96x); the server draws no offer.
  const install: InstallView = { kind: useSyncExternalStore(pageInstall.subscribe, pageInstall.get, () => 'none'), ask: pageInstall.ask };
  // The helper's page's controller (step 79c2): the same session's requests, and its list and forms.
  const helpers = useRef<Helpers | null>(null);
  const langNow = useRef<Lang>(initialLang);
  const api = useMemo(() => createRemoteApi(), []);
  // The lineup as it shows (step 78f2a): an edit that went through reads its view again from it.
  const lineupNow = useRef<RemoteLineup>(EMPTY_LINEUP);
  useEffect(() => {
    lineupNow.current = view.kind === 'connected' ? view.lineup : EMPTY_LINEUP;
  });

  // The link in the fragment, joined once; closed when the page goes, joined again when it comes back
  // from the back-forward cache. A new QR opened in this tab changes only the fragment: load it again.
  // The helper's page (step 79c2) reads no fragment: it starts on its list, a hide ends its connect
  // (a bye), and back from the cache it shows the list (a TV that got the bye has left the room).
  useEffect(() => {
    const deps = {
      base,
      lang: () => langNow.current,
      socket: browserSocket,
      dispatch,
      rereads: () => rereadOf(lineupNow.current),
      helpers: () => openHelperStore(pageIndexedDb()),
    };
    let started: Remote;
    if (entry === 'helper') {
      const page = startHelpers(deps);
      helpers.current = page;
      started = page;
    } else {
      started = startRemote(window.location.hash, { ...deps, seats: new Seats(pageStorage()) });
    }
    remote.current = started;
    const onHide = (): void => started.close();
    const onShow = (event: PageTransitionEvent): void => {
      if (event.persisted) started.rejoin();
    };
    const onHash = (): void => window.location.reload();
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onShow);
    if (entry !== 'helper') window.addEventListener('hashchange', onHash);
    return () => {
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('pageshow', onShow);
      window.removeEventListener('hashchange', onHash);
      started.close();
      remote.current = null;
      helpers.current = null;
    };
  }, [base, entry]);

  // The document's language follows the page's; a join after a switch speaks the new one.
  useEffect(() => {
    langNow.current = lang;
    document.documentElement.lang = lang;
    document.documentElement.dir = dirOf(lang);
    document.title = translate(lang, entry === 'helper' ? 'helper.meta.title' : 'remote.meta.title');
    // The app a phone installs speaks the page's language too (step 96x).
    document.querySelector('link[rel="manifest"]')?.setAttribute('href', manifestUrl(lang));
  }, [lang, entry]);

  // A new view takes the focus to its heading (a screen reader starts there).
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(view.kind);
  useEffect(() => {
    if (shown.current === view.kind) return;
    shown.current = view.kind;
    heading.current?.focus();
  }, [view.kind]);

  // The language in the query, the fragment kept: a reload must find the room again.
  const pickLang = (next: Lang): void => {
    dispatch({ type: 'lang', lang: next });
    const url = new URL(window.location.href);
    url.searchParams.set('lang', next);
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  };

  const act = (why: PhoneEndReason): void => {
    if (END_ACTIONS[why] === 'reload') window.location.reload();
    else remote.current?.rejoin();
  };
  // The pad's presses (step 78h2): a tap's key, a held arrow's, channel key's or volume's (step 96x) repeated.
  const pad = useMemo(
    () => createKeyRepeat((key) => (isPadSound(key) ? remote.current?.sound(SOUND_OPS[key]) : remote.current?.key(key)) ?? Promise.resolve(), REAL_PHONE_TIMERS),
    [],
  );
  const typing: Typing = {
    type: (text) => {
      dispatch({ type: 'typeInput', text });
      remote.current?.type(text);
    },
    submit: () => remote.current?.submit(),
  };
  const lining: Lining = {
    open: (shown) => {
      dispatch({ type: 'lineupOpen', view: shown });
      remote.current?.lineup(scopesOf(shown));
    },
    more: (shelf) => {
      dispatch({ type: 'lineupMore', of: shelf.of });
      remote.current?.lineupMore(shelf.of, shelf.rows.length);
    },
    play: (key) => remote.current?.play(key, 'lineup'),
  };
  const sendEdit = (act: LineupAct, edit: RelayEdit): void => {
    dispatch({ type: 'editSent', act });
    remote.current?.edit(edit);
  };
  const editing: Editing = {
    row: (target) => dispatch({ type: 'editRow', row: target }),
    act: (shown, rows, index, act) => {
      const row = rows[index];
      if (row === undefined) return;
      // Rename and Channel number open their forms with what the row shows; a list's name is empty for the default list.
      if (act === 'rename' || act === 'number') {
        if (row.t === 'list') dispatch({ type: 'editForm', form: { t: 'name', text: row.name ?? '' } });
        else if (row.t === 'item') dispatch({ type: 'editForm', form: { t: act, text: act === 'rename' ? row.name : row.num === undefined ? '' : String(row.num) } });
        return;
      }
      // "Add to a list" opens the picker and reads the lists; Delete asks first (step 78f2b).
      if (act === 'pick' || act === 'delete') {
        dispatch({ type: 'editForm', form: { t: act, text: '' } });
        if (act === 'pick') remote.current?.lists();
        return;
      }
      const edit = actEdit(shown, rows, index, act);
      if (edit !== null) sendEdit(act, edit);
    },
    form: (form) => dispatch({ type: 'editForm', form }),
    input: (text) => dispatch({ type: 'editInput', text }),
    save: (row, form, lists) => {
      // A new list: from home, or from the picker with its channel in it (step 78f2b).
      if (form.t === 'new') {
        sendEdit('new', newListEdit(lists, form.text, row !== null && row.t === 'item' ? row.key : null, Date.now()));
        return;
      }
      if (row === null) return;
      const edit = formEdit(row, form);
      if (edit === 'bad') dispatch({ type: 'editBad' });
      // Nothing changes: the actions close, as the TV's form does.
      else if (edit === null) dispatch({ type: 'editRow', row: null });
      else sendEdit(form.t === 'number' ? 'number' : 'rename', edit);
    },
    pick: (row, list) => {
      const edit = pickEdit(row, list);
      if (edit !== null) sendEdit('add', edit);
    },
    confirm: (shown, rows, index) => {
      const edit = actEdit(shown, rows, index, 'delete');
      if (edit !== null) sendEdit('delete', edit);
    },
    fresh: () => {
      dispatch({ type: 'editRow', row: { t: 'new' } });
      dispatch({ type: 'editForm', form: { t: 'new', text: '' } });
    },
  };
  const searching: Searching = {
    // The lineup's tab reads home the first time it opens after a take; after that it keeps its view.
    tab: (tab) => {
      dispatch({ type: 'tab', tab });
      if (tab === 'lineup' && view.kind === 'connected' && view.lineup.shelves.length === 0) lining.open(HOME);
    },
    input: (query) => {
      dispatch({ type: 'searchInput', query });
      remote.current?.search(query);
    },
    more: (search) => {
      dispatch({ type: 'searchMore' });
      remote.current?.more(search.answered, search.rows.length);
    },
    play: (key) => remote.current?.play(key, 'search'),
  };

  // "Keep this phone as a helper" (step 79a3): its name starts as the kind of phone, in the page's words.
  const helperButton = useRef<HTMLButtonElement>(null);
  const helping: Helping = {
    open: () => dispatch({ type: 'helperOpen', name: t(`remote.helperName.${phoneKind(navigator.userAgent)}`) }),
    input: (name) => dispatch({ type: 'helperInput', name }),
    ask: (helper) => {
      const name = helperName(helper.name);
      if (name === null) {
        dispatch({ type: 'helperBad' });
        return;
      }
      dispatch({ type: 'helperAsked', name });
      remote.current?.trust(name);
    },
    close: () => dispatch({ type: 'helperClose' }),
    button: helperButton,
    tvs: `/h?lang=${lang}`,
    install,
  };
  // The helper's page (step 79c2): its list's forms here, the rest the controller's.
  const tvsActs: HelperActs = {
    list: () => helpers.current?.list(),
    connect: (id) => helpers.current?.connect(id),
    disconnect: () => helpers.current?.disconnect(),
    rename: (id, text) => helpers.current?.rename(id, text),
    forget: (id) => helpers.current?.forget(id),
    form: (form) => dispatch({ type: 'tvsForm', form }),
    input: (text) => dispatch({ type: 'tvsInput', text }),
    reload: () => window.location.reload(),
    tab: (tab) => dispatch({ type: 'tab', tab }),
    prefs: (set) => remote.current?.prefs(set),
    // A helper's add (step 79d3): the form here, its send the controller's, with the form as it is.
    add: {
      type: (type) => dispatch({ type: 'addType', addType: type }),
      input: (key, value) => dispatch({ type: 'addInput', key, value }),
      send: () => {
        if (state.view.kind === 'connected') remote.current?.add(state.view.add.type, state.view.add.values);
      },
    },
  };
  // The helper's lineup (step 79d1): `/r`'s, its channels playing nothing.
  const helperLining: Lining = { ...lining, play: null };
  const helperPage: HelperPage | null =
    entry === 'helper'
      ? { lang, row: state.helping, acts: tvsActs, lineup: (shown, enabled) => <LineupPanel t={t} lineup={shown} enabled={enabled} lining={helperLining} editing={editing} />, install, code: `/r?lang=${lang}` }
      : null;
  // A helper's connect opens the lineup's home once the link is up (as `/r`'s tab does on its first open).
  const helperHome = entry === 'helper' && view.kind === 'connected' && view.link === 'up' && view.lineup.shelves.length === 0;
  useEffect(() => {
    if (!helperHome) return;
    dispatch({ type: 'lineupOpen', view: HOME });
    remote.current?.lineup(scopesOf(HOME));
  }, [helperHome]);
  // Its Settings tab reads the TV's settings once it is open with the link up and nothing read yet;
  // a refusal or no answer waits for Try again (step 79d2).
  const helperRead =
    entry === 'helper' && view.kind === 'connected' && view.tab === 'settings' && view.link === 'up' && view.prefs.values === null && !view.prefs.busy && view.prefs.note === null;
  useEffect(() => {
    if (helperRead) remote.current?.prefs();
  }, [helperRead]);
  // Back from the helper's section, the focus goes to its button.
  const helped = useRef(false);
  const helperOn = view.kind === 'connected' && view.helper !== null;
  useEffect(() => {
    if (helped.current && !helperOn) helperButton.current?.focus();
    helped.current = helperOn;
  }, [helperOn]);
  // A helper's refused add takes the focus to its first problem, as /p does (step 89h). Only when
  // problems appear: typing only clears them, so it never moves the focus. (Here, not in HelperAdd,
  // whose tests call it as a plain function.)
  const adding = view.kind === 'connected' ? view.add : null;
  const addProblems = adding?.problems ?? null;
  const hadProblems = useRef(false);
  useEffect(() => {
    const has = addProblems !== null && Object.keys(addProblems).length > 0;
    const key = has && !hadProblems.current && adding !== null ? firstProblem(adding.type, adding.values, adding.problems) : null;
    if (key !== null) document.getElementById(`add-${key === 'epg0' ? 'epg' : key}`)?.focus();
    hadProblems.current = has;
  }, [addProblems]);

  const coding: Entry = {
    input: (input) => dispatch({ type: 'codeInput', input }),
    // A code found sets the fragment: the page's hashchange loads the room, as a QR's link.
    submit: () =>
      void submitRemoteCode(state, {
        api,
        dispatch,
        open: (fragment) => {
          window.location.hash = fragment;
        },
      }),
    // A broken link out of the address bar (no reload), then the field.
    typeCode: () => {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      dispatch({ type: 'code' });
    },
    tvs: install.kind === 'app' ? `/h?lang=${lang}` : null,
  };

  return (
    <div className="site phone" lang={lang} dir={dirOf(lang)} data-testid="remote" data-view={view.kind}>
      <header className="phone__header">
        <span className="phone__brand">
          <Mark />
          <span translate="no">{t('app.name')}</span>
        </span>
        <LangButtons lang={lang} label={t('lang.switch')} className="phone__langs" itemClassName="site-lang phone__lang" testId="lang" onPick={pickLang} />
      </header>
      <main className="phone__main">{(helperPage === null ? undefined : helperView(view, t, heading, helperPage)) ?? body(view, t, heading, act, coding, pad, typing, searching, lining, editing, helping, dirOf(lang), state.tvLang, state.sound)}</main>
    </div>
  );
}

type T = (key: MessageKey, values?: Readonly<Record<string, string | number>>) => string;

/** The typed code's field: what was typed, sent, and the broken link's way to it. */
interface Entry {
  readonly input: (input: string) => void;
  readonly submit: () => void;
  readonly typeCode: () => void;
  /** The way back to this phone's TVs, in the app on the home screen (step 96x: it has no Back of its own); null in a browser. */
  readonly tvs: string | null;
}

/** The box's text as typed, and Enter (step 78c). */
interface Typing {
  readonly type: (text: string) => void;
  readonly submit: () => void;
}

/** The search tab (step 78d): a tab chosen, the text typed, "Show more", a hit's tap. */
interface Searching {
  readonly tab: (tab: RemoteTab) => void;
  readonly input: (query: string) => void;
  readonly more: (search: RemoteSearch) => void;
  readonly play: (key: string) => void;
}

const REFUSED_TEXT: Readonly<Record<RemoteRefusal, MessageKey>> = { key: 'remote.keyRefused', sound: 'remote.soundRefused', text: 'remote.typeRefused' };

/** `/r`'s tabs (a helper's settings tab is the helper's page's, step 79d2). */
const TABS = ['pad', 'search', 'lineup'] as const;
const TAB_TEXT: Readonly<Record<(typeof TABS)[number], MessageKey>> = { pad: 'remote.tabPad', search: 'remote.tabSearch', lineup: 'remote.tabLineup' };
const KIND_TEXT: Readonly<Record<RemoteHit['kind'], MessageKey>> = { live: 'remote.kind.live', movie: 'remote.kind.movie', series: 'remote.kind.series' };
const NOTE_TEXT: Readonly<Record<RemoteSearchNote, MessageKey>> = {
  locked: 'remote.searchLocked',
  missing: 'remote.searchMissing',
  refused: 'remote.searchRefused',
  failed: 'remote.searchFailed',
};

/** The line under the search field: the hint while nothing is typed, then what the TV found, or that it is looking. */
function searchLine(t: T, search: RemoteSearch): { readonly text: string; readonly state: string } {
  if (blankQuery(search.query)) return { text: t('remote.searchHint'), state: 'hint' };
  if (search.answered === search.query) {
    if (search.rows.length === 0) return { text: t('remote.searchNone'), state: 'none' };
    const listed = Math.min(search.total, RELAY_SEARCH_ROWS_MAX);
    return listed < search.total ? { text: t('remote.searchBest', { n: listed, total: search.total }), state: 'best' } : { text: t('remote.searchCount', { n: search.total }), state: 'count' };
  }
  return search.loading ? { text: t('remote.searching'), state: 'searching' } : { text: '', state: '' };
}

/** The connected card's tabs: the pad and the box, the search (step 78d), the lineup (step 78e2); each a third of the row. */
function Tabs({ t, tab, choose }: { readonly t: T; readonly tab: RemoteTab; readonly choose: (tab: RemoteTab) => void }): ReactNode {
  return (
    <div className="phone__tabs" role="tablist" data-testid="tabs">
      {TABS.map((id) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={`tab-${id}`}
          className="phone__tab"
          aria-selected={tab === id}
          aria-controls={`panel-${id}`}
          onClick={() => choose(id)}
          data-testid={`tab-${id}`}
        >
          {t(TAB_TEXT[id])}
        </button>
      ))}
    </div>
  );
}

/**
 * The search tab (step 78d): a field searched as typed, a line saying what the TV found, then its
 * hits (the name in its own direction; the kind and group under it), "Show more" while the TV has
 * more. A tap opens the hit on the TV; a refusal shows above the hits. Disabled while the link isn't up.
 */
function SearchPanel({ t, search, enabled, searching }: { readonly t: T; readonly search: RemoteSearch; readonly enabled: boolean; readonly searching: Searching }): ReactNode {
  const line = searchLine(t, search);
  const hits = useRef<HTMLUListElement>(null);
  const moreFrom = useRef(-1);
  useEffect(() => {
    if (moreFrom.current === -1 || search.loading) return;
    focusBrought(hits.current, moreFrom.current, 'hit');
    moreFrom.current = -1;
  });
  return (
    <div className="phone__search" data-testid="search">
      <form
        role="search"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (enabled) searching.input(search.query);
        }}
      >
        <label className="phone__label" htmlFor="search">
          {t('remote.search')}
        </label>
        <input
          id="search"
          className="phone__input"
          type="search"
          dir="auto"
          value={search.query}
          onChange={(event) => searching.input(event.target.value)}
          disabled={!enabled}
          maxLength={RELAY_QUERY_MAX_CHARS}
          aria-describedby="search-line"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          data-testid="search-input"
        />
        <p id="search-line" role="status" className="phone__hint phone__search-line" data-testid="search-line" data-state={line.state}>
          {line.text}
        </p>
      </form>
      {search.note === null ? null : (
        <p role="alert" className="phone__error" data-testid="search-note" data-note={search.note}>
          {t(NOTE_TEXT[search.note])}
        </p>
      )}
      {search.rows.length === 0 ? null : (
        <ul ref={hits} className="phone__hits" data-testid="hits">
          {search.rows.map((hit, index) => (
            <li key={`${index}:${hit.key}`}>
              <button type="button" className="phone__hit" disabled={!enabled} onClick={() => searching.play(hit.key)} data-testid="hit" data-key={hit.key} data-kind={hit.kind}>
                <span className="phone__hit-name" dir="auto">
                  {hit.name}
                </span>
                <span className="phone__hit-meta">
                  {t(KIND_TEXT[hit.kind])}
                  {hit.group === null ? null : (
                    <>
                      {' · '}
                      <bdi dir="auto">{hit.group}</bdi>
                    </>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {searchHasMore(search) ? (
        <button
          type="button"
          className="phone__button"
          disabled={!enabled}
          onClick={() => {
            moreFrom.current = search.rows.length;
            searching.more(search);
          }}
          data-testid="search-more"
        >
          {t('remote.searchMore')}
        </button>
      ) : null}
    </div>
  );
}

/** Whether the focus is lost: on the page's body, or nowhere (its button went, or waits disabled). */
function focusLost(): boolean {
  const active = document.activeElement;
  return active === null || active === document.body;
}

/**
 * After "Show more" (step 78h1): when its button went with the focus (the end of the rows), the first
 * row it brought takes the focus (`testid`: the row's own button), or the last row when it brought none.
 */
function focusBrought(list: HTMLUListElement | null, from: number, testid: string): void {
  if (list === null || !focusLost()) return;
  list.children[Math.min(from, list.children.length - 1)]?.querySelector<HTMLButtonElement>(`[data-testid="${testid}"]`)?.focus();
}

/**
 * Where the focus goes back to once a row's actions closed with it lost (step 78h1): that row's Edit,
 * or the Edit at its place when the row went, else the last row's; home's "New list" after its form
 * (the lists' last Edit when it went). Null when the shelf has no rows.
 */
function backTarget(box: HTMLElement, back: number | 'new'): HTMLButtonElement | null {
  if (back === 'new') {
    const fresh = box.querySelector<HTMLButtonElement>('[data-testid="lineup-new"]');
    if (fresh !== null) return fresh;
  }
  const rows = box.querySelectorAll<HTMLLIElement>(':scope > ul > li');
  if (rows.length === 0) return null;
  const row = rows[back === 'new' ? rows.length - 1 : Math.min(back, rows.length - 1)]!;
  return row.querySelector<HTMLButtonElement>('[data-testid="lineup-edit"]') ?? row.querySelector<HTMLButtonElement>('button');
}

/**
 * The lineup tab (step 78e2): a view opened, a shelf's "Show more", a channel's tap. On the
 * helper's page (step 79d1) `play` is null: a channel's row plays nothing (a helper never changes
 * what the TV shows), and its edits stay.
 */
export interface Lining {
  readonly open: (view: LineupView) => void;
  readonly more: (shelf: LineupShelf) => void;
  readonly play: ((key: string) => void) | null;
}

/**
 * A row's edits (step 78f2a): its actions opened or closed, row `index`'s action in a view's rows, a
 * form opened or closed, typed, saved (a new list's with the lists on show, for its id); the
 * picker's list, Delete's answer and home's "New list" (step 78f2b).
 */
export interface Editing {
  readonly row: (target: LineupTarget | null) => void;
  readonly act: (view: LineupView, rows: readonly RelayRow[], index: number, act: LineupAct) => void;
  readonly form: (form: { readonly t: LineupForm['t']; readonly text: string } | null) => void;
  readonly input: (text: string) => void;
  readonly save: (row: RelayRow | null, form: LineupForm, lists: readonly RelayRow[]) => void;
  readonly pick: (row: RelayRow, list: string) => void;
  readonly confirm: (view: LineupView, rows: readonly RelayRow[], index: number) => void;
  readonly fresh: () => void;
}

/** A row's name as it shows: a list's `null` is the TV's default list, "Favourites". */
function rowName(t: T, row: RelayRow): string {
  return row.t === 'list' && row.name === null ? t('remote.lineupFavourites') : (row.name ?? '');
}

/** An action's words: a group's and a channel's hide and show differ. */
function actText(row: RelayRow, act: LineupAct): MessageKey {
  switch (act) {
    case 'pick':
    case 'add':
      return 'remote.addToList';
    case 'remove':
      return 'remote.listRemove';
    case 'delete':
      return 'remote.listDelete';
    case 'new':
      return 'remote.listNew';
    case 'hide':
      return row.t === 'group' ? 'remote.groupHide' : 'remote.channelHide';
    case 'show':
      return row.t === 'group' ? 'remote.groupShow' : 'remote.channelShow';
    case 'up':
      return 'remote.moveUp';
    case 'down':
      return 'remote.moveDown';
    case 'rename':
      return 'remote.channelRename';
    case 'number':
      return 'remote.channelNumber';
    case 'reset':
      return 'remote.channelReset';
  }
}

/** Why the TV didn't make an edit: its own words for refused and locked, the lineup's for missing, the search's for no answer. */
const EDIT_NOTE_TEXT: Readonly<Record<RemoteSearchNote, MessageKey>> = {
  refused: 'remote.editRefused',
  locked: 'remote.editLocked',
  missing: 'remote.lineupMissing',
  failed: 'remote.searchFailed',
};

/**
 * The note under a row's actions: the picker's read of the lists, in the lineup's words (step
 * 78f2b); an add or a new list the TV refused, in their own; else the edit's.
 */
function editNoteText(edit: LineupEdit, note: RemoteSearchNote): MessageKey {
  if (edit.form !== null && edit.form.t === 'pick' && edit.lists === null) return LINEUP_NOTE_TEXT[note];
  if (note === 'refused' && edit.act === 'add') return 'remote.addRefused';
  if (note === 'refused' && edit.act === 'new') return 'remote.listRefused';
  return EDIT_NOTE_TEXT[note];
}

/** A pencil, as the TV's info bar has for "Edit channel". */
function Pencil(): ReactNode {
  return (
    <svg className="phone__icon phone__edit-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M4 20h4L19 9l-4-4L4 16z" />
      <path d="M13 7l4 4" />
    </svg>
  );
}

/**
 * A form in place of a row's actions (step 78f2a): a channel's name or number, starting with what
 * the row shows, the hint, the number's error, Save and Cancel side by side; a list's name, or a
 * new list's (step 78f2b: its hint names the default list, and a new list's Save is "Create list").
 * The field takes the focus when it opens.
 */
function EditForm({
  t,
  id,
  form,
  on,
  editing,
  save,
}: {
  readonly t: T;
  readonly id: string;
  readonly form: LineupForm;
  readonly on: boolean;
  readonly editing: Editing;
  readonly save: () => void;
}): ReactNode {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  const number = form.t === 'number';
  const list = form.t === 'name' || form.t === 'new';
  const described = form.bad ? `${id}-hint ${id}-error` : `${id}-hint`;
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (on) save();
      }}
      data-testid="lineup-form"
      data-form={form.t}
    >
      <label className="phone__label" htmlFor={`${id}-input`}>
        {t(number ? 'remote.channelNumberField' : 'remote.channelName')}
      </label>
      <input
        ref={field}
        id={`${id}-input`}
        className="phone__input"
        dir={number ? 'ltr' : 'auto'}
        value={form.text}
        onChange={(event) => editing.input(event.target.value)}
        disabled={!on}
        inputMode={number ? 'numeric' : undefined}
        maxLength={number ? 4 : list ? RELAY_LIST_NAME_MAX : RELAY_CHANNEL_NAME_MAX}
        aria-describedby={described}
        aria-invalid={form.bad ? true : undefined}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        data-testid="lineup-input"
      />
      <p id={`${id}-hint`} className="phone__hint">
        {list ? t('remote.listNameHint', { name: t('remote.lineupFavourites') }) : t(number ? 'remote.channelNumberHint' : 'remote.channelNameHint')}
      </p>
      {form.bad ? (
        <p id={`${id}-error`} role="alert" className="phone__problem" data-testid="lineup-form-error">
          {t('remote.channelNumberError', { min: 1, max: RELAY_CHANNEL_NUMBER_MAX })}
        </p>
      ) : null}
      <div className="phone__pair">
        <button type="submit" className="phone__button" disabled={!on} data-testid="lineup-save">
          {t(form.t === 'new' ? 'remote.listCreate' : 'remote.editSave')}
        </button>
        <button type="button" className="phone__act" disabled={!on} onClick={() => editing.form(null)} data-testid="lineup-form-cancel">
          {t('remote.editCancel')}
        </button>
      </div>
    </form>
  );
}

/**
 * "Add to a list" (step 78f2b) in place of a channel's actions: its title (the focus goes there),
 * each list with its count, "New list" while there is room, Cancel back to the actions. The lists
 * come from the TV when it opens: until then a line says so (none once a note says why not).
 */
function ListPicker({
  t,
  id,
  lists,
  noted,
  on,
  editing,
  pick,
}: {
  readonly t: T;
  readonly id: string;
  readonly lists: readonly ListRow[] | null;
  readonly noted: boolean;
  readonly on: boolean;
  readonly editing: Editing;
  readonly pick: (list: string) => void;
}): ReactNode {
  const title = useRef<HTMLParagraphElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <div role="group" aria-labelledby={`${id}-pick`} data-testid="lineup-picker">
      <p ref={title} id={`${id}-pick`} tabIndex={-1} className="phone__label phone__pick-title">
        {t('remote.addToList')}
      </p>
      {lists === null ? (
        noted ? null : (
          <p role="status" className="phone__hint" data-testid="lineup-pick-line">
            {t('remote.lineupReading')}
          </p>
        )
      ) : (
        <>
          {lists.map((list) => (
            <button key={list.id} type="button" className="phone__act phone__pick" disabled={!on} onClick={() => pick(list.id)} data-testid="lineup-pick" data-list={list.id}>
              <span className="phone__hit-name" dir="auto">
                {list.name ?? t('remote.lineupFavourites')}
              </span>
              <span className="phone__hit-meta">{t('remote.lineupCount', { n: list.count })}</span>
            </button>
          ))}
          {listsRoom(lists.length) ? (
            <button type="button" className="phone__act" disabled={!on} onClick={() => editing.form({ t: 'new', text: '' })} data-testid="lineup-pick-new">
              {t('remote.listNew')}
            </button>
          ) : null}
        </>
      )}
      <button type="button" className="phone__act phone__act--cancel" disabled={!on} onClick={() => editing.form(null)} data-testid="lineup-form-cancel">
        {t('remote.editCancel')}
      </button>
    </div>
  );
}

/** Delete's question (step 78f2b) in place of a list's actions, as the TV asks it: "Delete" and "Cancel" side by side, the focus on Cancel. */
function DeleteQuestion({ t, id, name, on, editing, confirm }: { readonly t: T; readonly id: string; readonly name: string; readonly on: boolean; readonly editing: Editing; readonly confirm: () => void }): ReactNode {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => cancel.current?.focus(), []);
  return (
    <div role="group" aria-labelledby={`${id}-ask`} aria-describedby={`${id}-body`} data-testid="lineup-question">
      <p id={`${id}-ask`} className="phone__label">
        {t('remote.listDeleteTitle')}
      </p>
      <p id={`${id}-body`} className="phone__hint">
        {t('remote.listDeleteBody', { name })}
      </p>
      <div className="phone__pair">
        <button type="button" className="phone__button phone__button--danger" disabled={!on} onClick={confirm} data-testid="lineup-delete">
          {t('remote.listDelete')}
        </button>
        <button ref={cancel} type="button" className="phone__act" disabled={!on} onClick={() => editing.form(null)} data-testid="lineup-form-cancel">
          {t('remote.editCancel')}
        </button>
      </div>
    </div>
  );
}

/**
 * A row's actions under it (step 78f2a), one above another, then Cancel; or a form in their place
 * (step 78f2b: the picker, Delete's question, a list's names; home's "New list" has no row and no
 * actions). While an edit is on its way they wait, and a line says so; the TV's note on an edit it
 * didn't make sits under them. Once an edit settles, or a form closes, with the focus lost (its
 * button went, or waited disabled), the focus goes back to the action used, else the first; a moved
 * row's actions, built again where it lands, do the same.
 */
function RowEdit({
  t,
  id,
  row,
  acts,
  edit,
  enabled,
  busy,
  editing,
  act,
  save,
  confirm,
}: {
  readonly t: T;
  readonly id: string;
  readonly row: RelayRow | null;
  readonly acts: readonly LineupAct[];
  readonly edit: LineupEdit;
  readonly enabled: boolean;
  readonly busy: boolean;
  readonly editing: Editing;
  readonly act: (act: LineupAct) => void;
  readonly save: (form: LineupForm) => void;
  readonly confirm: () => void;
}): ReactNode {
  const box = useRef<HTMLDivElement>(null);
  const was = useRef<{ busy: boolean; form: boolean } | null>(null);
  const formOpen = edit.form !== null;
  useEffect(() => {
    const before = was.current;
    was.current = { busy, form: formOpen };
    const settled = before === null ? edit.act === 'up' || edit.act === 'down' : (before.busy && !busy) || (before.form && !formOpen);
    const active = document.activeElement;
    if (!settled || busy || (active !== null && active !== document.body)) return;
    const buttons = box.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [];
    let target: HTMLButtonElement | undefined = buttons[0];
    for (const button of buttons) if (button.dataset.act === edit.act) target = button;
    target?.focus();
  }, [busy, formOpen, edit.act]);
  const on = enabled && !busy;
  const form = edit.form;
  return (
    <div ref={box} className="phone__acts" id={id} data-testid="lineup-acts">
      {form !== null ? (
        form.t === 'pick' ? (
          <ListPicker t={t} id={id} lists={edit.lists} noted={edit.note !== null} on={on} editing={editing} pick={(list) => (row === null ? undefined : editing.pick(row, list))} />
        ) : form.t === 'delete' ? (
          <DeleteQuestion t={t} id={id} name={row === null ? '' : rowName(t, row)} on={on} editing={editing} confirm={confirm} />
        ) : (
          <EditForm t={t} id={id} form={form} on={on} editing={editing} save={() => save(form)} />
        )
      ) : (
        <>
          {row === null
            ? null
            : acts.map((a) => (
                <button key={a} type="button" className="phone__act" disabled={!on} onClick={() => act(a)} data-testid="lineup-act" data-act={a}>
                  {t(actText(row, a))}
                </button>
              ))}
          <button type="button" className="phone__act phone__act--cancel" disabled={!on} onClick={() => editing.row(null)} data-testid="lineup-cancel">
            {t('remote.editCancel')}
          </button>
        </>
      )}
      {busy ? (
        <p role="status" className="phone__hint" data-testid="lineup-saving">
          {t('remote.editSaving')}
        </p>
      ) : null}
      {edit.note === null ? null : (
        <p role="alert" className="phone__error" data-testid="lineup-edit-note" data-note={edit.note}>
          {t(editNoteText(edit, edit.note))}
        </p>
      )}
    </div>
  );
}

/** Home's sections' headings. */
const SECTION_TEXT: Readonly<Record<'lists' | 'sources', MessageKey>> = { lists: 'remote.lineupLists', sources: 'remote.lineupSources' };
/** What an empty shelf says. */
const EMPTY_TEXT: Readonly<Record<LineupScope['t'], MessageKey>> = {
  lists: 'remote.lineupNoLists',
  sources: 'remote.lineupNoSources',
  groups: 'remote.lineupNoGroups',
  group: 'remote.lineupNoChannels',
  list: 'remote.lineupNoChannels',
};
/** The lineup's notes: the search's, but its own when a scope or a channel is gone. */
const LINEUP_NOTE_TEXT: Readonly<Record<RemoteSearchNote, MessageKey>> = { ...NOTE_TEXT, missing: 'remote.lineupMissing' };

type ItemRow = Extract<RelayRow, { t: 'item' }>;
type OpenRow = Exclude<RelayRow, ItemRow>;

/** A group's or a channel's marks, in words. */
function marksOf(t: T, row: ItemRow | Extract<RelayRow, { t: 'group' }>): string[] {
  const marks: string[] = [];
  if (row.hidden === true) marks.push(t('remote.mark.hidden'));
  if (row.locked === true) marks.push(t('remote.mark.locked'));
  if (row.t === 'item' && row.fav === true) marks.push(t('remote.mark.fav'));
  if (row.t === 'item' && row.edited === true) marks.push(t('remote.mark.edited'));
  return marks;
}

/** The view a source's, a group's or a list's tap opens (a group's from its source's groups). */
function viewOf(row: OpenRow, view: LineupView): LineupView {
  switch (row.t) {
    case 'source':
      return { t: 'groups', src: row.src, source: row.name };
    case 'group':
      return { t: 'group', src: row.src, name: row.name, source: view.t === 'groups' ? view.source : '' };
    case 'list':
      return { t: 'list', id: row.id, name: row.name };
  }
}

/** A view's heading: the source's, the group's or the list's name; home has its sections'. */
function titleOf(t: T, view: LineupView): string | null {
  switch (view.t) {
    case 'home':
      return null;
    case 'groups':
      return view.source;
    case 'group':
      return view.name;
    case 'list':
      return view.name ?? t('remote.lineupFavourites');
  }
}

/** The way into a source, a group or a list: a chevron at the row's end, turned in right-to-left. */
function Go(): ReactNode {
  return (
    <svg className="phone__icon phone__hit-go" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
}

/**
 * A lineup row: a source, a list (its count), a group (its count and marks) opening the next view,
 * or a channel (its number left to right, its name, its marks) that plays on the TV; on the
 * helper's page (`lining.play` null, step 79d1) a channel's row is no button.
 */
function LineupRow({ t, row, view, enabled, lining }: { readonly t: T; readonly row: RelayRow; readonly view: LineupView; readonly enabled: boolean; readonly lining: Lining }): ReactNode {
  const meta: string[] = [];
  if (row.t === 'list' || row.t === 'group') meta.push(t('remote.lineupCount', { n: row.count }));
  if (row.t === 'group' || row.t === 'item') meta.push(...marksOf(t, row));
  const name = rowName(t, row);
  const className = `phone__hit phone__hit--row ${row.t === 'item' ? 'phone__hit--channel' : 'phone__hit--open'}`;
  const inside = (
    <>
      {row.t === 'item' ? (
        <span className="phone__hit-num" dir="ltr" data-testid="lineup-num">
          {row.num ?? ''}
        </span>
      ) : null}
      <span className="phone__hit-body">
        <span className="phone__hit-name" dir="auto">
          {name}
        </span>
        {meta.length === 0 ? null : <span className="phone__hit-meta">{meta.join(' · ')}</span>}
      </span>
      {row.t === 'item' ? null : <Go />}
    </>
  );
  const play = lining.play;
  if (row.t === 'item' && play === null) {
    return (
      <div className={className} data-testid="lineup-row" data-t={row.t} data-key={row.key}>
        {inside}
      </div>
    );
  }
  return (
    <button
      type="button"
      className={className}
      disabled={!enabled}
      onClick={() => (row.t !== 'item' ? lining.open(viewOf(row, view)) : play?.(row.key))}
      data-testid="lineup-row"
      data-t={row.t}
      data-key={row.t === 'item' ? row.key : undefined}
    >
      {inside}
    </button>
  );
}

/**
 * Home's "New list" under the lists (step 78f2b): its name form opens under it (again closes it),
 * and a new list takes the id none of `lists` has.
 */
function NewList({
  t,
  lists,
  edit,
  enabled,
  busy,
  editing,
}: {
  readonly t: T;
  readonly lists: readonly RelayRow[];
  readonly edit: LineupEdit;
  readonly enabled: boolean;
  readonly busy: boolean;
  readonly editing: Editing;
}): ReactNode {
  const open = edit.row !== null && edit.row.t === 'new';
  const id = 'lineup-edit-new';
  return (
    <div className="phone__line">
      <button
        type="button"
        className="phone__act"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={!enabled || busy}
        onClick={() => (open ? editing.row(null) : editing.fresh())}
        data-testid="lineup-new"
      >
        {t('remote.listNew')}
      </button>
      {open ? (
        <RowEdit
          t={t}
          id={id}
          row={null}
          acts={[]}
          edit={edit}
          enabled={enabled}
          busy={busy}
          editing={editing}
          act={() => undefined}
          save={(form) => editing.save(null, form, lists)}
          confirm={() => undefined}
        />
      ) : null}
    </div>
  );
}

/**
 * One scope's rows: home's section heading, a line while its first page comes or when it has none,
 * its rows, "Show more". A row with actions (step 78f2a) has its Edit at its end, and its actions
 * under it while open. Home's lists end with "New list" while there is room (step 78f2b).
 */
function Shelf({
  t,
  shelf,
  view,
  enabled,
  lining,
  heading,
  edit,
  busy,
  editing,
  focusHeading,
}: {
  readonly t: T;
  readonly shelf: LineupShelf;
  readonly view: LineupView;
  readonly enabled: boolean;
  readonly lining: Lining;
  readonly heading: RefObject<HTMLHeadingElement | null> | undefined;
  readonly edit: LineupEdit;
  readonly busy: boolean;
  readonly editing: Editing;
  /** The view's first heading takes the focus (the last row went). */
  readonly focusHeading: () => void;
}): ReactNode {
  const of = shelf.of.t;
  const line = !shelf.answered ? (shelf.loading ? t('remote.lineupReading') : null) : shelf.rows.length === 0 ? t(EMPTY_TEXT[of]) : null;
  // The lists a new list's id must not take: home's, or the picker's.
  const lists = of === 'lists' ? shelf.rows : (edit.lists ?? []);
  // The focus after a row's actions or home's "New list" close, and after "Show more" (step 78h1).
  const box = useRef<HTMLElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const editRow = edit.row;
  const openAt = editRow === null ? -1 : shelf.rows.findIndex((row) => {
    const target = targetOf(row);
    return target !== null && sameTarget(editRow, target);
  });
  const freshOpen = of === 'lists' && editRow !== null && editRow.t === 'new';
  const was = useRef({ at: -1, fresh: false });
  const back = useRef<number | 'new' | null>(null);
  const moreFrom = useRef(-1);
  useEffect(() => {
    const before = was.current;
    was.current = { at: openAt, fresh: freshOpen };
    if (before.at !== -1 && openAt === -1) back.current = before.at;
    if (before.fresh && !freshOpen) back.current = 'new';
    if (back.current !== null && box.current !== null) {
      if (!focusLost()) back.current = null;
      else {
        // Its Edit waits disabled while the view is read again: the focus goes there once it can.
        const target = backTarget(box.current, back.current);
        target?.focus();
        if (target !== null && document.activeElement === target) back.current = null;
        else if (target === null && !shelf.loading) {
          back.current = null;
          focusHeading();
        }
      }
    }
    if (moreFrom.current !== -1 && !shelf.loading) {
      focusBrought(list.current, moreFrom.current, 'lineup-row');
      moreFrom.current = -1;
    }
  });
  return (
    <section ref={box} className="phone__shelf" data-testid="lineup-shelf" data-scope={of}>
      {of === 'lists' || of === 'sources' ? (
        <h2 ref={heading} tabIndex={-1} className="phone__shelf-title">
          {t(SECTION_TEXT[of])}
        </h2>
      ) : null}
      {line === null ? null : (
        <p role="status" className="phone__hint" data-testid="lineup-line">
          {line}
        </p>
      )}
      {shelf.rows.length === 0 ? null : (
        <ul ref={list} className="phone__hits">
          {shelf.rows.map((row, index) => {
            const acts = actionsOf(view, shelf.rows, index, shelf.total);
            const target = targetOf(row);
            if (acts.length === 0 || target === null) {
              return (
                <li key={index}>
                  <LineupRow t={t} row={row} view={view} enabled={enabled} lining={lining} />
                </li>
              );
            }
            const open = edit.row !== null && sameTarget(edit.row, target);
            const id = `lineup-edit-${index}`;
            return (
              <li key={index} className="phone__line">
                <div className="phone__line-row">
                  <LineupRow t={t} row={row} view={view} enabled={enabled} lining={lining} />
                  <button
                    type="button"
                    className="phone__edit"
                    aria-label={t('remote.edit', { name: rowName(t, row) })}
                    aria-expanded={open}
                    aria-controls={open ? id : undefined}
                    disabled={!enabled || busy}
                    onClick={() => editing.row(open ? null : target)}
                    data-testid="lineup-edit"
                  >
                    <Pencil />
                  </button>
                </div>
                {open ? (
                  <RowEdit
                    t={t}
                    id={id}
                    row={row}
                    acts={acts}
                    edit={edit}
                    enabled={enabled}
                    busy={busy}
                    editing={editing}
                    act={(a) => editing.act(view, shelf.rows, index, a)}
                    save={(form) => editing.save(row, form, lists)}
                    confirm={() => editing.confirm(view, shelf.rows, index)}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {shelfHasMore(shelf) ? (
        <button
          type="button"
          className="phone__button"
          disabled={!enabled || busy}
          onClick={() => {
            moreFrom.current = shelf.rows.length;
            lining.more(shelf);
          }}
          data-testid="lineup-more"
        >
          {t('remote.searchMore')}
        </button>
      ) : null}
      {view.t === 'home' && of === 'lists' && shelf.answered && listsRoom(shelf.total) ? <NewList t={t} lists={lists} edit={edit} enabled={enabled} busy={busy} editing={editing} /> : null}
    </section>
  );
}

/**
 * The lineup tab (step 78e2): home (the favourites lists, then the sources), a source's groups, a
 * group's or a list's channels, each with Back and its name but home. A note above the rows says
 * why a read or a tap didn't go; "Try again" reads a view whose first page didn't come. A new view
 * takes the focus to its first heading. Disabled while the link isn't up. A group's and a channel's
 * rows have their edits (step 78f2a). The helper's page draws it on its connected card (step 79d1).
 */
export function LineupPanel({
  t,
  lineup,
  enabled,
  lining,
  editing,
}: {
  readonly t: T;
  readonly lineup: RemoteLineup;
  readonly enabled: boolean;
  readonly lining: Lining;
  readonly editing: Editing;
}): ReactNode {
  const view = lineup.view;
  const busy = editBusy(lineup);
  const back = backOf(view);
  const title = titleOf(t, view);
  const heading = useRef<HTMLHeadingElement>(null);
  const key = JSON.stringify(view);
  const shown = useRef(key);
  useEffect(() => {
    if (shown.current === key) return;
    shown.current = key;
    heading.current?.focus();
  }, [key]);
  const focusHeading = (): void => heading.current?.focus();
  return (
    <div className="phone__lineup" data-testid="lineup" data-view={view.t}>
      {/* An edit that went through, for a screen reader (step 78h1): always here, so each save is read once. */}
      <p role="status" className="phone__sr" data-testid="lineup-saved">
        {lineup.saved ? t('remote.editSaved') : ''}
      </p>
      {back === null ? null : (
        <button type="button" className="phone__link phone__back" disabled={!enabled} onClick={() => lining.open(back)} data-testid="lineup-back">
          {t('remote.lineupBack')}
        </button>
      )}
      {title === null ? null : (
        <h2 ref={heading} tabIndex={-1} className="phone__shelf-title" data-testid="lineup-title">
          <bdi dir="auto">{title}</bdi>
        </h2>
      )}
      {lineup.note === null ? null : (
        <p role="alert" className="phone__error" data-testid="lineup-note" data-note={lineup.note}>
          {t(LINEUP_NOTE_TEXT[lineup.note])}
        </p>
      )}
      {lineup.shelves.map((shelf, index) => (
        <Shelf
          // A new view's shelves start afresh: no focus owed from the last view's.
          key={`${key}:${index}`}
          t={t}
          shelf={shelf}
          view={view}
          enabled={enabled}
          lining={lining}
          heading={title === null && index === 0 ? heading : undefined}
          edit={lineup.edit}
          busy={busy}
          editing={editing}
          focusHeading={focusHeading}
        />
      ))}
      {lineupStuck(lineup) ? (
        <button
          type="button"
          className="phone__button"
          disabled={!enabled}
          onClick={() => {
            lining.open(view);
            // Its button goes as the view is read again: the view's heading takes the focus.
            focusHeading();
          }}
          data-testid="lineup-retry"
        >
          {t('remote.lineupRetry')}
        </button>
      ) : null}
    </div>
  );
}

/** The box's input type: the TV field's kind (a phone shows its own keyboard for each). */
const INPUT_TYPE: Readonly<Record<RemoteField['input'], string>> = { text: 'text', url: 'url', password: 'password', tel: 'tel' };

/**
 * The box (step 78c): always above the pad, so the pad never moves. With the TV's field, its label
 * (in the TV's language, marked with it for a screen reader's voice: step 78h1), an input of its kind
 * and "Done"; with none, or while the link isn't up, disabled. A name reads in its own direction; a
 * link, a login, a password and digits left to right.
 */
function TypeBox({
  t,
  field,
  typed,
  enabled,
  typing,
  tvLang,
}: {
  readonly t: T;
  readonly field: RemoteField | null;
  readonly typed: string;
  readonly enabled: boolean;
  readonly typing: Typing;
  readonly tvLang: string | null;
}): ReactNode {
  const on = enabled && field !== null;
  const label = field === null || field.label === '' ? null : field.label;
  // Under the row, not a placeholder (one is cut at a phone's width): always a line, so the pad
  // stays under the thumb as the TV's focus moves. The label is the TV's word, so the line says
  // when to trust it (step 98f2): only with the box on one's own TV.
  const hint = t(field === null ? 'remote.typeNone' : field.input === 'password' ? 'remote.typePassword' : 'remote.typeOn');
  return (
    <form
      className="phone__type"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (on) typing.submit();
      }}
      data-testid="type"
    >
      <label className="phone__label" htmlFor="type" dir={label === null ? undefined : 'auto'} lang={label === null || tvLang === null ? undefined : tvLang} data-testid="type-label">
        {label ?? t('remote.type')}
      </label>
      <div className="phone__row">
        <input
          id="type"
          className="phone__input"
          type={field === null ? 'text' : INPUT_TYPE[field.input]}
          dir={field === null || field.input === 'text' ? 'auto' : 'ltr'}
          value={typed}
          onChange={(event) => typing.type(event.target.value)}
          disabled={!on}
          aria-describedby="type-hint"
          maxLength={field === null ? undefined : field.max}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          data-testid="type-input"
          data-input={field === null ? 'none' : field.input}
        />
        <button type="submit" className="phone__button phone__type-done" disabled={!on} data-testid="type-done">
          {t('remote.typeDone')}
        </button>
      </div>
      <p id="type-hint" className="phone__hint" data-testid="type-hint">
        {hint}
      </p>
    </form>
  );
}

/** "Keep this phone as a helper" (step 79a3): opened, its name typed, asked (or asked again), closed; its button, for the focus on the way back. */
interface Helping {
  readonly open: () => void;
  readonly input: (name: string) => void;
  readonly ask: (helper: RemoteHelper) => void;
  readonly close: () => void;
  readonly button: RefObject<HTMLButtonElement | null>;
  /** The helper's page in the page's language (step 79c2), for the done note's link. */
  readonly tvs: string;
  /** The page on the phone's home screen (step 96x). */
  readonly install: InstallView;
}

const HELPER_NOTE_TEXT: Readonly<Record<HelperNote, MessageKey>> = {
  refused: 'remote.helperRefused',
  full: 'remote.helperFull',
  busy: 'remote.helperBusy',
  locked: 'remote.searchLocked',
  failed: 'remote.searchFailed',
  storage: 'remote.helperStorage',
};

/**
 * The helper's section in place of the tabs (step 79a3): the form, the ask on its way with the six
 * digits to compare with the TV's, then the TV's answer. Each step takes the focus to its heading.
 */
function HelperPanel({ t, helper, sas, enabled, helping }: { readonly t: T; readonly helper: RemoteHelper; readonly sas: string; readonly enabled: boolean; readonly helping: Helping }): ReactNode {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), [helper.step]);
  let body: ReactNode;
  if (helper.step === 'form') {
    body = (
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (enabled) helping.ask(helper);
        }}
        data-testid="helper-form"
      >
        <p className="phone__hint">{t('remote.helperBody')}</p>
        {/* Before the TV is asked: an iPhone's Home Screen app has its own storage, so the key belongs there (step 96x). */}
        {helping.install.kind === 'ios' ? <InstallNote t={t} install={helping.install} heading={title} /> : null}
        <label className="phone__label" htmlFor="helper-name">
          {t('remote.helperName')}
        </label>
        <input
          id="helper-name"
          className="phone__input"
          type="text"
          dir="auto"
          value={helper.name}
          onChange={(event) => helping.input(event.target.value)}
          maxLength={RELAY_HELPER_NAME_MAX}
          aria-describedby="helper-name-hint"
          aria-invalid={helper.bad}
          autoComplete="off"
          enterKeyHint="send"
          data-testid="helper-name"
        />
        <p id="helper-name-hint" className={helper.bad ? 'phone__error' : 'phone__hint'} role={helper.bad ? 'alert' : undefined} data-testid="helper-hint">
          {t(helper.bad ? 'remote.helperNameError' : 'remote.helperNameHint')}
        </p>
        <div className="phone__pair">
          <button type="submit" className="phone__button" disabled={!enabled} data-testid="helper-ask">
            {t('remote.helperAsk')}
          </button>
          <button type="button" className="phone__act" onClick={helping.close} data-testid="helper-cancel">
            {t('remote.editCancel')}
          </button>
        </div>
      </form>
    );
  } else if (helper.step === 'asking') {
    body = (
      <>
        <p className="phone__label">{t('remote.helperCheck')}</p>
        <Sas sas={sas} t={t} />
        <p role="status" className="phone__muted" data-testid="helper-status">
          {t('remote.helperWaiting')}
        </p>
      </>
    );
  } else if (helper.step === 'done') {
    body = (
      <>
        <p role="status" className="phone__result" data-testid="helper-status">
          {t('remote.helperDone')}
        </p>
        <button type="button" className="phone__button" onClick={helping.close} data-testid="helper-finish">
          {t('remote.helperFinish')}
        </button>
        {/* The helper's page (step 79c2), to bookmark: this phone's TVs, and a connect from anywhere. */}
        <a className="phone__act" href={helping.tvs} data-testid="helper-tvs">
          {t('remote.helperTvs')}
        </a>
        {helping.install.kind === 'offer' ? <InstallNote t={t} install={helping.install} heading={title} /> : null}
      </>
    );
  } else {
    const note = helper.note ?? 'failed';
    body = (
      <>
        <p role="alert" className="phone__error" data-testid="helper-status">
          {t(HELPER_NOTE_TEXT[note])}
        </p>
        <div className={note === 'storage' ? undefined : 'phone__pair'}>
          {note === 'storage' ? null : (
            <button type="button" className="phone__button" disabled={!enabled} onClick={() => helping.ask(helper)} data-testid="helper-again">
              {t('remote.helperAgain')}
            </button>
          )}
          <button type="button" className="phone__act" onClick={helping.close} data-testid="helper-back">
            {t('remote.helperBack')}
          </button>
        </div>
      </>
    );
  }
  return (
    <section className="phone__helper" aria-labelledby="helper-title" data-testid="helper" data-step={helper.step} data-note={helper.note ?? undefined}>
      <h2 ref={title} id="helper-title" tabIndex={-1} className="phone__shelf-title" data-testid="helper-title">
        {t('remote.helper')}
      </h2>
      {body}
    </section>
  );
}

function card(t: T, heading: RefObject<HTMLHeadingElement | null>, title: MessageKey, children: ReactNode): ReactNode {
  return (
    <section className="phone__card">
      <h1 ref={heading} tabIndex={-1} className="phone__title">
        {t(title)}
      </h1>
      {children}
    </section>
  );
}

/** An arrow's chevron, pointing up; the CSS turns it for the others. */
function Chevron(): ReactNode {
  return (
    <svg className="phone__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M5 15.5l7-7 7 7" />
    </svg>
  );
}

/** Mute's face: a speaker with a cross. */
function Muted(): ReactNode {
  return (
    <svg className="phone__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path className="phone__icon-fill" d="M3 9.5v5h3.5L12 19V5L6.5 9.5z" />
      <path d="M16 9.5l5 5M21 9.5l-5 5" />
    </svg>
  );
}

/** Play and pause, side by side. */
function PlayPause(): ReactNode {
  return (
    <svg className="phone__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path className="phone__icon-fill" d="M3 6v12l8-6z" />
      <path d="M15.5 6.5v11M20 6.5v11" />
    </svg>
  );
}

/**
 * The pad (step 78b1): left to right in both languages, as the remote (the arrows are physical; the
 * TV's navigator swaps LEFT and RIGHT in its right-to-left screens itself). A button's own text
 * reads in the page's direction. Its keys wait while the link isn't up. A held arrow or channel key
 * repeats (step 78h2), and so does the volume; a long press opens no menu. `sound`: the sound
 * buttons the TV takes (step 96x), no row without one.
 */
function Pad({ t, enabled, pad, dir, sound }: { readonly t: T; readonly enabled: boolean; readonly pad: KeyRepeat; readonly dir: 'ltr' | 'rtl'; readonly sound: readonly RelaySoundOp[] }): ReactNode {
  const sounds = PAD_SOUND.filter((key) => sound.includes(SOUND_OPS[key]));
  // A hold ends with the link (its keys go disabled, and a disabled key's up may never come).
  useEffect(() => {
    if (!enabled) pad.stop();
  }, [enabled, pad]);
  // And with the page hidden, or the pad gone (another tab, another view).
  useEffect(() => {
    const hidden = (): void => {
      if (document.visibilityState === 'hidden') pad.stop();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      pad.stop();
    };
  }, [pad]);
  const button = (key: PadPress, face: ReactNode, label: string | undefined, className: string): ReactNode => (
    <button
      key={key}
      type="button"
      className={`phone__key ${className}`}
      dir={dir}
      aria-label={label}
      disabled={!enabled}
      onPointerDown={(event) => {
        if (event.button === 0) pad.down(key);
      }}
      onPointerUp={() => pad.stop()}
      onPointerCancel={() => pad.stop()}
      onPointerLeave={() => pad.stop()}
      onContextMenu={(event) => event.preventDefault()}
      // A keyboard's click (no pointer: `detail` 0) is always one key.
      onClick={(event) => pad.click(key, event.detail > 0)}
      data-key={key}
    >
      {face}
    </button>
  );
  const named = (key: Exclude<PadPress, (typeof PAD_DIGITS)[number]>, face: ReactNode, className = ''): ReactNode => button(key, face, t(PAD_LABELS[key]), className);
  return (
    <div className="phone__pad" dir="ltr" role="group" aria-label={t('remote.pad')} data-testid="pad">
      <div className="phone__pad-row">{PAD_TOP.map((key) => named(key, key === 'BACK' ? t('remote.key.BACK') : <PlayPause />))}</div>
      <div className="phone__dpad">{PAD_ARROWS.map((key) => named(key, key === 'OK' ? t('remote.key.OK') : <Chevron />, `phone__key--${key.toLowerCase()}`))}</div>
      <div className="phone__pad-row">{PAD_CHANNELS.map((key) => named(key, t(key === 'CH_UP' ? 'remote.chUp' : 'remote.chDown')))}</div>
      {sounds.length > 0 && <div className="phone__pad-row">{sounds.map((key) => named(key, key === 'MUTE' ? <Muted /> : t(key === 'VOL_UP' ? 'remote.volUp' : 'remote.volDown')))}</div>}
      <div className="phone__pad-row phone__pad-row--colours">{PAD_COLOURS.map((key) => named(key, null, `phone__key--colour phone__key--${key.toLowerCase()}`))}</div>
      <div className="phone__digits">{PAD_DIGITS.map((key) => button(key, padDigit(key), undefined, key === 'DIGIT_0' ? 'phone__key--zero' : ''))}</div>
    </div>
  );
}

/** The six digits, as the TV shows them: two groups of three, left to right in both languages. */
function Sas({ sas, t }: { readonly sas: string; readonly t: T }): ReactNode {
  return (
    <p className="phone__sas-row">
      <span className="phone__label">{t('remote.number')}</span>
      <span className="phone__sas" dir="ltr" translate="no" data-testid="sas">
        {`${sas.slice(0, 3)} ${sas.slice(3)}`}
      </span>
    </p>
  );
}

/** The code's error, in the page's words. */
function codeError(t: T, view: Extract<RemoteView, { kind: 'code' }>): string {
  if (view.error === 'format') return t('code.format', { example: EXAMPLE_CODE });
  if (view.error === 'unknown') return t('code.unknown');
  if (view.error === 'limited') return t('error.limited', { n: Math.ceil(view.retryAfterS / 60) });
  return t('error.network');
}

function CodeEntry({ view, t, heading, entry }: { view: Extract<RemoteView, { kind: 'code' }>; t: T; heading: RefObject<HTMLHeadingElement | null>; entry: Entry }): ReactNode {
  const error = view.error;
  return card(
    t,
    heading,
    'remote.codeTitle',
    <>
      {/* In the app on the home screen, only the code: a camera's scan opens the browser (step 96x). */}
      <p className="phone__muted" data-testid="code-how">
        {t(entry.tvs === null ? 'remote.codeBody' : 'helper.tvs.emptyApp')}
      </p>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          entry.submit();
        }}
      >
        <label className="phone__label" htmlFor="code">
          {t('code.label')}
        </label>
        <input
          id="code"
          className="phone__input phone__input--code"
          dir="ltr"
          value={view.input}
          onChange={(event) => entry.input(event.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={16}
          aria-invalid={error === 'format' || error === 'unknown' ? true : undefined}
          aria-describedby={error === null ? undefined : 'code-error'}
          readOnly={view.busy}
          data-testid="code"
        />
        {error === null ? null : (
          <p id="code-error" role="alert" className="phone__error" data-error={error} data-testid="code-error">
            {codeError(t, view)}
          </p>
        )}
        <button type="submit" className="phone__button" disabled={view.busy} data-testid="code-submit">
          {view.busy ? t('code.checking') : t('remote.codeContinue')}
        </button>
      </form>
      {entry.tvs === null ? null : (
        <a className="phone__act phone__act--cancel" href={entry.tvs} data-testid="code-tvs">
          {t('helper.tvs.back')}
        </a>
      )}
      <p className="phone__private">{t('remote.private')}</p>
    </>,
  );
}

function body(
  view: RemoteView,
  t: T,
  heading: RefObject<HTMLHeadingElement | null>,
  act: (why: PhoneEndReason) => void,
  entry: Entry,
  pad: KeyRepeat,
  typing: Typing,
  searching: Searching,
  lining: Lining,
  editing: Editing,
  helping: Helping,
  dir: 'ltr' | 'rtl',
  tvLang: string | null,
  sound: readonly RelaySoundOp[],
): ReactNode {
  switch (view.kind) {
    // The helper's list and its ends: `HelperTvs.tsx` draws them on `/h` (step 79c2); `/r` never reaches them.
    case 'starting':
    case 'tvs':
    case 'helperEnded':
      return null;
    case 'bad':
      return card(
        t,
        heading,
        'remote.badTitle',
        <>
          <p role="alert">{t('remote.bad')}</p>
          <button type="button" className="phone__button" onClick={entry.typeCode} data-testid="action">
            {t('remote.badAction')}
          </button>
        </>,
      );
    case 'code':
      return <CodeEntry view={view} t={t} heading={heading} entry={entry} />;
    case 'connecting':
      return card(
        t,
        heading,
        'remote.title',
        <p role="status" className="phone__muted" data-testid="status">
          {t('remote.connecting')}
        </p>,
      );
    case 'waiting':
      return card(
        t,
        heading,
        'remote.title',
        <>
          <p role="status" data-testid="status">
            {t('remote.waiting')}
          </p>
          <p className="phone__muted">{t('remote.waitingHint')}</p>
        </>,
      );
    case 'pairing':
      return card(
        t,
        heading,
        'remote.pairingTitle',
        <>
          <Sas sas={view.sas} t={t} />
          <p role="status" data-testid="status">
            {t('remote.pairing')}
          </p>
          <p className="phone__private">{t('remote.private')}</p>
        </>,
      );
    case 'connected':
      return card(
        t,
        heading,
        'remote.connectedTitle',
        <>
          <p role="status" aria-live="polite" className={view.link === 'up' ? 'phone__result' : 'phone__muted'} data-testid="status" data-link={view.link}>
            {t(LINK_TEXT[view.link])}
          </p>
          {view.helper !== null ? (
            <HelperPanel t={t} helper={view.helper} sas={view.sas} enabled={view.link === 'up'} helping={helping} />
          ) : (
            <>
              <Tabs t={t} tab={view.tab} choose={searching.tab} />
              <div className="phone__panel" role="tabpanel" id={`panel-${view.tab}`} aria-labelledby={`tab-${view.tab}`} data-testid={`panel-${view.tab}`}>
                {view.tab === 'search' ? (
                  <SearchPanel t={t} search={view.search} enabled={view.link === 'up'} searching={searching} />
                ) : view.tab === 'lineup' ? (
                  <LineupPanel t={t} lineup={view.lineup} enabled={view.link === 'up'} lining={lining} editing={editing} />
                ) : (
                  <>
                    {view.refused === null ? null : (
                      <p role="alert" className="phone__error" data-testid="key-note" data-refused={view.refused}>
                        {t(REFUSED_TEXT[view.refused])}
                      </p>
                    )}
                    <TypeBox t={t} field={view.field} typed={view.typed} enabled={view.link === 'up'} typing={typing} tvLang={tvLang} />
                    <Pad t={t} enabled={view.link === 'up'} pad={pad} dir={dir} sound={sound} />
                  </>
                )}
              </div>
              <button ref={helping.button} type="button" className="phone__act phone__helper-open" onClick={helping.open} data-testid="helper-open">
                {t('remote.helper')}
              </button>
            </>
          )}
          <p className="phone__private">{t('remote.private')}</p>
        </>,
      );
    case 'ended': {
      const text = END_TEXT[view.why];
      return card(
        t,
        heading,
        text.title,
        <>
          <p role="status" data-testid="status" data-why={view.why}>
            {t(text.body)}
          </p>
          {text.action === undefined ? null : (
            <button type="button" className="phone__button" onClick={() => act(view.why)} data-testid="action">
              {t(text.action)}
            </button>
          )}
        </>,
      );
    }
  }
}
