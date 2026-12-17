import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { encodeQr } from '@lablo/core/qr';
import type { KeyPoint } from '@lablo/protocol/legal-common';
import { TERMS_NOTICE_DAYS } from '@lablo/protocol/legal-version';
import type { FocusBinding, ItemBinding } from '@lablo/ui';
import { Button, focusClass, useZone } from '@lablo/ui';
import type { AppI18n } from '../i18n';
import { draftView, local, textOf } from '../legal/DocPage';
import { legalKeys } from '../legal/legal-text';
import { QR_QUIET, qrPath } from '../pairing/pair-qr';
import type { AgreeButton, Agreement } from './agree';
import { AGREE_ACTIONS, AGREE_POINTS, FIRST_BUTTON, agreeLines } from './agree';
import type { AgreeDue } from './questions';

/**
 * The agreement's screens as drawn (./agree.ts says when each shows). The key points are the legal
 * text's, in the app's language; the words around them are the catalogs'.
 */

type Translate = AppI18n['t'];

/** The side of the agreement's QR code, at most, in pixels. */
const QR_MAX_PX = 236;

function buttonText(t: Translate, button: AgreeButton): string {
  if (button === 'agree') return t('agree.yes');
  if (button === 'old') return t('agree.old');
  if (button === 'later') return t('agree.later');
  if (button === 'before') return t('agree.before');
  if (button === 'exit') return t('exit.confirm');
  return t('agree.read');
}

/** What a "no" to changed terms means for this TV; `null` where none is asked for. */
function noteText(t: Translate, due: AgreeDue, licensed: boolean): string | null {
  if (due === 'first') return null;
  if (licensed) return t('agree.keepNote', { old: t('agree.old') });
  return due === 'over' ? t('agree.overNote', { days: TERMS_NOTICE_DAYS }) : t('agree.laterNote', { later: t('agree.later'), days: TERMS_NOTICE_DAYS });
}

