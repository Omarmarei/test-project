import type { ComponentChildren } from 'preact';
import type { Platform } from '@lablo/platform-api';
import { MARK, MARK_NAME } from '@lablo/protocol/mark';
import type { FocusableProps, ItemBinding, Language, LocaleSettings } from '@lablo/ui';
import { Button, Dialog, KeyHint, ProgressBar, Spinner, TextField, connectRemote, focusClass, resolveLocale, useFocus, useZone } from '@lablo/ui';
import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { AppI18n } from '../i18n';
import { CHOOSE_LANGUAGE, LANGUAGE_NAMES, appI18n, loadLanguage, pickedLocale } from '../i18n';
import { PAIR_SCREEN } from '../pairing/pair-state';
import type { PairPage as PairPageView } from '../pairing/PairPage';
import { DOC_SCREEN } from '../legal/doc-page';
import { DocPage } from '../legal/DocPage';
import { PIN_SCREEN } from '../parental/parental';
import { PinPadScreen } from '../parental/PinPad';
import { ABROAD_NO_SCREEN, ABROAD_SCREEN, AGREE_SCREEN, POLICY_SCREEN } from './agree';
import { AbroadNoView, AbroadView, AgreeScreen, PolicyView } from './AgreePage';
import type { FieldId, FieldProblem } from './form';
import { FIRST_START_FIELDS, SERVER_EXAMPLE, isNamed } from './form';
import { errorText, failedLead, loadFraction, phaseText, refusalText, slowPhase, sourceText } from './load-text';
import type { LookBack, LookNotice } from './look-back';
import { LOOKING_SCREEN, USED_BEFORE, USED_NEW, USED_SCREEN } from './look-back';
import type { LoadState, Onboarding, SourceRow } from './onboarding-state';
import { CHOICES_SCREEN, CHOICE_BACKUP, CHOICE_REPORTS, CHOICE_ROWS, CLOSED_EXIT, CLOSED_LANGUAGE, CLOSED_SCREEN, DONE_SET_PIN, DONE_START, SETUP_STEPS, TRIAL_SCREEN, TRIAL_START, fieldDomId, setupStep, sourceRows, titleLanguages } from './onboarding-state';
import { RESTORE_CODE_SCREEN } from './restore-code';
import { RestoreCodePage, restoreNoticeText } from './RestoreCodePage';
import './onboarding.css';

/**
 * Onboarding's screens (RELAY step 13a). Every text comes from the catalogs. Brand and format
 * names, `http://` and the user's own text are arguments, so the runtime isolates them in Arabic.
 */

/** Technical names shown inside sentences: never translated (arguments, so they are isolated). */
const NAMES = { name: 'Xtream', format: 'M3U', http: 'http://', https: 'https://' } as const;

type Translate = AppI18n['t'];

function fieldLabel(t: Translate, id: FieldId): string {
  if (id === 'server') return t('field.server');
  if (id === 'username') return t('field.username');
  if (id === 'password') return t('field.password');
  if (id === 'playlist') return t('field.playlist');
  if (id === 'epg') return t('field.epg');
  return t('field.name');
}

function fieldHint(t: Translate, id: FieldId): string | undefined {
  if (id === 'server') return t('field.serverHint', { example: SERVER_EXAMPLE, scheme: NAMES.http });
  if (id === 'playlist') return t('field.linkHint', { http: NAMES.http, https: NAMES.https });
  if (id === 'epg') return t('field.epgHint');
  if (id === 'name') return t('field.nameHint');
  return undefined;
}

function problemText(t: Translate, problem: FieldProblem | undefined): string | null {
  if (problem === 'required') return t('field.required');
  if (problem === 'url') return t('field.url', { http: NAMES.http, https: NAMES.https });
  if (problem === 'spaces') return t('field.spaces');
  return null;
}

/** A failed load's message, or the config's refusal (step 30c2b). */
function failureText(i18n: AppI18n, state: Extract<LoadState, { status: 'failed' | 'refused' }>): string {
  return state.status === 'failed' ? errorText(i18n.t, state.code, state.httpStatus) : refusalText(i18n, state.refusal);
}

