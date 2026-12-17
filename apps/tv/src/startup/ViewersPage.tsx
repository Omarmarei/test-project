import type { ComponentChildren } from 'preact';
import type { Viewer } from '@lablo/data';
// (startup.js's own copy: the build's `LAZY_COPIES`.)
import { MAIN_VIEWER, MAX_VIEWERS, VIEWER_AVATARS, VIEWER_COLOURS, VIEWER_NAME_MAX } from '@lablo/data/viewers';
import type { Focus, FocusBinding, ItemBinding, Screen } from '@lablo/ui';
import { Button, Dialog, Spinner, TextField, VirtualList, useZone } from '@lablo/ui';
import type { AppI18n } from '../i18n';
import { avatarIcon, viewerFace } from './avatars';
import type { NameForm } from './name-form';
import { VIEWER_CANCEL, VIEWER_NAME, VIEWER_NAME_FIELD, VIEWER_OK } from './name-form';
import type { AllowRow, ViewerAction, ViewersPage, ViewersStatus } from './viewers-page';
import { VIEWER_ALLOW, VIEWER_AVATAR, VIEWER_COLOUR, VIEWER_MENU, VIEWER_REMOVE, isAllowed } from './viewers-page';
import './who.css';

/**
 * Settings › "Viewers" (RELAY step 81d1), in startup.js: a header, a line under it, then a row per
 * viewer drawn as Settings' rows are (settings.css's `groups__*`), with the picker's circle in
 * the viewer's colour before its name (who.css), "Add a viewer" and "Add a kids viewer" (step 96v). A viewer's name is data
 * (`dir=auto`, `translate=false`: the user typed it). The menu, the name form, the colours,
 * the pictures (step 96w) and the removal are dialogs over the page. A kids viewer's allow-list (step 81d2b) is drawn instead of
 * the page, its rows as parental's "Locked groups" (a list or group's name, "Allowed" or "Not
 * allowed" beside it).
 */

/** The row and dialog geometry: as Settings' rows (settings/groups-state.ts' `GROUPS`, which settings.js holds). */
export const VIEWER_ROW = { height: 88, gap: 8 } as const;

function rowClass(base: string, item: ItemBinding): string {
  return item.state === 'focused' ? `${base} is-focused` : item.state === 'memory' ? `${base} is-memory` : base;
}

/** What a viewer with no name is called: "Me" for the main one, the first (step 96w), or "Viewer {n}" by its place. */
export function unnamed(i18n: AppI18n, place: number): string {
  return place === 1 ? i18n.t('viewers.me') : i18n.t('viewers.defaultName', { n: place });
}

/** A viewer's name as shown: its own, or `unnamed`. */
export function viewerName(i18n: AppI18n, viewer: Viewer, index: number): string {
  return viewer.name === null ? unnamed(i18n, index + 1) : viewer.name;
}

/** A kids viewer's line (step 96v): how many lists and groups it may open, or that nothing is allowed yet. */
function kidsLine({ t }: AppI18n, viewer: Viewer): string {
  const n = viewer.kids === undefined ? 0 : viewer.kids.lists.length + viewer.kids.groups.length;
  return n === 0 ? t('viewers.kidsNone') : t('viewers.kidsAllowed', { n });
}

/** The line under a viewer's name: the main viewer, kids (with what is allowed) or adult, then "Watching now" for the one watching. */
export function viewerLine(i18n: AppI18n, viewer: Viewer, watching: boolean): string {
  const { t } = i18n;
  const kind = viewer.id === MAIN_VIEWER ? t('viewers.main') : viewer.kind === 'kids' ? kidsLine(i18n, viewer) : t('viewers.adult');
  return watching ? `${kind} · ${t('viewers.watching')}` : kind;
}

