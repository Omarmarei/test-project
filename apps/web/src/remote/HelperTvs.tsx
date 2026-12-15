/**
 * The helper's page's own views (RELAY step 79c2, ADR-017, `/h`): the TVs this phone helps, from
 * its helper store (`helper-store.ts`), each with Connect, Rename and Forget, one form at a time
 * under its TV; then a connect's way (no digits: the phone's key proves it, and the TV asks
 * nothing), the connected card ("Connected to ‹name›", the link's line, then three tabs: the TV's
 * lineup from step 79d1, its settings from step 79d2 and "Add a source" from 79d3; Disconnect), and its ends, each with a way
 * on and "Back to your TVs". `RemotePage` draws these in
 * its helper entry (`remote.ts`'s `startHelpers`); the TV's name lives only on this phone, and a
 * TV without one is its platform's ("Samsung TV", "LG TV"). Every text comes from `catalog.ts`.
 */
import type { ReactNode, RefObject } from 'react';
import { useEffect, useRef } from 'react';
import type { RelayPrefsSet } from '@lablo/protocol/relay-frames';
import { RELAY_HELPER_NAME_MAX } from '@lablo/protocol/relay-frames';
import type { MessageKey } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { LOCALES } from '../phone/lang';
import type { HelperAddActs } from './HelperAdd';
import { HelperAdd } from './HelperAdd';
import { HelperPrefs } from './HelperPrefs';
import type { InstallView } from './InstallNote';
import { InstallNote } from './InstallNote';
import type { HelperEnd, HelperTvRow, HelperTvsForm, RemoteLineup, RemoteLink, RemoteTab, RemoteView } from './state';

type T = (key: MessageKey, values?: Readonly<Record<string, string | number>>) => string;

/** What the helper's views ask for: the controller's (`Helpers`) list, connect and forms, the forms' state, a reload. */
export interface HelperActs {
  readonly list: () => void;
  readonly connect: (id: string) => void;
  readonly disconnect: () => void;
  readonly rename: (id: string, text: string) => void;
  readonly forget: (id: string) => void;
  /** A row's Rename (with the name it starts with) or Forget, or Cancel (null). */
  readonly form: (form: { readonly t: HelperTvsForm['t']; readonly id: string; readonly text: string } | null) => void;
  readonly input: (text: string) => void;
  readonly reload: () => void;
  /** The connected card's tab chosen (step 79d2). */
  readonly tab: (tab: RemoteTab) => void;
  /** The TV's settings read, or one changed (step 79d2: the controller's `prefs`). */
  readonly prefs: (set?: RelayPrefsSet) => void;
  /** The add form's kind, its fields, and its send (step 79d3: the controller's `add`). */
  readonly add: HelperAddActs;
}

/**
 * The helper's page in `RemotePage`: the page's language, the TV a connect is with, the acts, and
 * the TV's lineup on the connected card (step 79d1: `RemotePage`'s `LineupPanel`, its channels
 * playing nothing), enabled while the link is up.
 */
export interface HelperPage {
  readonly lang: Lang;
  readonly row: HelperTvRow | null;
  readonly acts: HelperActs;
  readonly lineup: (lineup: RemoteLineup, enabled: boolean) => ReactNode;
  /** The page on the phone's home screen (step 96x), and `/r`'s typed code in the page's language. */
  readonly install: InstallView;
  readonly code: string;
}

/** A TV as this phone names it: the helper's own name, else its platform's. */
export function tvName(t: T, row: HelperTvRow): string {
  return row.name ?? t(`helper.tvs.${row.tv}`);
}

/** The day a TV was kept, in the page's language (`LOCALES`: Latin digits in Arabic too, as the buy page's prices). */
export function dayOf(lang: Lang, added: number): string {
  return new Intl.DateTimeFormat(LOCALES[lang], { day: 'numeric', month: 'long', year: 'numeric' }).format(added);
}