/** The page that prints, as a QR code (`code`) and as an address to type. */
function PageQr({ page, code, i18n }: { page: string; code: boolean; i18n: AppI18n }) {
  const qr = code ? encodeQr(page) : null;
  const address = page.replace(/^https?:\/\//, '').replace(/\?.*$/, '');
  const size = qr === null ? 0 : qr.size + 2 * QR_QUIET;
  return (
    <div class="agree__print">
      {qr !== null && (
        <svg class="agree__qr" viewBox={`0 0 ${size} ${size}`} width={size * Math.floor(QR_MAX_PX / size)} height={size * Math.floor(QR_MAX_PX / size)} shape-rendering="crispEdges" role="img" aria-label={address} data-testid="agree-qr" data-link={page}>
          <rect width={size} height={size} fill="#fff" />
          <path d={qrPath(qr.rows)} fill="#000" />
        </svg>
      )}
      <p class="agree__scan" data-testid="agree-scan">
        {i18n.t('agree.scan', { address })}
      </p>
    </div>
  );
}

/** The points as drawn, hook-free: `number` is 0 for a line about the last change. */
export function PointView({ i18n, point, number, item }: { i18n: AppI18n; point: KeyPoint; number: number; item: ItemBinding }) {
  return (
    <div class={focusClass('agree__point', item.state)} data-testid="agree-point" data-number={number} data-state={item.state ?? 'idle'} onMouseMove={item.onHover}>
      <span class="agree__number">{number === 0 ? '' : String(number)}</span>
      <div class="agree__words">
        <p class="agree__text">{local(i18n, point.text)}</p>
        {point.lines.map((line) => (
          <p key={line} class="agree__line">
            {local(i18n, line)}
          </p>
        ))}
      </div>
    </div>
  );
}

/** The agreement as drawn around its points, hook-free. */
export function AgreeView({ i18n, agreement, action, children }: { i18n: AppI18n; agreement: Pick<Agreement, 'due' | 'licensed' | 'buttons' | 'page'>; action: (index: number) => ItemBinding; children: ComponentChildren }) {
  const { t } = i18n;
  const { due, licensed, buttons } = agreement;
  const note = noteText(t, due, licensed);
  return (
    <div class={due === 'first' ? 'agree' : 'agree agree--changed'} data-testid="agree" data-due={due} data-licensed={String(licensed)}>
      <header class="agree__header">
        <h1 class="onboarding__title agree__title" data-testid="onboarding-title">
          {due === 'first' ? t('agree.title') : t('agree.changedTitle')}
        </h1>
        {draftView(i18n, textOf(i18n))}
      </header>
      <div class="agree__columns">
        {children}
        <div class="agree__side">
          <p class="agree__declare" data-testid="agree-declare">
            {t('agree.declare', { agree: t('agree.yes') })}
          </p>
          {note !== null && (
            <p class="agree__declare" data-testid="agree-note">
              {note}
            </p>
          )}
          <div class="agree__buttons">
            {buttons.map((button, n) => (
              <Button key={button} label={buttonText(t, button)} variant={button === 'agree' ? 'primary' : undefined} {...action(n)} testId={`agree-${button}`} />
            ))}
          </div>
          {/* (Changed terms have a note and one to three more buttons: no room for the code with "Larger text".) */}
          <PageQr page={agreement.page(i18n.locale.language)} code={due === 'first'} i18n={i18n} />
        </div>
      </div>
    </div>
  );
}

export function AgreeScreen({ i18n, binding, agreement }: { i18n: AppI18n; binding: FocusBinding; agreement: Agreement }) {
  const screen = binding.nav.top;
  const points = useZone(binding, screen, AGREE_POINTS);
  const actions = useZone(binding, screen, AGREE_ACTIONS);
  const list = useRef<HTMLDivElement>(null);
  const lines = agreeLines(i18n.locale.language, agreement.due, agreement.country.value);
  const items = lines.map((_, n) => points.item(n));
  let at = 0;
  for (let n = 0; n < items.length; n++) if (items[n]!.state === 'focused' || items[n]!.state === 'memory') at = n;
  const changed = lines.length - 10;
  // The point with the focus is whole in the list, with the ones after it as far as they fit.
  useLayoutEffect(() => {
    const el = list.current;
    const row = el === null ? undefined : (el.children[at] as HTMLElement | undefined);
    if (el === null || row === undefined) return;
    const bottom = row.offsetTop + row.offsetHeight;
    if (row.offsetTop < el.scrollTop) el.scrollTop = row.offsetTop;
    else if (bottom > el.scrollTop + el.clientHeight) el.scrollTop = bottom - el.clientHeight;
  }, [at, i18n, lines.length]);
  return (
    <AgreeView i18n={i18n} agreement={agreement} action={(n) => actions.item(n)}>
      <div ref={list} class="agree__points" data-testid="agree-points">
        {lines.map((point, n) => (
          <PointView key={n} i18n={i18n} point={point} number={n < changed ? 0 : n - changed + 1} item={items[n]!} />
        ))}
      </div>
    </AgreeView>
  );
}

function TwoButtons({ title, lines, labels, item, testId }: { title: string; lines: readonly string[]; labels: readonly [string, string]; item: (index: number) => ItemBinding; testId: string }) {
  return (
    <div class="onboarding__panel" data-testid={testId}>
      <h1 class="onboarding__title" data-testid="onboarding-title">
        {title}
      </h1>
      {lines.map((line) => (
        <p key={line} class="onboarding__text">
          {line}
        </p>
      ))}
      <div class="onboarding__actions">
        <Button label={labels[0]} variant="primary" {...item(FIRST_BUTTON)} testId="action-0" />
        <Button label={labels[1]} {...item(1)} testId="action-1" />
      </div>
    </div>
  );
}

/** May this TV's data be kept in another country? As drawn, hook-free. */
export function AbroadView({ i18n, item }: { i18n: AppI18n; item: (index: number) => ItemBinding }) {
  const { t } = i18n;
  return <TwoButtons testId="abroad" title={t('abroad.title')} lines={[t('abroad.body'), t('abroad.why')]} labels={[t('abroad.yes'), t('abroad.no')]} item={item} />;
}

/** Why Lablo can't be used without it, as drawn, hook-free. */
export function AbroadNoView({ i18n, item }: { i18n: AppI18n; item: (index: number) => ItemBinding }) {
  const { t } = i18n;
  return <TwoButtons testId="abroad-no" title={t('abroad.noTitle')} lines={[t('abroad.noBody')]} labels={[t('abroad.back'), t('exit.confirm')]} item={item} />;
}

/** The privacy policy changed, as drawn, hook-free: what and why, where the text says it. */
export function PolicyView({ i18n, item }: { i18n: AppI18n; item: (index: number) => ItemBinding }) {
  const { t } = i18n;
  const changed = legalKeys(i18n.locale.language)?.changed?.policy ?? [];
  return <TwoButtons testId="policy" title={t('policy.title')} lines={changed.map((line) => local(i18n, line)).concat([t('policy.body')])} labels={[t('policy.ok'), t('policy.read')]} item={item} />;
}