export function ViewerRow({ i18n, viewer, index, watching, item }: { i18n: AppI18n; viewer: Viewer; index: number; watching: boolean; item: ItemBinding }) {
  return (
    <div
      class={rowClass(`groups__row viewers__row who__tile--c${viewer.colour}`, item)}
      role="option"
      aria-selected={item.state === 'focused' ? 'true' : 'false'}
      data-testid={`viewers-row-${index}`}
      data-viewer={viewer.id}
      data-colour={viewer.colour}
      data-kind={viewer.kind}
      data-state={item.state}
      onMouseMove={item.onHover}
      onClick={item.onPress}
    >
      <span class="who__circle viewers__dot" aria-hidden="true">
        {viewerFace(viewer, i18n.number(index + 1))}
      </span>
      <div class="viewers__text">
        <div class="groups__top">
          <span class="groups__name" dir={viewer.name === null ? undefined : 'auto'} translate={viewer.name === null} data-testid={`viewers-row-${index}-name`}>
            {viewerName(i18n, viewer, index)}
          </span>
        </div>
        <span class="groups__line" data-testid={`viewers-row-${index}-line`}>
          {viewerLine(i18n, viewer, watching)}
        </span>
      </div>
    </div>
  );
}

/** "Add a viewer", or "Add a kids viewer" (`kids`, step 96v). */
export function AddRow({ i18n, index, kids = false, item }: { i18n: AppI18n; index: number; kids?: boolean; item: ItemBinding }) {
  return (
    <div class={rowClass('groups__row viewers__row', item)} role="option" aria-selected={item.state === 'focused' ? 'true' : 'false'} data-testid={kids ? 'viewers-add-kids' : 'viewers-add'} data-index={index} data-state={item.state} onMouseMove={item.onHover} onClick={item.onPress}>
      <span class="who__circle viewers__dot viewers__dot--add" aria-hidden="true">
        +
      </span>
      <div class="viewers__text">
        <span class="groups__name">{i18n.t(kids ? 'viewers.addKids' : 'viewers.add')}</span>
      </div>
    </div>
  );
}

/** The menu as drawn: the viewer's name as the title, its actions in a column. */
export function ViewerMenuView({ i18n, viewer, index, actions, item }: { i18n: AppI18n; viewer: Viewer; index: number; actions: readonly ViewerAction[]; item: (index: number) => ItemBinding }) {
  const { t } = i18n;
  const labels: Record<ViewerAction, string> = { rename: t('viewers.rename'), colour: t('viewers.colour'), avatar: t('viewers.avatar'), kids: t('viewers.makeKids'), adult: t('viewers.makeAdult'), allowed: t('viewers.allowList'), remove: t('viewers.remove') };
  return (
    <Dialog title={viewerName(i18n, viewer, index)} data={viewer.name !== null} testId="viewer-menu">
      <div class="guides__menu">
        {actions.map((action, i) => (
          <Button key={action} label={labels[action]} variant={action === 'remove' ? 'danger' : 'secondary'} {...item(i)} testId={`viewer-menu-${action}`} />
        ))}
      </div>
    </Dialog>
  );
}

/** The name form as drawn (name-form.ts): a new viewer's or a rename, as `title` says, then "Save" and "Cancel". The picker's too (step 96v), so its classes are who.css's own. */
export function ViewerNameView({ i18n, title, form, place, field, action }: { i18n: AppI18n; title: string; form: Pick<NameForm, 'text' | 'editor' | 'setText'>; place: number; field: ItemBinding; action: (index: number) => ItemBinding }) {
  const { t } = i18n;
  return (
    <Dialog title={title} testId="viewer-name">
      <div class="viewers__form">
        <TextField
          id={VIEWER_NAME_FIELD}
          label={t('viewers.name')}
          value={form.text.value}
          hint={t('viewers.nameHint', { name: unnamed(i18n, place) })}
          maxLength={VIEWER_NAME_MAX}
          onValue={(value) => form.setText(value)}
          edit={form.editor.field(VIEWER_NAME_FIELD)}
          {...field}
          testId="viewer-name-field"
        />
        <div class="viewers__actions">
          <Button label={t('sources.save')} variant="primary" {...action(VIEWER_OK)} testId="viewer-name-save" />
          <Button label={t('action.cancel')} {...action(VIEWER_CANCEL)} testId="viewer-name-cancel" />
        </div>
      </div>
    </Dialog>
  );
}