function Panel({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <div class="onboarding__panel">
      <h1 class="onboarding__title" data-testid="onboarding-title">
        {title}
      </h1>
      {children}
    </div>
  );
}

interface ScreenProps {
  readonly ob: Onboarding;
  readonly i18n: AppI18n;
}

/**
 * How far along setup is (step 96g4, S7): a dot a step, the current step's filled. Decoration only
 * (`aria-hidden`); the dots are in flow, so their order mirrors in Arabic (the first on the right).
 */
export function StepDots({ step }: { step: number }) {
  const dots = [];
  for (let n = 1; n <= SETUP_STEPS; n++) {
    dots.push(<span key={n} class={n === step ? 'onboarding__dot is-current' : n < step ? 'onboarding__dot is-done' : 'onboarding__dot'} />);
  }
  return (
    <div class="onboarding__steps" aria-hidden="true" data-testid="step-dots" data-step={step}>
      {dots}
    </div>
  );
}

/**
 * The provisional mark and the Latin "Lablo" (step 96g4, S7), drawn inline from protocol's shapes:
 * no file, no catalog. A lockup, so it reads left to right in every language.
 */
function BrandMark() {
  const { screen, dot } = MARK;
  return (
    <div class="onboarding__mark" dir="ltr" translate={false} data-testid="onboarding-mark">
      <svg class="onboarding__mark-art" viewBox={`0 0 ${MARK.size} ${MARK.size}`} fill="none" aria-hidden="true" focusable="false">
        <rect x={screen.x} y={screen.y} width={screen.width} height={screen.height} rx={screen.rx} stroke="currentColor" stroke-width={MARK.stroke} />
        <path d={MARK.stand} stroke="currentColor" stroke-width={MARK.stroke} stroke-linecap="round" />
        <circle class="onboarding__mark-dot" cx={dot.cx} cy={dot.cy} r={dot.r} />
      </svg>
      <span class="onboarding__mark-name">{MARK_NAME}</span>
    </div>
  );
}

/**
 * The language screen as drawn, hook-free: the mark and "Lablo" (step 96g4), each offered
 * language's own words, the TV's language first (nobody has picked one yet), then a button per
 * language under its own name. The words come from `CHOOSE_LANGUAGE`, not the catalogs (step
 * 84a2), so this screen loads no language's file: a pick loads its own.
 */
export function LanguageView({ offered, tv, item }: { offered: readonly Language[]; tv: Language; item: (index: number) => ItemBinding }) {
  return (
    <div class="onboarding__panel onboarding__panel--center">
      <BrandMark />
      {titleLanguages(tv, offered).map((language, i) => (
        // Each in its own language on purpose, as the buttons: never translated (en-XA included).
        <h1
          key={language}
          class={i === 0 ? 'onboarding__title' : 'onboarding__title onboarding__title--second'}
          lang={language}
          dir={language === 'ar' ? 'rtl' : 'ltr'}
          translate={false}
          data-testid={`choose-${language}`}
        >
          {CHOOSE_LANGUAGE[language]}
        </h1>
      ))}
      <div class="onboarding__actions">
        {offered.map((language, i) => (
          <Button key={language} label={LANGUAGE_NAMES[language]} lang={language} {...item(i)} testId={`language-${language}`} />
        ))}
      </div>
    </div>
  );
}

function LanguageScreen({ ob, tv }: { ob: Onboarding; tv: Language }) {
  const zone = useZone(ob.binding, ob.home, 'languages');
  return <LanguageView offered={ob.offered} tv={tv} item={(i) => zone.item(i)} />;
}

/** Why setup stops, as drawn, hook-free: Lablo isn't offered in this TV's country, the language's button and "Exit". */
export function ClosedView({ i18n, item }: { i18n: AppI18n; item: (index: number) => ItemBinding }) {
  const { t } = i18n;
  return (
    <Panel title={t('onboarding.closedTitle')}>
      <p class="onboarding__text" data-testid="closed-body">
        {t('onboarding.closedBody')}
      </p>
      <div class="onboarding__actions">
        <Button label={t('onboarding.closedLanguage')} {...item(CLOSED_LANGUAGE)} testId="action-0" />
        <Button label={t('exit.confirm')} {...item(CLOSED_EXIT)} testId="action-1" />
      </div>
    </Panel>
  );
}