const LINK_TEXT: Readonly<Record<RemoteLink, MessageKey>> = { up: 'remote.up', down: 'remote.down', away: 'remote.away' };

const END_BODY: Readonly<Record<HelperEnd, MessageKey>> = {
  closed: 'helper.tvs.closed',
  limited: 'helper.tvs.limited',
  unreachable: 'helper.tvs.unreachable',
  silent: 'helper.tvs.silent',
  removed: 'helper.tvs.removed',
  over: 'helper.tvs.over',
  version: 'remote.version',
};

/**
 * The view on the helper's page, or undefined for a view it shares with `/r` (`starting`). A
 * connect's views need the TV it is with; the controller always names it first.
 */
export function helperView(view: RemoteView, t: T, heading: RefObject<HTMLHeadingElement | null>, page: HelperPage): ReactNode | undefined {
  const row = page.row;
  switch (view.kind) {
    case 'tvs':
      return <HelperTvs t={t} lang={page.lang} view={view} heading={heading} acts={page.acts} install={page.install} code={page.code} />;
    case 'connecting':
    case 'waiting':
    case 'pairing':
      return row === null ? undefined : <OnTheWay t={t} heading={heading} name={tvName(t, row)} acts={page.acts} />;
    case 'connected':
      return row === null ? undefined : <Connected t={t} heading={heading} name={tvName(t, row)} view={view} acts={page.acts} lineup={page.lineup(view.lineup, view.link === 'up')} />;
    case 'helperEnded':
      return row === null ? undefined : <Ended t={t} heading={heading} row={row} view={view} acts={page.acts} />;
    default:
      return undefined;
  }
}

type TvsView = Extract<RemoteView, { kind: 'tvs' }>;

/**
 * The list (the `tvs` view): the newest kept first, each its name, the day it was kept, Connect,
 * then Rename and Forget side by side; an open form takes their place. A failed write's note sits
 * over the list; a store that won't open says only that. A TV forgotten takes the focus to the title.
 * Under the TVs, the way to the home screen (step 96x). With none, `/r`'s typed code; opened from the
 * home screen the words name only that, for a camera's scan opens the browser.
 */
function HelperTvs({
  t,
  lang,
  view,
  heading,
  acts,
  install,
  code,
}: {
  readonly t: T;
  readonly lang: Lang;
  readonly view: TvsView;
  readonly heading: RefObject<HTMLHeadingElement | null>;
  readonly acts: HelperActs;
  readonly install: InstallView;
  readonly code: string;
}): ReactNode {
  const { rows, form, note } = view;
  const count = useRef(rows.length);
  useEffect(() => {
    if (rows.length < count.current) heading.current?.focus();
    count.current = rows.length;
  }, [rows.length, heading]);
  let list: ReactNode;
  if (note === 'storage') {
    list = (
      <p role="alert" className="phone__error" data-testid="tvs-note" data-note="storage">
        {t('helper.tvs.storage')}
      </p>
    );
  } else if (rows.length === 0) {
    list = (
      <>
        <p role="status" data-testid="tvs-empty">
          {t('helper.tvs.empty')}
        </p>
        <p className="phone__muted" data-testid="tvs-how">
          {t(install.kind === 'app' ? 'helper.tvs.emptyApp' : 'helper.tvs.emptyHow')}
        </p>
        <a className="phone__act" href={code} data-testid="tvs-code">
          {t('helper.tvs.typeCode')}
        </a>
        {/* With no TV to open, Android's button waits; an iPhone's own app is where the TV belongs. */}
        {install.kind === 'ios' ? <InstallNote t={t} install={install} heading={heading} /> : null}
      </>
    );
  } else {
    list = (
      <>
        {note === 'failed' ? (
          <p role="alert" className="phone__error" data-testid="tvs-note" data-note="failed">
            {t('helper.tvs.failed')}
          </p>
        ) : null}
        <p className="phone__muted">{t('helper.tvs.body')}</p>
        <ul className="phone__tvs" data-testid="tvs">
          {rows.map((row, index) => (
            <TvRow key={row.id} t={t} lang={lang} id={`tv-${index}`} row={row} form={form?.id === row.id ? form : null} other={form !== null && form.id !== row.id} acts={acts} />
          ))}
        </ul>
        <InstallNote t={t} install={install} heading={heading} />
      </>
    );
  }
  return (
    <section className="phone__card">
      <h1 ref={heading} tabIndex={-1} className="phone__title">
        {t('helper.tvs.title')}
      </h1>
      {list}
      <p className="phone__private">{t('remote.private')}</p>
    </section>
  );
}