/** The colours as drawn: a circle each in a row, the viewer's own marked. */
export function ViewerColoursView({ i18n, viewer, item }: { i18n: AppI18n; viewer: Viewer; item: (index: number) => ItemBinding }) {
  const swatches: ComponentChildren[] = [];
  for (let c = 0; c < VIEWER_COLOURS; c += 1) {
    const at = item(c);
    swatches.push(
      <div
        key={c}
        class={rowClass(`viewers__swatch who__tile--c${c}`, at)}
        role="radio"
        aria-checked={c === viewer.colour ? 'true' : 'false'}
        aria-label={i18n.t('viewers.colourN', { n: c + 1 })}
        data-testid={`viewer-colour-${c}`}
        data-state={at.state}
        onMouseMove={at.onHover}
        onClick={at.onPress}
      >
        <span class="who__circle viewers__dot" />
      </div>,
    );
  }
  return (
    <Dialog title={i18n.t('viewers.colourTitle')} testId="viewer-colour">
      <div class="viewers__colours">{swatches}</div>
    </Dialog>
  );
}

/** The pictures as drawn (step 96w): in rows, each in the viewer's colour, its letter first (no picture), its own marked. */
export function ViewerAvatarsView({ i18n, viewer, index, item }: { i18n: AppI18n; viewer: Viewer; index: number; item: (index: number) => ItemBinding }) {
  const { t } = i18n;
  const swatches: ComponentChildren[] = [];
  for (let a = 0; a <= VIEWER_AVATARS; a += 1) {
    const at = item(a);
    swatches.push(
      <div
        key={a}
        class={rowClass(`viewers__swatch who__tile--c${viewer.colour}`, at)}
        role="radio"
        aria-checked={a === (viewer.avatar === undefined ? 0 : viewer.avatar + 1) ? 'true' : 'false'}
        aria-label={a === 0 ? t('viewers.avatarNone') : t('viewers.avatarN', { n: a })}
        data-testid={`viewer-avatar-${a}`}
        data-state={at.state}
        onMouseMove={at.onHover}
        onClick={at.onPress}
      >
        <span class="who__circle viewers__dot viewers__dot--avatar">{a === 0 ? viewerFace({ name: viewer.name }, i18n.number(index + 1)) : avatarIcon(a - 1)}</span>
      </div>,
    );
  }
  return (
    <Dialog title={t('viewers.avatarTitle')} wide testId="viewer-avatar">
      <div class="viewers__avatars">{swatches}</div>
    </Dialog>
  );
}

/** The removal as drawn: "Remove ‹name›?", "Remove" then "Cancel". */
export function ViewerRemoveView({ i18n, viewer, index, item }: { i18n: AppI18n; viewer: Viewer; index: number; item: (index: number) => ItemBinding }) {
  const { t } = i18n;
  return (
    <Dialog title={t('viewers.removeTitle', { name: viewerName(i18n, viewer, index) })} message={t('viewers.removeBody')} testId="viewer-remove">
      <div class="guides__actions">
        <Button label={t('viewers.remove')} variant="danger" {...item(VIEWER_OK)} testId="viewer-remove-remove" />
        <Button label={t('action.cancel')} {...item(VIEWER_CANCEL)} testId="viewer-remove-cancel" />
      </div>
    </Dialog>
  );
}

