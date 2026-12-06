import type { ComponentChildren } from 'preact';
import type { Viewer } from '@lablo/data';
// (startup.js's own copy: the build's `LAZY_COPIES`.)
import { MAIN_VIEWER, MAX_VIEWERS, VIEWER_COLOURS, VIEWER_NAME_MAX } from '@lablo/data/viewers';
import type { Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { Button, Dialog, Spinner, TextField, VirtualList, useZone } from '@lablo/ui';
import type { AppI18n } from '../i18n';
import type { ViewerAction, ViewersPage, ViewersStatus } from './viewers-page';
import { VIEWER_CANCEL, VIEWER_COLOUR, VIEWER_MENU, VIEWER_NAME, VIEWER_NAME_FIELD, VIEWER_OK, VIEWER_REMOVE } from './viewers-page';
import { viewerMark } from './WhoApp';
import './who.css';

/**
 * Settings › "Viewers" (RELAY step 81d1), in startup.js: a header, a line under it, then a row per
 * viewer drawn as Settings' rows are (settings.css's `groups__*`), with the picker's circle in
 * the viewer's colour before its name (who.css), and "Add a viewer". A viewer's name is data
 * (`dir=auto`, `translate=false`: the user typed it). The menu, the name form, the colours and the
 * removal are dialogs over the page.
 */

/** The row and dialog geometry: as Settings' rows (settings/groups-state.ts' `GROUPS`, which settings.js holds). */
export const VIEWER_ROW = { height: 88, gap: 8 } as const;

function rowClass(base: string, item: ItemBinding): string {
  return item.state === 'focused' ? `${base} is-focused` : item.state === 'memory' ? `${base} is-memory` : base;
}

/** A viewer's name as shown: its own, or "Viewer {n}" by its place. */
export function viewerName(i18n: AppI18n, viewer: Viewer, index: number): string {
  return viewer.name === null ? i18n.t('viewers.defaultName', { n: index + 1 }) : viewer.name;
}

/** The line under a viewer's name: the main viewer, kids or adult, then "Watching now" for the one watching. */
export function viewerLine(i18n: AppI18n, viewer: Viewer, watching: boolean): string {
  const { t } = i18n;
  const kind = viewer.id === MAIN_VIEWER ? t('viewers.main') : viewer.kind === 'kids' ? t('viewers.kids') : t('viewers.adult');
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
        {viewerMark(viewer.name, i18n.number(index + 1))}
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

export function AddRow({ i18n, index, item }: { i18n: AppI18n; index: number; item: ItemBinding }) {
  return (
    <div class={rowClass('groups__row viewers__row', item)} role="option" aria-selected={item.state === 'focused' ? 'true' : 'false'} data-testid="viewers-add" data-index={index} data-state={item.state} onMouseMove={item.onHover} onClick={item.onPress}>
      <span class="who__circle viewers__dot viewers__dot--add" aria-hidden="true">
        +
      </span>
      <div class="viewers__text">
        <span class="groups__name">{i18n.t('viewers.add')}</span>
      </div>
    </div>
  );
}

/** The menu as drawn: the viewer's name as the title, its actions in a column. */
export function ViewerMenuView({ i18n, viewer, index, actions, item }: { i18n: AppI18n; viewer: Viewer; index: number; actions: readonly ViewerAction[]; item: (index: number) => ItemBinding }) {
  const { t } = i18n;
  const labels: Record<ViewerAction, string> = { rename: t('viewers.rename'), colour: t('viewers.colour'), kids: t('viewers.makeKids'), adult: t('viewers.makeAdult'), remove: t('viewers.remove') };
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

/** The name form as drawn: a new viewer's or a rename, then "Save" and "Cancel". */
export function ViewerNameView({ i18n, page, place, field, action }: { i18n: AppI18n; page: ViewersPage; place: number; field: ItemBinding; action: (index: number) => ItemBinding }) {
  const { t } = i18n;
  return (
    <Dialog title={t(page.target.value === null ? 'viewers.add' : 'viewers.rename')} testId="viewer-name">
      <div class="guides__form">
        <TextField
          id={VIEWER_NAME_FIELD}
          label={t('field.name')}
          value={page.text.value}
          hint={t('viewers.nameHint', { name: t('viewers.defaultName', { n: place }) })}
          maxLength={VIEWER_NAME_MAX}
          onValue={(value) => page.setText(value)}
          edit={page.editor.field(VIEWER_NAME_FIELD)}
          {...field}
          testId="viewer-name-field"
        />
        <div class="guides__actions">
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

/** The line under the header: a change that didn't go through, a full TV, or what the page is for. */
export function viewersIntro(i18n: AppI18n, status: ViewersStatus, count: number, failed: boolean): string {
  const { t } = i18n;
  if (failed) return t('viewers.failed');
  return status === 'ready' && count >= MAX_VIEWERS ? t('viewers.full', { n: MAX_VIEWERS }) : t('viewers.intro');
}

/** The page as drawn: the line under the header; a spinner while reading, or the read's failure; the rows; a dialog. */
export function ViewersView({ i18n, status, count, failed, pending = 0, editing = '', list, dialog }: { i18n: AppI18n; status: ViewersStatus; count: number; failed: boolean; pending?: number; editing?: string; list: ComponentChildren; dialog: ComponentChildren }) {
  const { t } = i18n;
  return (
    <div class="settings__page" data-testid="viewers" data-status={status} data-count={count} data-failed={String(failed)} data-pending={pending} data-editing={editing}>
      <header class="settings__header">
        <h1 class="settings__title" data-testid="viewers-title">
          {t('settings.viewerList')}
        </h1>
      </header>
      <p class="guides__intro" role={failed ? 'alert' : undefined} data-testid="viewers-intro">
        {viewersIntro(i18n, status, count, failed)}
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

function NameDialog({ i18n, binding, page, place }: { i18n: AppI18n; binding: FocusBinding; page: ViewersPage; place: number }) {
  const screen = binding.nav.top;
  const field = useZone(binding, screen, 'field');
  const actions = useZone(binding, screen, 'actions');
  return <ViewerNameView i18n={i18n} page={page} place={place} field={field.item(0)} action={(i) => actions.item(i)} />;
}

function ColoursDialog({ i18n, binding, viewer }: { i18n: AppI18n; binding: FocusBinding; viewer: Viewer }) {
  const zone = useZone(binding, binding.nav.top, 'colours');
  return <ViewerColoursView i18n={i18n} viewer={viewer} item={zone.item} />;
}

function RemoveDialog({ i18n, binding, viewer, index }: { i18n: AppI18n; binding: FocusBinding; viewer: Viewer; index: number }) {
  const zone = useZone(binding, binding.nav.top, 'actions');
  return <ViewerRemoveView i18n={i18n} viewer={viewer} index={index} item={zone.item} />;
}

/** The dialog for the screen on top (`null`: none). */
function dialogOf(i18n: AppI18n, binding: FocusBinding, page: ViewersPage, focus: Focus): ComponentChildren {
  const viewers = page.viewers.value;
  const target = page.target.value;
  if (focus.screen === VIEWER_NAME) return <NameDialog i18n={i18n} binding={binding} page={page} place={(target === null ? viewers.length : viewers.indexOf(target)) + 1} />;
  if (target === null) return null;
  const index = viewers.indexOf(target);
  if (focus.screen === VIEWER_MENU) return <MenuDialog i18n={i18n} binding={binding} page={page} index={index} />;
  if (focus.screen === VIEWER_COLOUR) return <ColoursDialog i18n={i18n} binding={binding} viewer={target} />;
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
  const status = page.status.value;
  const viewers = page.viewers.value;
  const watching = page.watching.value;
  const count = status === 'ready' ? viewers.length : 0;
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
      <ViewersView
        i18n={i18n}
        status={status}
        count={count}
        failed={page.failed.value}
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
                return viewer === undefined ? <AddRow i18n={i18n} index={i} item={item} /> : <ViewerRow i18n={i18n} viewer={viewer} index={i} watching={viewer.id === watching} item={item} />;
              }}
            />
          )
        }
        dialog={dialogOf(i18n, binding, page, focus)}
      />
    </main>
  );
}
