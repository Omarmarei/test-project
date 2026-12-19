import { MAX_REMINDERS } from '@lablo/data/client';
import type { Navigator } from '@lablo/ui';
import { Spinner } from '@lablo/ui';
import { Sheet, TouchButton } from '@lablo/ui/touch';
import type { AppI18n } from '../i18n';
import type { Details, DetailsAction } from '../guide/programme-details';
import { DETAILS_ACTIONS, DETAILS_SCREEN } from '../guide/programme-details';
import { ACTION_TEXT, detailsLines } from '../guide/ProgrammeDialog';
import type { NowMenu } from '../guide/now-menu';
import { NOW_ACTIONS, NOW_SCREEN, NOW_ZONE } from '../guide/now-menu';

/**
 * The touch guide's programme details and on-air menu (RELAY step 103e2): sheets over the touch
 * guide, while the TV's dialog (`ProgrammeDialog`, `NowMenu`) stays on the navigator under them,
 * hidden with the guide. Each button is a tap on the TV dialog's own button (`Screen.click` on its
 * zone), so it does what OK does there; the sheet's close, a tap outside it and Back are the
 * dialog's Back. "Close" is the sheet's own button, not one of the list.
 */

const MINUTE_MS = 60_000;

/** The details' buttons for touch, with their places in the TV dialog's row: all but "Close". */
export function touchDetailsButtons(actions: readonly DetailsAction[]): { readonly action: DetailsAction; readonly index: number }[] {
  const out: { action: DetailsAction; index: number }[] = [];
  actions.forEach((action, index) => {
    if (action !== 'close') out.push({ action, index });
  });
  return out;
}

/** A tap on the dialog's button `index` of zone `zone`, while screen `id` is on top. */
export function pressDialog(nav: Pick<Navigator, 'top'>, id: string, zone: string, index: number): void {
  if (nav.top.id === id) nav.top.click(zone, index);
}

/** The sheet closed (its close, the scrim, Back): the dialog's Back, while screen `id` is on top. */
export function closeDialog(nav: Pick<Navigator, 'top' | 'handle'>, id: string): void {
  if (nav.top.id === id) nav.handle('BACK');
}

/** A channel's line: its number (as the guide has it), then its name. */
function ChannelLine({ number, name }: { readonly number: string | number | undefined; readonly name: string }) {
  return (
    <p class="tk-programme__channel" data-testid="touch-programme-channel">
      {number !== undefined && number !== '' && <span class="tk-programme__number">{`${number} · `}</span>}
      <span dir="auto" translate={false}>
        {name}
      </span>
    </p>
  );
}

export interface TouchDetailsProps {
  readonly details: Details;
  readonly nav: Navigator;
  readonly i18n: AppI18n;
  /** The dialog's screen id: the guide's (`DETAILS_SCREEN`), or Home's (`HOME_DETAILS`, step 103f1). */
  readonly id?: string;
}

/**
 * The programme's details as a sheet (look A's "4 · Guide"): the TV dialog's lines (the channel,
 * the day, times and length, the days left in the archive, the reminder's line, the tags, the
 * description) and its buttons, full width, the first the primary.
 */