/** The line under a row of the allow-list: "Their list", or a group's kind and, with two sources or more, its source. */
export function allowLine(i18n: AppI18n, row: AllowRow): string {
  const { t } = i18n;
  if (row.type === 'list') return t('viewers.ownList');
  const kind = t(row.group.kind === 'live' ? 'live.title' : row.group.kind === 'movie' ? 'movies.title' : 'series.title');
  return row.source === '' ? kind : `${kind} · ${t('guides.from', { name: row.source })}`;
}

/** A row of the allow-list: its name (a list's or a group's, as the user or the provider wrote it), "Allowed" or "Not allowed" beside it, the line under it. */
export function AllowItem({ i18n, row, index, allowed, item }: { i18n: AppI18n; row: AllowRow; index: number; allowed: boolean; item: ItemBinding }) {
  const { t } = i18n;
  const named = row.type === 'list' ? row.name : row.group.name === '' ? null : row.group.name;
  const fallback = row.type === 'list' ? t('category.favourites') : t('live.noGroup');
  return (
    <div
      class={rowClass('groups__row', item)}
      role="option"
      aria-selected={item.state === 'focused' ? 'true' : 'false'}
      data-testid={`allow-${index}`}
      data-type={row.type}
      data-name={row.type === 'list' ? row.id : row.group.name}
      data-allowed={String(allowed)}
      data-state={item.state}
      onMouseMove={item.onHover}
      onClick={item.onPress}
    >
      <div class="groups__top">
        <span class="groups__name" dir={named === null ? undefined : 'auto'} translate={named === null ? undefined : false} data-testid={`allow-${index}-name`}>
          {named === null ? fallback : named}
        </span>
        <span class="settings__value" data-testid={`allow-${index}-value`}>
          {t(allowed ? 'viewers.allowed' : 'viewers.notAllowed')}
        </span>
      </div>
      <span class="groups__line" data-testid={`allow-${index}-line`}>
        {allowLine(i18n, row)}
      </span>
    </div>
  );
}

/** The allow-list as drawn (step 81d2b): the title with the viewer's name, the line under it (or a change that didn't go through; `first`: what to do while nothing is allowed, step 96v), why there are no rows, the rows. */
export function AllowView({ i18n, title, first = null, status, count, failed, pending = 0, list }: { i18n: AppI18n; title: string; first?: string | null; status: ViewersStatus; count: number; failed: boolean; pending?: number; list: ComponentChildren }) {
  const { t } = i18n;
  return (
    <div class="settings__page" data-testid="viewer-allow" data-status={status} data-count={count} data-failed={String(failed)} data-pending={pending}>
      <header class="settings__header">
        <h1 class="settings__title" data-testid="viewer-allow-title">
          {title}
        </h1>
      </header>
      <p class="guides__intro" role={failed ? 'alert' : undefined} data-testid="viewer-allow-intro">
        {failed ? t('viewers.failed') : first ?? t('viewers.allowIntro')}
      </p>
      {count === 0 && (
        <div class="settings__message" data-testid={`viewer-allow-${status}`}>
          {status === 'loading' ? <Spinner size="l" /> : <p class="settings__text">{t(status === 'failed' ? 'viewers.allowReadFailed' : 'parental.noGroups')}</p>}
        </div>
      )}
      {list}
    </div>
  );
}

/**
 * The line under the header: a change that didn't go through, a full TV, that adults' starts ask
 * the PIN (`asks`, step 96u2) and where that turns off, or what the page is for.
 */
export function viewersIntro(i18n: AppI18n, status: ViewersStatus, count: number, failed: boolean, asks: boolean): string {
  const { t } = i18n;
  if (failed) return t('viewers.failed');
  if (status === 'ready' && count >= MAX_VIEWERS) return t('viewers.full', { n: MAX_VIEWERS });
  return asks ? t('viewers.introPin', { parental: t('settings.parental') }) : t('viewers.intro');
}

