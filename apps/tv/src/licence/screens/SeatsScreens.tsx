import type { ComponentChildren } from 'preact';
import { BACKUP_CODE_LENGTH } from '@lablo/crypto/backup-code';
import type { LicenceSeat } from '@lablo/data/client';
import type { EditorBinding, FieldEditing, Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { Badge, Button, Dialog, ListRow, Spinner, TextField, useZone } from '@lablo/ui';
import type { AppI18n, MessageKey } from '../../i18n';
import type { CodeProblem } from '../../onboarding/code-text';
import { LICENCE_SEAT_LIMIT } from './licence-page';
import type { JoinAction, JoinNotice, JoinPhase, RemoveState, Seats, SyncLine, SyncRow, TvsAction, TvsState } from './seats';
import { JOIN_FIELD, LICENCE_REMOVE_SCREEN, joinActions, tvsActions } from './seats';
import './licence.css';

/**
 * The household's screens as drawn (RELAY step 73b1): "Type a Lablo code" and "Your TVs" with its
 * "Remove …?" dialog. Every word comes from the catalogs; the code is the user's own text, left to
 * right in both languages (the field's `dir="ltr"`); a TV's label is data (`dir="auto"`, never
 * translated).
 */

type Translate = AppI18n['t'];

/** What a field problem says. */
export function joinProblemText(t: Translate, problem: CodeProblem | null): string | null {
  if (problem === 'required') return t('licence.joinRequired');
  if (problem === 'length') return t('licence.joinLength', { n: BACKUP_CODE_LENGTH });
  if (problem === 'invalid') return t('licence.joinInvalid');
  return null;
}

/** What a join's notice says (the link screen's too, step 73b2a). */
export const JOIN_NOTICES: Readonly<Record<JoinNotice, MessageKey>> = {
  unknown: 'licence.joinUnknown',
  replaced: 'licence.replaced',
  full: 'licence.joinFull',
  elsewhere: 'licence.joinElsewhere',
  failed: 'licence.addFailed',
};

const JOIN_BUTTONS: Readonly<Record<JoinAction, readonly [MessageKey, string, 'primary' | undefined]>> = {
  join: ['licence.add', 'licence-join-confirm', 'primary'],
  see: ['licence.seeTvs', 'licence-join-see', undefined],
  close: ['action.close', 'licence-join-close', undefined],
};

/** The join screen as drawn, hook-free. */
export function JoinScreenView({
  i18n,
  phase,
  text,
  problem,
  notice,
  field,
  button,
  edit,
  onValue,
}: {
  i18n: AppI18n;
  phase: JoinPhase;
  text: string;
  problem: CodeProblem | null;
  notice: JoinNotice | null;
  field: ItemBinding;
  button: (index: number) => ItemBinding;
  edit: FieldEditing;
  onValue: (value: string) => void;
}) {
  const { t } = i18n;
  const attrs = { class: 'licence__page', 'data-testid': 'licence-join', 'data-phase': phase, 'data-problem': problem ?? '', 'data-notice': notice ?? '' };
  if (phase === 'joining') {
    const title = t('licence.adding');
    return (
      <div {...attrs}>
        <header class="licence__header">
          <h1 class="licence__title" data-testid="licence-join-title">
            {title}
          </h1>
        </header>
        <div class="licence__body">
          <p class="licence__p">{t('licence.joiningBody')}</p>
          <div class="licence__spinner">
            <Spinner size="m" label={title} />
          </div>
        </div>
        <div class="licence__buttons">
          <Button label={t('action.close')} {...button(0)} testId="licence-join-close" />
        </div>
      </div>
    );
  }
  return (
    <div {...attrs}>
      <header class="licence__header">
        <h1 class="licence__title" data-testid="licence-join-title">
          {t('licence.join')}
        </h1>
      </header>
      <div class="licence__body">
        <p class="licence__p" data-testid="licence-join-body">
          {t('licence.joinBody', { n: BACKUP_CODE_LENGTH })}
        </p>
        <div class="licence__field">
          <TextField id={JOIN_FIELD} label={t('licence.joinField')} value={text} dir="ltr" hint={t('restore.fieldHint')} error={joinProblemText(t, problem)} onValue={onValue} edit={edit} {...field} testId="licence-join-field" />
        </div>
        {notice !== null && (
          <p class="licence__p licence__check licence__check--warn" role="alert" data-testid="licence-join-notice" data-notice={notice}>
            {t(JOIN_NOTICES[notice])}
          </p>
        )}
      </div>
      <div class="licence__buttons">
        {joinActions(notice).map((action, i) => {
          const [words, testId, variant] = JOIN_BUTTONS[action];
          return <Button key={action} label={t(words)} variant={variant} {...button(i)} testId={testId} />;
        })}
      </div>
    </div>
  );
}

/** A TV's label, or "A TV" when it doesn't open. */
export function seatName(t: Translate, seat: LicenceSeat): string {
  return seat.label === null ? t('licence.tvUnnamed') : seat.label;
}

/** A TV's badges: "This TV" (accent) for its own, "Covered" (neutral) where the code's licences cover it (step 96m2, T8). */
function seatBadges(t: Translate, seat: LicenceSeat): ComponentChildren {
  if (!seat.self && !seat.covered) return undefined;
  return (
    <>
      {seat.self && <Badge label={t('licence.tvSelf')} tone="accent" testId="licence-tv-self" />}
      {seat.covered && <Badge label={t('licence.tvCovered')} testId="licence-tv-covered" />}
    </>
  );
}

const TVS_BUTTONS: Readonly<Record<TvsAction, readonly [MessageKey, string]>> = {
  retry: ['loading.retry', 'licence-tvs-retry'],
  add: ['licence.addTv', 'licence-tvs-add'],
  close: ['action.close', 'licence-tvs-close'],
};

const SYNC_WORDS: Readonly<Record<Exclude<SyncLine, 'synced'>, MessageKey>> = {
  off: 'licence.syncOff',
  'not-offered': 'licence.syncNotOffered',
  syncing: 'licence.syncing',
  waiting: 'licence.syncWaiting',
  gone: 'licence.syncGone',
  newer: 'licence.syncNewer',
  'too-large': 'licence.syncTooLarge',
  failed: 'licence.syncFailed',
};

/** The sync row's line (step 80f3). */
export function syncText(t: Translate, row: SyncRow): string {
  return row.line === 'synced' ? t('licence.synced', { n: row.minutes }) : t(SYNC_WORDS[row.line]);
}

/** The lines that say the TV isn't in step, in the warning's colour. */
export function syncWarns(line: SyncLine): boolean {
  return line === 'not-offered' || line === 'gone' || line === 'newer' || line === 'too-large' || line === 'failed';
}

/** The removal dialog's title: capped, when one more removal is allowed (step 96l3, T12), else the question. */
function removeTitle(i18n: AppI18n, removing: LicenceSeat, remove: RemoveState, until: number | null): string {
  const { t } = i18n;
  if (remove === 'capped' && until !== null) return t('licence.removeCappedTitle', { date: i18n.date(new Date(until), 'full') });
  return removing.self ? t('licence.removeSelf') : t('licence.removeTitle', { name: seatName(t, removing) });
}

/** The removal dialog's words for its state (`capped`, step 78x4: when one more is allowed). */
function removeMessage(i18n: AppI18n, removing: LicenceSeat, remove: RemoveState, until: number | null): string {
  const { t } = i18n;
  if (remove === 'removing') return t('licence.removing');
  if (remove === 'failed') return t('licence.removeFailed');
  if (remove === 'capped' && until !== null) return t('licence.removeCapped', { date: i18n.date(new Date(until), 'full') });
  return t(removing.self ? 'licence.removeSelfBody' : 'licence.removeBody');
}

/**
 * Your TVs as drawn, hook-free, with the removal's dialog when `removing` is set; `adds`: "Add a
 * TV" (step 73b2b2); `sync`: "Keep this TV in sync" under the TVs (step 80f3), a switch row as
 * the TVs' rows (its line wraps).
 */
export function TvsScreenView({
  i18n,
  state,
  seats,
  removing,
  remove,
  until = null,
  row,
  button,
  dialogButton,
  adds = false,
  sync = null,
  syncItem,
}: {
  i18n: AppI18n;
  state: TvsState;
  seats: readonly LicenceSeat[];
  removing: LicenceSeat | null;
  remove: RemoveState;
  /** While `capped` (step 78x4): when one more removal is allowed. */
  until?: number | null;
  row: (index: number) => ItemBinding;
  button: (index: number) => ItemBinding;
  dialogButton: (index: number) => ItemBinding;
  adds?: boolean;
  sync?: SyncRow | null;
  /** The sync row's binding (with `sync`). */
  syncItem?: ItemBinding;
}) {
  const { t } = i18n;
  const line = state === 'loading' ? t('licence.tvsLoading') : state === 'failed' ? t('licence.tvsFailed') : t('licence.seats', { n: seats.length, max: LICENCE_SEAT_LIMIT });
  return (
    <div class="licence__page" data-testid="licence-tvs" data-state={state} data-count={seats.length}>
      <header class="licence__header">
        <h1 class="licence__title" data-testid="licence-tvs-title">
          {t('licence.tvs')}
        </h1>
      </header>
      <div class="licence__body">
        <p class={state === 'failed' ? 'licence__p licence__check licence__check--warn' : 'licence__p'} role={state === 'ready' ? undefined : 'status'} data-testid="licence-tvs-line">
          {line}
        </p>
        {state === 'loading' && (
          <div class="licence__spinner">
            <Spinner size="m" label={line} />
          </div>
        )}
        {state === 'ready' && (
          <div class="licence__rows" role="listbox" aria-label={t('licence.tvs')}>
            {seats.map((seat, i) => (
              <ListRow
                key={seat.seat}
                name={seatName(t, seat)}
                badges={seatBadges(t, seat)}
                placeholder={t('licence.tvAdded', { date: i18n.date(new Date(seat.addedAt), 'full') })}
                {...row(i)}
                testId={'licence-tv-' + i}
              />
            ))}
          </div>
        )}
        {state === 'ready' && seats.length > 0 && (
          <p class="licence__p licence__tvs-hint" data-testid="licence-tvs-hint">
            {t('licence.tvsHint')}
          </p>
        )}
        {sync !== null && syncItem !== undefined && (
          <div class="licence__rows licence__sync">
            <div
              class={syncItem.state === 'focused' ? 'z-row is-focused' : syncItem.state === 'memory' ? 'z-row is-memory' : 'z-row'}
              role="switch"
              aria-checked={sync.line === 'off' ? 'false' : 'true'}
              data-testid="licence-sync"
              data-state={syncItem.state}
              data-line={sync.line}
              onMouseMove={syncItem.onHover}
              onClick={syncItem.onPress}
            >
              <div class="z-row__main">
                <div class="z-row__head">
                  <span class="z-row__name">{t('licence.sync')}</span>
                </div>
                <div class="z-row__now" data-testid="licence-sync-what">
                  {t(sync.line === 'off' ? 'licence.syncOff' : 'licence.syncWhat')}
                </div>
                {sync.line !== 'off' && (
                  <div class={syncWarns(sync.line) ? 'z-row__now licence__sync-warn' : 'z-row__now'} data-testid="licence-sync-line">
                    {syncText(t, sync)}
                  </div>
                )}
              </div>
              <span class="licence__sync-value" data-testid="licence-sync-value">
                {sync.line === 'off' ? t('backup.off') : t('backup.on')}
              </span>
            </div>
          </div>
        )}
      </div>
      <div class="licence__buttons">
        {tvsActions(state, adds).map((action, i) => {
          const [words, testId] = TVS_BUTTONS[action];
          return <Button key={action} label={t(words)} variant={action === 'retry' ? 'primary' : undefined} {...button(i)} testId={testId} />;
        })}
      </div>
      {removing !== null && (
        <Dialog title={removeTitle(i18n, removing, remove, until)} message={removeMessage(i18n, removing, remove, until)} testId="licence-remove">
          {remove === 'capped' ? (
            <Button label={t('action.close')} {...dialogButton(0)} testId="licence-remove-close" />
          ) : (
            <>
              <Button label={t('action.cancel')} {...dialogButton(0)} testId="licence-remove-cancel" />
              <Button label={t('licence.remove')} {...dialogButton(1)} testId="licence-remove-confirm" />
            </>
          )}
        </Dialog>
      )}
    </div>
  );
}

function shell(i18n: AppI18n, focus: Focus, testId: string, children: ComponentChildren, editing = '') {
  return (
    <main
      class="licence"
      data-testid={testId}
      data-editing={editing}
      data-ready="true"
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-pointer={String(focus.pointer)}
      data-dir={focus.dir}
    >
      {children}
    </main>
  );
}

/** "Type a Lablo code" on the live navigator. */
export function JoinScreen({ seats, editor, i18n, binding, focus }: { seats: Seats; editor: EditorBinding; i18n: AppI18n; binding: FocusBinding; focus: Focus }) {
  const join = seats.join;
  const field = useZone(binding, binding.nav.top, 'field');
  const buttons = useZone(binding, binding.nav.top, 'actions');
  return shell(
    i18n,
    focus,
    'licence-join-screen',
    <JoinScreenView
      i18n={i18n}
      phase={join.phase.value}
      text={join.text.value}
      problem={join.problem.value}
      notice={join.notice.value}
      field={field.item(0)}
      button={(i) => buttons.item(i)}
      edit={editor.field(JOIN_FIELD)}
      onValue={(value) => join.setText(value)}
    />,
    editor.editing.value ?? '',
  );
}

/** Your TVs (and its dialog) on the live navigator. */
export function TvsScreen({ seats, i18n, binding, focus }: { seats: Seats; i18n: AppI18n; binding: FocusBinding; focus: Focus }) {
  const tvs = seats.tvs;
  const asking = focus.screen === LICENCE_REMOVE_SCREEN;
  // The list's zones are its own screen's: under the dialog they draw as they were, unfocused.
  const list = tvs.screen ?? binding.nav.top;
  const rows = useZone(binding, list, 'rows');
  const syncZone = useZone(binding, list, 'sync');
  const buttons = useZone(binding, list, 'actions');
  const dialog = asking ? useZone(binding, binding.nav.top, 'buttons') : null;
  return shell(
    i18n,
    focus,
    'licence-tvs-screen',
    <TvsScreenView
      i18n={i18n}
      state={tvs.state.value}
      seats={tvs.seats.value}
      removing={asking ? tvs.removing.value : null}
      remove={tvs.remove.value}
      until={tvs.until.value}
      row={(i) => rows.item(i)}
      button={(i) => buttons.item(i)}
      dialogButton={(i) => dialog!.item(i)}
      adds={tvs.adds.value}
      sync={tvs.sync.value}
      syncItem={syncZone.item(0)}
    />,
  );
}