function ClosedScreen({ ob, i18n }: ScreenProps) {
  const zone = useZone(ob.binding, ob.binding.nav.top, 'actions');
  return <ClosedView i18n={i18n} item={(i) => zone.item(i)} />;
}

/** A question with two buttons side by side, or the notice of a changed privacy policy. */
function AskedScreen({ ob, i18n, View }: ScreenProps & { View: typeof AbroadView }) {
  const zone = useZone(ob.binding, ob.binding.nav.top, 'actions');
  return <View i18n={i18n} item={(i) => zone.item(i)} />;
}

/** Why the look-up brought nothing back. */
export function lookNoticeText(t: Translate, notice: LookNotice): string {
  if (notice === 'none') return t('used.none', { new: t('used.new') });
  if (notice === 'no-id') return t('used.noId', { new: t('used.new') });
  return restoreNoticeText(t, notice);
}

/**
 * "Is Lablo new on this TV?" as drawn, hook-free: the two rows, each with what it does (the second
 * says what is made of the TV's ID, and that pressing it is for this look-up), and under them why a
 * look-up brought nothing back.
 */
export function UsedView({ i18n, notice, item }: { i18n: AppI18n; notice: LookNotice | null; item: (index: number) => ItemBinding }) {
  const { t } = i18n;
  return (
    <Panel title={t('used.title')}>
      <div class="onboarding__types">
        <TypeRow label={t('used.new')} hint={t('used.newHint')} badge={null} {...item(USED_NEW)} testId="used-new" />
        <TypeRow label={t('used.before')} hint={t('used.beforeHint')} badge={null} {...item(USED_BEFORE)} testId="used-before" />
      </div>
      {notice !== null && (
        <p class="onboarding__text" role="alert" data-testid="used-notice" data-notice={notice}>
          {lookNoticeText(t, notice)}
        </p>
      )}
    </Panel>
  );
}

function UsedScreen({ look, ob, i18n }: ScreenProps & { look: LookBack }) {
  const zone = useZone(ob.binding, ob.binding.nav.top, 'rows');
  return <UsedView i18n={i18n} notice={look.notice.value} item={(i) => zone.item(i)} />;
}

function LookingScreen({ look, ob, i18n }: ScreenProps & { look: LookBack }) {
  const { t } = i18n;
  const zone = useZone(ob.binding, ob.binding.nav.top, 'actions');
  const progress = look.progress.value;
  const title = t('backup.lookingTitle');
  return (
    <Panel title={title}>
      <p class="onboarding__text">{t('backup.lookingBody')}</p>
      <div class="onboarding__progress">
        <Spinner size="m" label={title} />
      </div>
      <ProgressBar value={progress ?? 0} label={title} class="onboarding__bar" testId="look-progress" />
      <div class="onboarding__actions">
        <Button label={t('backup.skip')} {...zone.item(0)} testId="action-0" />
      </div>
    </Panel>
  );
}

/**
 * The free trial's question as drawn, hook-free: about the trial alone, with why it needs the TV's
 * ID and what a "no" costs. `weeks`: the trial's (0: under one, so no number). `before`: this TV had
 * Lablo before (its profile came back), so it may have had its trial, or hold a licence, already.
 */
export function TrialView({ i18n, weeks, before, item }: { i18n: AppI18n; weeks: number; before: boolean; item: (index: number) => ItemBinding }) {
  const { t } = i18n;
  return (
    <Panel title={before ? t('trial.beforeTitle') : t('trial.title', { weeks })}>
      <p class="onboarding__text" data-testid="trial-why">
        {before ? t('trial.beforeWhy') : t('trial.why')}
      </p>
      <p class="onboarding__text" data-testid="trial-without">
        {before ? t('trial.beforeWithout') : t('trial.without', { licence: t('settings.licence'), settings: t('settings.title') })}
      </p>
      <div class="onboarding__actions">
        <Button label={before ? t('trial.beforeYes') : t('trial.yes')} variant="primary" {...item(TRIAL_START)} testId="action-0" />
        <Button label={t('trial.no')} {...item(1)} testId="action-1" />
      </div>
    </Panel>
  );
}