/**
 * A TV of the list. Its buttons name it for a screen reader (`aria-describedby`); while another
 * row's form is open, Rename and Forget wait (one form at a time), and while a write goes, all do.
 * Back from its form, the focus goes to the button that opened it.
 */
function TvRow({
  t,
  lang,
  id,
  row,
  form,
  other,
  acts,
}: {
  readonly t: T;
  readonly lang: Lang;
  readonly id: string;
  readonly row: HelperTvRow;
  readonly form: HelperTvsForm | null;
  readonly other: boolean;
  readonly acts: HelperActs;
}): ReactNode {
  const name = tvName(t, row);
  const opener = useRef<HelperTvsForm['t']>('rename');
  const renameButton = useRef<HTMLButtonElement>(null);
  const forgetButton = useRef<HTMLButtonElement>(null);
  const open = form !== null;
  const was = useRef(open);
  useEffect(() => {
    if (was.current && !open) (opener.current === 'forget' ? forgetButton : renameButton).current?.focus();
    was.current = open;
  }, [open]);
  const openForm = (kind: HelperTvsForm['t']): void => {
    opener.current = kind;
    acts.form({ t: kind, id: row.id, text: kind === 'rename' ? name : '' });
  };
  let below: ReactNode;
  if (form?.t === 'rename') below = <RenameForm t={t} id={id} form={form} acts={acts} />;
  else if (form?.t === 'forget') below = <ForgetQuestion t={t} id={id} name={name} form={form} acts={acts} />;
  else {
    below = (
      <>
        <button type="button" className="phone__button" onClick={() => acts.connect(row.id)} aria-describedby={`${id}-name`} data-testid="tv-connect">
          {t('helper.tvs.connect')}
        </button>
        <div className="phone__pair">
          <button ref={renameButton} type="button" className="phone__act" disabled={other} onClick={() => openForm('rename')} aria-describedby={`${id}-name`} data-testid="tv-rename">
            {t('helper.tvs.rename')}
          </button>
          <button ref={forgetButton} type="button" className="phone__act" disabled={other} onClick={() => openForm('forget')} aria-describedby={`${id}-name`} data-testid="tv-forget">
            {t('helper.tvs.forget')}
          </button>
        </div>
      </>
    );
  }
  return (
    <li className="phone__tv" data-testid="tv" data-id={row.id} data-form={form?.t}>
      <p id={`${id}-name`} className="phone__tv-name" dir="auto" data-testid="tv-name">
        {name}
      </p>
      <p className="phone__hint" data-testid="tv-added">
        {t('helper.tvs.added', { day: dayOf(lang, row.added) })}
      </p>
      {below}
    </li>
  );
}