/** The page as drawn: the line under the header; a spinner while reading, or the read's failure; the rows; a dialog. */
export function ViewersView({ i18n, status, count, failed, asks = false, pending = 0, editing = '', list, dialog }: { i18n: AppI18n; status: ViewersStatus; count: number; failed: boolean; asks?: boolean; pending?: number; editing?: string; list: ComponentChildren; dialog: ComponentChildren }) {
  const { t } = i18n;
  return (
    <div class="settings__page" data-testid="viewers" data-status={status} data-count={count} data-failed={String(failed)} data-pending={pending} data-editing={editing}>
      <header class="settings__header">
        <h1 class="settings__title" data-testid="viewers-title">
          {t('settings.viewerList')}
        </h1>
      </header>
      <p class="guides__intro" role={failed ? 'alert' : undefined} data-testid="viewers-intro">
        {viewersIntro(i18n, status, count, failed, asks)}
      </p>
      {status !== 'ready' && (
        <div class="settings__message" data-testid={`viewers-${status}`}>
          {status === 'loading' ? <Spinner size="l" /> : <p class="settings__text">{t('viewers.readFailed')}</p>}
        </div>
      )}
      {list}
      {dialog}
    </div>
  );
}

function MenuDialog({ i18n, binding, page, index }: { i18n: AppI18n; binding: FocusBinding; page: ViewersPage; index: number }) {
  const zone = useZone(binding, binding.nav.top, 'actions');
  return <ViewerMenuView i18n={i18n} viewer={page.target.value!} index={index} actions={page.actions.value} item={zone.item} />;
}

/** The name form on top of `binding`'s navigator: this page's, and the picker's (step 96v). */
export function NameDialog({ i18n, binding, title, form, place }: { i18n: AppI18n; binding: FocusBinding; title: string; form: Pick<NameForm, 'text' | 'editor' | 'setText'>; place: number }) {
  const screen = binding.nav.top;
  const field = useZone(binding, screen, 'field');
  const actions = useZone(binding, screen, 'actions');
  return <ViewerNameView i18n={i18n} title={title} form={form} place={place} field={field.item(0)} action={(i) => actions.item(i)} />;
}

function ColoursDialog({ i18n, binding, viewer }: { i18n: AppI18n; binding: FocusBinding; viewer: Viewer }) {
  const zone = useZone(binding, binding.nav.top, 'colours');
  return <ViewerColoursView i18n={i18n} viewer={viewer} item={zone.item} />;
}

function AvatarsDialog({ i18n, binding, viewer, index }: { i18n: AppI18n; binding: FocusBinding; viewer: Viewer; index: number }) {
  const zone = useZone(binding, binding.nav.top, 'avatars');
  return <ViewerAvatarsView i18n={i18n} viewer={viewer} index={index} item={zone.item} />;
}

function RemoveDialog({ i18n, binding, viewer, index }: { i18n: AppI18n; binding: FocusBinding; viewer: Viewer; index: number }) {
  const zone = useZone(binding, binding.nav.top, 'actions');
  return <ViewerRemoveView i18n={i18n} viewer={viewer} index={index} item={zone.item} />;
}

/** The dialog for the screen on top (`null`: none). */
function dialogOf(i18n: AppI18n, binding: FocusBinding, page: ViewersPage, focus: Focus): ComponentChildren {
  const viewers = page.viewers.value;
  const target = page.target.value;
  if (focus.screen === VIEWER_NAME) {
    const title = i18n.t(target !== null ? 'viewers.rename' : page.adding.value === 'kids' ? 'viewers.addKids' : 'viewers.add');
    return <NameDialog i18n={i18n} binding={binding} title={title} form={page} place={(target === null ? viewers.length : viewers.indexOf(target)) + 1} />;
  }
  if (target === null) return null;
  const index = viewers.indexOf(target);
  if (focus.screen === VIEWER_MENU) return <MenuDialog i18n={i18n} binding={binding} page={page} index={index} />;
  if (focus.screen === VIEWER_COLOUR) return <ColoursDialog i18n={i18n} binding={binding} viewer={target} />;
  if (focus.screen === VIEWER_AVATAR) return <AvatarsDialog i18n={i18n} binding={binding} viewer={target} index={index} />;
  if (focus.screen === VIEWER_REMOVE) return <RemoveDialog i18n={i18n} binding={binding} viewer={target} index={index} />;
  return null;
}