function TrialScreen({ ob, i18n }: ScreenProps) {
  const zone = useZone(ob.binding, ob.binding.nav.top, 'actions');
  return <TrialView i18n={i18n} weeks={ob.trialWeeks.value} before={ob.asking} item={(i) => zone.item(i)} />;
}

/** A choice: its name with "On" or "Off", and under it what it does. */
function ChoiceRow({ label, hint, on, state, i18n, onHover, onPress, testId }: FocusableProps & { label: string; hint: string; on: boolean; i18n: AppI18n; testId: string }) {
  const value = on ? i18n.t('choices.on') : i18n.t('choices.off');
  return (
    <div class={focusClass('onboarding__type', state)} role="switch" aria-checked={on} data-testid={testId} data-on={String(on)} data-state={state ?? 'idle'} onMouseMove={onHover} onClick={onPress}>
      <span class="onboarding__type-name">
        <span class="onboarding__type-label">{label}</span>
        <span class={on ? 'onboarding__choice is-on' : 'onboarding__choice'} data-testid={`${testId}-value`}>
          {value}
        </span>
      </span>
      <span class="onboarding__type-hint">{hint}</span>
    </div>
  );
}

/**
 * "Your choices" as drawn, hook-free: the backup and the usage reports, each a switch with what it
 * sends, then "Continue" and where the privacy policy is. `before`: this TV may have a backup
 * already, which leaving the switch off deletes, so the screen says so.
 */
export function ChoicesView({ i18n, backup, reports, before, row, action }: { i18n: AppI18n; backup: boolean; reports: boolean; before: boolean; row: (index: number) => ItemBinding; action: ItemBinding }) {
  const { t } = i18n;
  return (
    <Panel title={t('choices.title')}>
      <p class="onboarding__text">{t('choices.body', { settings: t('settings.title') })}</p>
      <div class="onboarding__types">
        <ChoiceRow i18n={i18n} label={t('choices.backup')} hint={before ? t('choices.backupBefore') : t('choices.backupHint')} on={backup} {...row(CHOICE_BACKUP)} testId="choice-backup" />
        <ChoiceRow i18n={i18n} label={t('choices.reports')} hint={t('choices.reportsHint')} on={reports} {...row(CHOICE_REPORTS)} testId="choice-reports" />
      </div>
      <div class="onboarding__actions">
        <Button label={t('backup.continue')} variant="primary" {...action} testId="action-0" />
      </div>
      {/* Where the privacy policy is (step 96y), under the button. */}
      <p class="onboarding__note onboarding__note--after" data-testid="choices-policy">
        {t('onboarding.policyNote')}
      </p>
    </Panel>
  );
}

function ChoicesScreen({ ob, i18n }: ScreenProps) {
  const screen = ob.binding.nav.top;
  const rows = useZone(ob.binding, screen, CHOICE_ROWS);
  const actions = useZone(ob.binding, screen, 'actions');
  return <ChoicesView i18n={i18n} backup={ob.choices.backup.value} reports={ob.choices.reports.value} before={ob.asking} row={(i) => rows.item(i)} action={actions.item(0)} />;
}

function rowLabel(t: Translate, row: SourceRow): string {
  if (row === 'xtream') return t('onboarding.xtream', { name: NAMES.name });
  if (row === 'm3u') return t('onboarding.m3u', { format: NAMES.format });
  // "A file on this phone" (step 103a2b): the system's file picker.
  if (row === 'file') return t('onboarding.file', { format: NAMES.format });
  // "Use your phone" (step 31c2a): the pairing screen. "Use a backup code" (step 32d3c): its restore.
  return row === 'phone' ? t('onboarding.phone') : t('onboarding.restore');
}