/** Rename: the name's field (its text the row's name to start), Save and Cancel; a blank name says so under the field. */
function RenameForm({ t, id, form, acts }: { readonly t: T; readonly id: string; readonly form: HelperTvsForm; readonly acts: HelperActs }): ReactNode {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!form.busy) acts.rename(form.id, form.text);
      }}
      data-testid="tv-form"
      data-form="rename"
    >
      <label className="phone__label" htmlFor={`${id}-input`}>
        {t('helper.tvs.nameLabel')}
      </label>
      <input
        ref={field}
        id={`${id}-input`}
        className="phone__input"
        type="text"
        dir="auto"
        value={form.text}
        onChange={(event) => acts.input(event.target.value)}
        readOnly={form.busy}
        maxLength={RELAY_HELPER_NAME_MAX}
        aria-describedby={`${id}-hint`}
        aria-invalid={form.bad ? true : undefined}
        autoComplete="off"
        enterKeyHint="done"
        data-testid="tv-name-input"
      />
      <p id={`${id}-hint`} className={form.bad ? 'phone__error' : 'phone__hint'} role={form.bad ? 'alert' : undefined} data-testid="tv-name-hint">
        {t(form.bad ? 'helper.tvs.nameError' : 'helper.tvs.nameHint')}
      </p>
      <div className="phone__pair">
        <button type="submit" className="phone__button" disabled={form.busy} data-testid="tv-save">
          {t(form.busy ? 'helper.tvs.saving' : 'remote.editSave')}
        </button>
        <button type="button" className="phone__act" disabled={form.busy} onClick={() => acts.form(null)} data-testid="tv-cancel">
          {t('remote.editCancel')}
        </button>
      </div>
    </form>
  );
}

/** Forget's question: what it does (local only: the TV removes a phone itself), Forget and Cancel; the focus on Cancel. */
function ForgetQuestion({ t, id, name, form, acts }: { readonly t: T; readonly id: string; readonly name: string; readonly form: HelperTvsForm; readonly acts: HelperActs }): ReactNode {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => cancel.current?.focus(), []);
  return (
    <div role="group" aria-labelledby={`${id}-ask`} aria-describedby={`${id}-body`} data-testid="tv-form" data-form="forget">
      <p id={`${id}-ask`} className="phone__label">
        {t('helper.tvs.forgetTitle', { name })}
      </p>
      <p id={`${id}-body`} className="phone__hint">
        {t('helper.tvs.forgetBody')}
      </p>
      <div className="phone__pair">
        <button type="button" className="phone__button phone__button--danger" disabled={form.busy} onClick={() => acts.forget(form.id)} data-testid="tv-forget-confirm">
          {t(form.busy ? 'helper.tvs.saving' : 'helper.tvs.forget')}
        </button>
        <button ref={cancel} type="button" className="phone__act" disabled={form.busy} onClick={() => acts.form(null)} data-testid="tv-cancel">
          {t('remote.editCancel')}
        </button>
      </div>
    </div>
  );
}

function OnTheWay({ t, heading, name, acts }: { readonly t: T; readonly heading: RefObject<HTMLHeadingElement | null>; readonly name: string; readonly acts: HelperActs }): ReactNode {
  return (
    <section className="phone__card">
      <h1 ref={heading} tabIndex={-1} className="phone__title">
        {t('helper.tvs.connectingTitle', { name })}
      </h1>
      <p role="status" className="phone__muted" data-testid="status">
        {t('remote.connecting')}
      </p>
      <button type="button" className="phone__act phone__act--cancel" onClick={acts.list} data-testid="tv-back">
        {t('helper.tvs.back')}
      </button>
    </section>
  );
}

/** The connected card's tabs: the TV's lineup, its settings (step 79d2), then "Add a source" (79d3). */
const TABS = ['lineup', 'settings', 'add'] as const;
const TAB_TEXT: Readonly<Record<(typeof TABS)[number], MessageKey>> = { lineup: 'remote.tabLineup', settings: 'helper.tabSettings', add: 'helper.tabAdd' };

/**
 * Connected (step 79c2): the TV's name, the link's line, three tabs, the TV's lineup (step 79d1),
 * its settings (step 79d2) and its add (79d3), Disconnect. A connect starts on the lineup (the view's tab is `/r`'s
 * `pad` until one is chosen).
 */