/**
 * The screen on the live navigator: Settings' frame (`settings`: 1920x1080 inside the title-safe
 * margins) carrying the focus, as SettingsScreen's root does, since LiveApp paints this page
 * instead of Settings (the e2e's driver reads the drawn focus from `#app > [data-screen]`).
 */
export function ViewersPageScreen({ page, i18n, binding, focus }: { page: ViewersPage; i18n: AppI18n; binding: FocusBinding; focus: Focus }) {
  const screen = page.screen.value;
  if (screen === null) return null;
  return (
    <main
      class="settings"
      data-testid="viewers-screen"
      data-ready="true"
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-pointer={String(focus.pointer)}
      data-dir={focus.dir}
    >
      {focus.screen === VIEWER_ALLOW ? <AllowPage i18n={i18n} binding={binding} page={page} /> : <ViewersBody i18n={i18n} binding={binding} page={page} focus={focus} screen={screen} />}
    </main>
  );
}

/** The allow-list on the screen: its rows once the groups are read. */
function AllowPage({ i18n, binding, page }: { i18n: AppI18n; binding: FocusBinding; page: ViewersPage }) {
  const screen = page.allowScreen.value;
  const viewer = page.target.value;
  if (screen === null || viewer === null) return null;
  const status = page.allowStatus.value;
  const rows = page.allowRows.value;
  const count = rows.length;
  const kids = viewer.kids!;
  const name = viewerName(i18n, viewer, page.viewers.value.indexOf(viewer));
  return (
    <AllowView
      i18n={i18n}
      title={i18n.t('viewers.allowTitle', { name })}
      first={kids.lists.length + kids.groups.length === 0 ? i18n.t('viewers.allowFirst', { name }) : null}
      status={status}
      count={count}
      failed={page.failed.value}
      pending={page.pending.value}
      list={
        count === 0 ? null : (
          <VirtualList
            binding={binding}
            screen={screen}
            zone="rows"
            itemSize={VIEWER_ROW.height}
            gap={VIEWER_ROW.gap}
            class="groups__list"
            testId="viewer-allow-list"
            renderItem={(i, item) => {
              const row = rows[i];
              return row === undefined ? null : <AllowItem i18n={i18n} row={row} index={i} allowed={isAllowed(kids, row)} item={item} />;
            }}
          />
        )
      }
    />
  );
}

/** The viewers and a dialog over them. */
function ViewersBody({ i18n, binding, page, focus, screen }: { i18n: AppI18n; binding: FocusBinding; page: ViewersPage; focus: Focus; screen: Screen }) {
  const status = page.status.value;
  const viewers = page.viewers.value;
  const watching = page.watching.value;
  const count = status === 'ready' ? viewers.length : 0;
  return (
    <ViewersView
      i18n={i18n}
      status={status}
      count={count}
      failed={page.failed.value}
      asks={page.asks.value}
      pending={page.pending.value}
      editing={page.editor.editing.value ?? ''}
      list={
        count === 0 ? null : (
          <VirtualList
            binding={binding}
            screen={screen}
            zone="rows"
            itemSize={VIEWER_ROW.height}
            gap={VIEWER_ROW.gap}
            class="groups__list"
            testId="viewers-list"
            renderItem={(i, item) => {
              const viewer = viewers[i];
              return viewer === undefined ? <AddRow i18n={i18n} index={i} kids={i > viewers.length} item={item} /> : <ViewerRow i18n={i18n} viewer={viewer} index={i} watching={viewer.id === watching} item={item} />;
            }}
          />
        )
      }
      dialog={dialogOf(i18n, binding, page, focus)}
    />
  );
}