function rowHint(t: Translate, row: SourceRow): string {
  if (row === 'xtream') return t('onboarding.xtreamHint');
  if (row === 'm3u') return t('onboarding.m3uHint');
  if (row === 'file') return t('onboarding.fileHint');
  return row === 'phone' ? t('onboarding.phoneHint') : t('onboarding.restoreHint');
}

/**
 * A row of the source screen (step 96f1, S1): its name and, under it, what it needs, on every row
 * (no longer one hint for the focused row). The phone row carries "Easiest".
 */
function TypeRow({ label, hint, badge, state, onHover, onPress, testId }: FocusableProps & { label: string; hint: string; badge: string | null; testId: string }) {
  return (
    <div class={focusClass('onboarding__type', state)} role="button" data-testid={testId} data-state={state ?? 'idle'} onMouseMove={onHover} onClick={onPress}>
      <span class="onboarding__type-name">
        <span class="onboarding__type-label">{label}</span>
        {badge !== null && (
          <span class="onboarding__easiest" data-testid={`${testId}-easiest`}>
            {badge}
          </span>
        )}
      </span>
      <span class="onboarding__type-hint" data-testid={`${testId}-hint`}>
        {hint}
      </span>
    </div>
  );
}

function SourceScreen({ ob, i18n }: ScreenProps) {
  const zone = useZone(ob.binding, ob.binding.nav.top, 'types');
  return <SourceView i18n={i18n} rows={sourceRows(ob.pairing !== null, ob.restoreCode !== null, ob.pickFile)} item={zone.item} />;
}

/** The source screen as drawn (step 96f1): its rows in `rows`' order, each with its hint. */
export function SourceView({ i18n, rows, item }: { i18n: AppI18n; rows: readonly SourceRow[]; item: (index: number) => ItemBinding }) {
  const { t } = i18n;
  return (
    <Panel title={t('onboarding.sourceTitle')}>
      <p class="onboarding__text" data-testid="source-body">
        {t('onboarding.sourceBody')}
      </p>
      <div class="onboarding__types">
        {rows.map((row, i) => (
          <TypeRow
            key={row}
            label={rowLabel(t, row)}
            hint={rowHint(t, row)}
            badge={row === 'phone' ? t('onboarding.easiest') : null}
            {...item(i)}
            testId={`type-${row}`}
          />
        ))}
      </div>
    </Panel>
  );
}

function FormScreen({ ob, i18n }: ScreenProps) {
  const { t } = i18n;
  const screen = ob.binding.nav.top;
  const fields = useZone(ob.binding, screen, 'fields');
  const actions = useZone(ob.binding, screen, 'actions');
  const type = ob.type.value;
  const values = ob.values.value;
  const problems = ob.problems.value;
  const title = type === 'xtream' ? t('onboarding.xtream', { name: NAMES.name }) : t('onboarding.m3u', { format: NAMES.format });
  return (
    <Panel title={title}>
      <p class="onboarding__note onboarding__note--keys" data-testid="form-hint">
        {t('onboarding.typeHint')}
      </p>
      <div class="onboarding__fields">
        {FIRST_START_FIELDS[type].map((field, i) => (
          <TextField
            key={field.id}
            id={fieldDomId(field.id)}
            label={fieldLabel(t, field.id)}
            value={values[field.id] ?? ''}
            kind={field.kind}
            revealed={field.kind === 'password'}
            hint={fieldHint(t, field.id)}
            error={problemText(t, problems[field.id])}
            onValue={(value) => ob.setValue(field.id, value)}
            edit={ob.editor.field(fieldDomId(field.id))}
            {...fields.item(i)}
            testId={`field-${field.id}`}
          />
        ))}
      </div>
      <div class="onboarding__actions onboarding__actions--form">
        <Button label={t('onboarding.add')} variant="primary" {...actions.item(0)} testId="action-0" />
      </div>
    </Panel>
  );
}

/**
 * A failed or refused load as drawn, hook-free (S8, step 96g2): "Couldn't add" the source (or
 * "your source" when no name was typed), why, then "Edit details" and "Try again", the one a
 * second try needs primary (`failedLead`; the state focuses it).
 */