function Connected({
  t,
  heading,
  name,
  view,
  acts,
  lineup,
}: {
  readonly t: T;
  readonly heading: RefObject<HTMLHeadingElement | null>;
  readonly name: string;
  readonly view: Extract<RemoteView, { kind: 'connected' }>;
  readonly acts: HelperActs;
  readonly lineup: ReactNode;
}): ReactNode {
  const link = view.link;
  const tab = view.tab === 'settings' || view.tab === 'add' ? view.tab : 'lineup';
  return (
    <section className="phone__card">
      <h1 ref={heading} tabIndex={-1} className="phone__title">
        {t('helper.tvs.connectedTitle', { name })}
      </h1>
      <p role="status" aria-live="polite" className={link === 'up' ? 'phone__result' : 'phone__muted'} data-testid="status" data-link={link}>
        {t(LINK_TEXT[link])}
      </p>
      {link === 'up' ? <p className="phone__muted">{t('helper.tvs.shown')}</p> : null}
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
            onClick={() => acts.tab(id)}
            data-testid={`tab-${id}`}
          >
            {t(TAB_TEXT[id])}
          </button>
        ))}
      </div>
      {tab === 'lineup' ? (
        <div className="phone__panel" role="tabpanel" id="panel-lineup" aria-labelledby="tab-lineup" data-testid="panel-lineup">
          {lineup}
        </div>
      ) : tab === 'settings' ? (
        <HelperPrefs t={t} prefs={view.prefs} live={link === 'up'} send={acts.prefs} />
      ) : (
        <HelperAdd t={t} add={view.add} live={link === 'up'} acts={acts.add} />
      )}
      <button type="button" className="phone__button" onClick={acts.disconnect} data-testid="tv-disconnect">
        {t('helper.tvs.disconnect')}
      </button>
      <p className="phone__private">{t('remote.private')}</p>
    </section>
  );
}

/**
 * A connect's end: why, then a way on (Try again; Connect again after the TV's bye; Forget this TV
 * when the TV no longer has this phone; Reload for a newer TV), and "Back to your TVs".
 */
function Ended({
  t,
  heading,
  row,
  view,
  acts,
}: {
  readonly t: T;
  readonly heading: RefObject<HTMLHeadingElement | null>;
  readonly row: HelperTvRow;
  readonly view: Extract<RemoteView, { kind: 'helperEnded' }>;
  readonly acts: HelperActs;
}): ReactNode {
  const why = view.why;
  const name = tvName(t, row);
  const title = why === 'over' ? t('helper.tvs.overTitle', { name }) : why === 'version' ? t('remote.versionTitle') : t('helper.tvs.failedTitle', { name });
  const busy = view.forget === 'busy';
  let next: ReactNode;
  if (why === 'removed') {
    next = (
      <button type="button" className="phone__button phone__button--danger" disabled={busy} onClick={() => acts.forget(row.id)} data-testid="tv-forget-this">
        {t(busy ? 'helper.tvs.saving' : 'helper.tvs.forgetThis')}
      </button>
    );
  } else if (why === 'version') {
    next = (
      <button type="button" className="phone__button" onClick={acts.reload} data-testid="tv-reload">
        {t('remote.versionAction')}
      </button>
    );
  } else {
    next = (
      <button type="button" className="phone__button" onClick={() => acts.connect(row.id)} data-testid="tv-again">
        {t(why === 'over' ? 'helper.tvs.connectAgain' : 'helper.tvs.again')}
      </button>
    );
  }
  return (
    <section className="phone__card">
      <h1 ref={heading} tabIndex={-1} className="phone__title">
        {title}
      </h1>
      <p role="status" data-testid="status" data-why={why}>
        {t(END_BODY[why])}
      </p>
      {view.forget === 'failed' ? (
        <p role="alert" className="phone__error" data-testid="tvs-note" data-note="failed">
          {t('helper.tvs.failed')}
        </p>
      ) : null}
      {next}
      <button type="button" className="phone__act phone__act--cancel" onClick={acts.list} data-testid="tv-back">
        {t('helper.tvs.back')}
      </button>
    </section>
  );
}