export function TouchDetails({ details, nav, i18n, id = DETAILS_SCREEN }: TouchDetailsProps) {
  const { t } = i18n;
  const shown = details.shown.value;
  if (shown === null) return null;
  const { target, status } = shown;
  const lines = detailsLines(shown);
  const time = (minute: number): string => i18n.time(new Date(minute * MINUTE_MS));
  const tags = [lines.category, lines.episode].filter((text) => text !== '');
  const actions = details.actions(target);
  // (Read in the paint: the label follows main's reminders.)
  const reminded = actions[0] === 'remind' ? details.reminded() : null;
  return (
    <Sheet open title={target.title === '' ? t('guide.noInfo') : target.title} closeLabel={t('action.close')} onClose={() => closeDialog(nav, id)} testId="touch-programme">
      <div class="tk-programme" data-testid="touch-programme-body" data-status={status} data-reminded={reminded === null ? undefined : String(reminded)}>
        <ChannelLine number={target.channel.number} name={target.channel.name} />
        {lines.sub !== '' && (
          <p class="tk-programme__sub" dir="auto" translate={false}>
            {lines.sub}
          </p>
        )}
        <p class="tk-programme__when" data-testid="touch-programme-when">
          {`${i18n.date(new Date(target.start * MINUTE_MS), 'day')} · ${time(target.start)} – ${time(target.end)} · ${t('details.length', { n: target.end - target.start })}`}
        </p>
        {target.archive === true && target.daysLeft !== undefined && (
          <p class="tk-programme__left" data-testid="touch-programme-left" data-days={target.daysLeft}>
            {t('badge.expires', { days: target.daysLeft })}
          </p>
        )}
        {reminded === true && (
          <p class="tk-programme__note" data-testid="touch-programme-reminded">
            {t('details.reminded')}
          </p>
        )}
        {details.full.value && (
          <p class="tk-programme__note" data-testid="touch-programme-full">
            {t('details.remindersFull', { n: MAX_REMINDERS })}
          </p>
        )}
        {tags.length > 0 && (
          <p class="tk-programme__tags">
            {tags.map((text, i) => (
              <span key={i} class="z-badge z-badge--neutral" dir="auto" translate={false}>
                {text}
              </span>
            ))}
          </p>
        )}
        {status === 'reading' && <Spinner size="s" testId="touch-programme-spinner" />}
        {lines.desc !== '' && (
          <p class="tk-programme__desc" dir="auto" translate={false} data-testid="touch-programme-desc">
            {lines.desc}
          </p>
        )}
        {status === 'read' && lines.desc === '' && <p class="tk-programme__note">{t('details.noDescription')}</p>}
        {status === 'failed' && <p class="tk-programme__note">{t('details.failed')}</p>}
        <div class="tk-programme__buttons">
          {touchDetailsButtons(actions).map(({ action, index }) => {
            const [text, testId] = ACTION_TEXT[action];
            const label = action === 'remind' && reminded === true ? 'details.unremind' : action === 'follow' && details.followed.value ? 'details.following' : text;
            return <TouchButton key={action} label={t(label)} variant={index === 0 ? 'primary' : 'secondary'} testId={`touch-${testId}`} onPress={() => pressDialog(nav, id, DETAILS_ACTIONS, index)} />;
          })}
        </div>
      </div>
    </Sheet>
  );
}

export interface TouchNowMenuProps {
  readonly menu: NowMenu;
  readonly nav: Navigator;
  readonly i18n: AppI18n;
}

/** The words of the on-air menu's items, in `NOW_ACTIONS`' order. */
const NOW_WORDS = { live: 'player.watchLive', startOver: 'player.startOver' } as const;

/**
 * The programme on air's menu as a sheet (the kit's menu rows): its channel and times, then "Watch
 * live" and "Start over", each a tap on the TV menu's own button.
 */
export function TouchNowMenu({ menu, nav, i18n }: TouchNowMenuProps) {
  const { t } = i18n;
  const shown = menu.shown.value;
  if (shown === null) return null;
  const time = (minute: number): string => i18n.time(new Date(minute * MINUTE_MS));
  return (
    <Sheet open title={shown.title === '' ? t('guide.noInfo') : shown.title} closeLabel={t('action.close')} onClose={() => closeDialog(nav, NOW_SCREEN)} testId="touch-guide-now">
      <div class="tk-programme" data-testid="touch-guide-now-body">
        <ChannelLine number={shown.channel.number} name={shown.channel.name} />
        <p class="tk-programme__when">{`${time(shown.start)} – ${time(shown.end)}`}</p>
      </div>
      <div class="tk-menu" role="list">
        {NOW_ACTIONS.map((action, index) => (
          <div key={action} role="listitem">
            <button type="button" class="tk-menu__item" data-item={action} onClick={() => pressDialog(nav, NOW_SCREEN, NOW_ZONE, index)}>
              {t(NOW_WORDS[action])}
            </button>
          </div>
        ))}
      </div>
    </Sheet>
  );
}