export function FailedView({ i18n, state, name, named, item }: { i18n: AppI18n; state: Extract<LoadState, { status: 'failed' | 'refused' }>; name: string; named: boolean; item: (index: number) => ItemBinding }) {
  const { t } = i18n;
  const refused = state.status === 'refused';
  const lead = failedLead(refused ? 'refused' : state.code);
  return (
    <Panel title={sourceText(t, 'failed', name, named)}>
      <p class="onboarding__text onboarding__error" role="alert" data-testid="load-error" data-code={refused ? 'refused' : state.code} data-rule={refused ? state.refusal.id : ''}>
        {failureText(i18n, state)}
      </p>
      <div class="onboarding__actions">
        <Button label={t('loading.edit')} variant={lead === 0 ? 'primary' : 'secondary'} {...item(0)} testId="action-0" />
        <Button label={t('loading.retry')} variant={lead === 1 ? 'primary' : 'secondary'} {...item(1)} testId="action-1" />
      </div>
    </Panel>
  );
}

function LoadingScreen({ ob, i18n }: ScreenProps) {
  const { t } = i18n;
  const zone = useZone(ob.binding, ob.binding.nav.top, 'actions');
  const state = ob.load.value;
  const draft = ob.draft.value;
  const name = draft?.name ?? '';
  // A name typed or not (S8, step 96g2): none, the titles say "your source".
  const named = draft === null || isNamed(draft);
  if (state.status === 'failed' || state.status === 'refused') return <FailedView i18n={i18n} state={state} name={name} named={named} item={zone.item} />;
  const progress = state.status === 'running' ? state.progress : null;
  const phase = progress?.phase ?? 'checking';
  const kept = progress?.kept ?? 0;
  const status = phaseText(t, phase, progress?.items ?? 0, kept);
  return (
    <Panel title={sourceText(t, 'loading', name, named)}>
      <div class="onboarding__progress">
        <Spinner size="m" label={status} />
        <p class="onboarding__status" data-testid="load-status" data-phase={phase} data-items={progress?.items ?? 0} data-kept={kept}>
          {status}
        </p>
      </div>
      {slowPhase(phase) && (
        <p class="onboarding__note" data-testid="load-slow">
          {t('loading.slow')}
        </p>
      )}
      <ProgressBar value={loadFraction(progress)} label={status} class="onboarding__bar" testId="load-progress" />
      <div class="onboarding__actions">
        <Button label={t('action.cancel')} {...zone.item(0)} testId="action-0" />
      </div>
    </Panel>
  );
}

/**
 * Setup's "Good to know" (RELAY step 96j1, ux-pass L1), under the counts: the three keys that matter on day one, OK
 * on the list, Green for the guide and Blue for search (the live screen's keys, `live/live-state.ts`).
 */
export function DoneTips({ i18n }: { i18n: AppI18n }) {
  const { t } = i18n;
  return (
    <div class="onboarding__tips" data-testid="done-tips">
      <p class="onboarding__tips-title">{t('done.tipsTitle')}</p>
      <ul class="onboarding__tips-list">
        <KeyHint remoteKey="ok" cap={t('done.keyOk')} label={t('done.tipOk')} />
        <KeyHint remoteKey="green" label={t('done.tipGuide')} />
        <KeyHint remoteKey="blue" label={t('done.tipSearch')} />
      </ul>
    </div>
  );
}

function DoneScreen({ ob, i18n }: ScreenProps) {
  const { t } = i18n;
  // Under the exit dialog too: the done screen is the root then.
  const zone = useZone(ob.binding, ob.root.value, 'actions');
  const state = ob.load.value;
  const result = state.status === 'done' ? state.result : { live: 0, movies: 0, series: 0 };
  const draft = ob.draft.value;
  // Locked groups and no PIN (step 38c3): a note on where a PIN is set, and "Set a PIN now"
  // after "Start watching" (step 96g1, U2).
  const prompt = ob.asksPin.value;
  return (
    <Panel title={t('done.title')}>
      <p class="onboarding__text" data-testid="done-body">
        {sourceText(t, 'done', draft?.name ?? '', draft === null || isNamed(draft))}
      </p>
      <ul class="onboarding__counts">
        <li data-testid="done-live" data-n={result.live}>
          {t('done.live', { n: result.live })}
        </li>
        <li data-testid="done-movies" data-n={result.movies}>
          {t('done.movies', { n: result.movies })}
        </li>
        <li data-testid="done-series" data-n={result.series}>
          {t('done.series', { n: result.series })}
        </li>
      </ul>
      <DoneTips i18n={i18n} />
      {prompt && (
        <p class="onboarding__text" data-testid="done-pin">
          {t('done.pinNote', { settings: t('settings.title'), parental: t('settings.parental') })}
        </p>
      )}
      <div class="onboarding__actions">
        <Button label={t('done.start')} variant="primary" {...zone.item(DONE_START)} testId="action-0" />
        {prompt && <Button label={t('done.setPin')} {...zone.item(DONE_SET_PIN)} testId="action-1" />}
      </div>
    </Panel>
  );
}

function ExitDialog({ ob, i18n }: ScreenProps) {
  const { t } = i18n;
  const zone = useZone(ob.binding, ob.binding.nav.top, 'actions');
  return (
    <Dialog title={t('exit.title')} message={t('exit.message')} testId="exit-dialog">
      <Button label={t('exit.stay')} {...zone.item(0)} testId="dialog-0" />
      <Button label={t('exit.confirm')} {...zone.item(1)} testId="dialog-1" />
    </Dialog>
  );
}

function OnboardingScreen({ ob, i18n, tv, PairPage, touch }: ScreenProps & { tv: Language; PairPage: PairView; touch: boolean }) {
  const focus = useFocus(ob.binding);
  const editing = ob.editor.editing.value;
  // The done screen's "Set a PIN" (step 38c3): the pad over everything, as on the live screen.
  if (focus.screen === PIN_SCREEN && ob.parental !== null) return <PinPadScreen parental={ob.parental} i18n={i18n} binding={ob.binding} focus={focus} />;
  // The exit dialog covers the root: the first screen, or the done screen once the source is in.
  const under = focus.screen === 'exit' ? ob.root.value.id : focus.screen;
  return (
    <main
      class={touch ? 'onboarding onboarding--touch' : 'onboarding'}
      data-testid="onboarding"
      data-ready="true"
      data-ui={touch ? 'touch' : 'tv'}
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-editing={editing ?? ''}
      data-pointer={String(focus.pointer)}
      data-dir={focus.dir}
    >
      {!ob.asking && <StepDots step={setupStep(under)} />}
      {under === 'language' && <LanguageScreen ob={ob} tv={tv} />}
      {under === CLOSED_SCREEN && <ClosedScreen ob={ob} i18n={i18n} />}
      {under === AGREE_SCREEN && <AgreeScreen i18n={i18n} binding={ob.binding} agreement={ob.agreement} />}
      {under === DOC_SCREEN && <DocPage i18n={i18n} binding={ob.binding} docs={ob.agreement.docs} />}
      {under === ABROAD_SCREEN && <AskedScreen ob={ob} i18n={i18n} View={AbroadView} />}
      {under === ABROAD_NO_SCREEN && <AskedScreen ob={ob} i18n={i18n} View={AbroadNoView} />}
      {under === POLICY_SCREEN && <AskedScreen ob={ob} i18n={i18n} View={PolicyView} />}
      {under === USED_SCREEN && ob.lookBack !== null && <UsedScreen look={ob.lookBack} ob={ob} i18n={i18n} />}
      {under === LOOKING_SCREEN && ob.lookBack !== null && <LookingScreen look={ob.lookBack} ob={ob} i18n={i18n} />}
      {under === TRIAL_SCREEN && <TrialScreen ob={ob} i18n={i18n} />}
      {under === CHOICES_SCREEN && <ChoicesScreen ob={ob} i18n={i18n} />}
      {under === 'source' && <SourceScreen ob={ob} i18n={i18n} />}
      {under === 'form' && <FormScreen ob={ob} i18n={i18n} />}
      {under === 'loading' && <LoadingScreen ob={ob} i18n={i18n} />}
      {under === PAIR_SCREEN && ob.pairing !== null && <PairPage pairing={ob.pairing} binding={ob.binding} i18n={i18n} />}
      {under === RESTORE_CODE_SCREEN && ob.restoreCode !== null && <RestoreCodePage restore={ob.restoreCode} binding={ob.binding} editor={ob.editor} i18n={i18n} />}
      {under === 'done' && <DoneScreen ob={ob} i18n={i18n} />}
      {focus.screen === 'exit' && <ExitDialog ob={ob} i18n={i18n} />}
    </main>
  );
}

/**
 * The pairing screen's view (step 31c2a), from main.js (step 96a): settings.js, licence.js and
 * remote.js draw it or its QR too, so main.js holds it, and a lazy file may import only main.js.
 */
type PairView = typeof PairPageView;

interface Props {
  readonly platform: Platform;
  readonly onboarding: Onboarding;
  readonly PairPage: PairView;
  /** "Start watching" on the last screen (the live screen takes over from here, step 14a). */
  readonly onFinish?: () => void;
  /**
   * The touch app's setup (RELAY step 103a1): the same screens, drawn for a phone or tablet by the
   * touch app's CSS (touch.js, `.onboarding--touch`); a tap is the item's press, as a pointer's is.
   */
  readonly touch?: boolean;
}

/**
 * The first start: waits for the device locale, then shows onboarding in the TV's language.
 * Picking a language on the first screen switches the catalog, `lang`/`dir` on `<html>` and
 * the remote's LEFT/RIGHT live (the gallery's pattern, step 12b), in the TV's region. The TV's
 * language and a pick an earlier start saved load behind the spinner (step 84a2); any other pick
 * loads its file before the next screen (`OnboardingOptions.catalogs`).
 */
export function OnboardingApp({ platform, onboarding, PairPage, onFinish, touch = false }: Props) {
  const i18n = useSignal<AppI18n | null>(null);
  const tv = useSignal<Language | null>(null);
  useEffect(() => {
    let settings: LocaleSettings | null = null;
    let country: string | null = null;
    let closed = false;
    const show = (picked: Language | null): void => {
      if (settings === null) return;
      const locale = pickedLocale(settings, picked, country);
      const shown = appI18n(locale);
      onboarding.nav.setDir(shown.locale.dir);
      document.documentElement.lang = shown.locale.tag;
      document.documentElement.dir = shown.locale.dir;
      i18n.value = shown;
    };
    const start = (tag: string, from: string | null): void => {
      if (closed) return;
      country = from;
      const asked = resolveLocale(tag, { country });
      settings = asked;
      tv.value = asked.language;
      onboarding.preselect(asked.language);
      show(onboarding.language.peek());
    };
    const begin = (tag: string, from: string | null): void => {
      const files = [loadLanguage(resolveLocale(tag, { country: from }).language)];
      const saved = onboarding.language.peek();
      if (saved !== null) files.push(loadLanguage(saved));
      void Promise.all(files).then(() => start(tag, from));
    };
    platform.info().then(
      (info) => begin(info.locale, info.country),
      () => begin('en-US', null),
    );
    // Runs on each pick, before the next key is handled.
    const stopLanguage = onboarding.language.subscribe(show);
    const stopFinish = onboarding.finished.subscribe((done) => {
      if (done) onFinish?.();
    });
    const disconnect = connectRemote({ platform, nav: onboarding.nav, target: window });
    return () => {
      closed = true;
      stopLanguage();
      stopFinish();
      disconnect();
    };
  }, [platform, onboarding, onFinish]);

  if (i18n.value === null || tv.value === null) {
    return (
      <main class="onboarding" data-testid="onboarding" data-ready="false">
        <Spinner size="l" />
      </main>
    );
  }
  return <OnboardingScreen ob={onboarding} i18n={i18n.value} tv={tv.value} PairPage={PairPage} touch={touch} />;
}
