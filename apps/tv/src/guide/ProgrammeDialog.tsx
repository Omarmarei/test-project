import { MAX_REMINDERS } from '@lablo/data/client';
import type { FocusBinding } from '@lablo/ui';
import { Button, Dialog, Spinner, useZone } from '@lablo/ui';
import type { AppI18n, MessageKey } from '../i18n';
import type { DetailsAction, Details, DetailsShown } from './programme-details';
import { DETAILS_ACTIONS } from './programme-details';

const MINUTE_MS = 60_000;

/** Each button's text and test id; the first one is the primary (the touch guide's sheet reads it too, step 103e2). */
export const ACTION_TEXT: Readonly<Record<DetailsAction, readonly [MessageKey, string]>> = {
  // ("Remove reminder" once it has one, under the "Reminder set" line: steps 68b1, 96c.)
  remind: ['details.remind', 'programme-remind'],
  archive: ['details.archive', 'programme-archive'],
  watch: ['details.watch', 'programme-watch'],
  map: ['details.mapping', 'programme-map'],
  close: ['details.close', 'programme-close'],
  // On air, over "My teams" (step 68d2): the guide's now menu's words.
  live: ['player.watchLive', 'programme-live'],
  startOver: ['player.startOver', 'programme-start-over'],
  // ("Following" once the title is followed: step 96q2.)
  follow: ['details.follow', 'programme-follow'],
};

/** The check before "Reminder set" (step 96c, V4): ours, since Lablo Sans may lack ✓. */
const CHECK_ICON = (
  <svg class="details__check" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M9.5 15.6 5.4 11.5 3.3 13.6 9.5 19.8 20.7 8.6 18.6 6.5z" />
  </svg>
);

/** The texts of the dialog's lines that come from the guide (`''`: the guide has none). */
export interface DetailsLines {
  readonly sub: string;
  readonly category: string;
  readonly episode: string;
  readonly desc: string;
}

/** The read programme's lines, trimmed (all empty until it is read). */
export function detailsLines(shown: DetailsShown): DetailsLines {
  const p = shown.programme;
  if (p === null) return { sub: '', category: '', episode: '', desc: '' };
  return { sub: p.sub.trim(), category: p.category.trim(), episode: p.episode.trim(), desc: p.desc.trim() };
}

interface Props {
  readonly details: Details;
  readonly i18n: AppI18n;
  readonly binding: FocusBinding;
}

/**
 * The programme details (RELAY step 24a) over the guide screen: the title, the channel, the day,
 * times and length (the grid's), for a programme in the archive the days left to watch it (step
 * 25c), then the sub-title, the category and episode, and the
 * description as the guide gives them. The guide's texts are the provider's data (`dir="auto"`,
 * `translate=false`); the times follow the page's direction, as in the guide's header. For a
 * programme to come, "Remind me" first (step 68b1), or once it has one "Remove reminder" with a
 * "Reminder set" line under the times (step 96c, V4), and the cap's line there when an add was
 * refused. "Follow" second (step 96q2), "Following" for a title followed already.
 */
export function ProgrammeDialog({ details, i18n, binding }: Props) {
  const { t } = i18n;
  const shown = details.shown.value;
  if (shown === null) return null;
  const actions = useZone(binding, binding.nav.top, DETAILS_ACTIONS);
  const { target, status } = shown;
  const lines = detailsLines(shown);
  const time = (minute: number): string => i18n.time(new Date(minute * MINUTE_MS));
  const tags = [lines.category, lines.episode].filter((text) => text !== '');
  const buttons = details.actions(target);
  // (Read in the paint: the label follows main's reminders.)
  const reminded = buttons[0] === 'remind' ? details.reminded() : null;
  const body = (
    <div class="details" data-testid="programme-body" data-status={status} data-reminded={reminded === null ? undefined : String(reminded)}>
      <p class="details__channel" data-testid="programme-channel">
        {target.channel.number !== undefined && <span class="details__number">{target.channel.number}</span>}
        <span class="details__name" dir="auto" translate={false}>
          {target.channel.name}
        </span>
      </p>
      {lines.sub !== '' && (
        <p class="details__sub" dir="auto" translate={false} data-testid="programme-sub">
          {lines.sub}
        </p>
      )}
      <p class="details__when" data-testid="programme-when">
        <span class="details__day">{i18n.date(new Date(target.start * MINUTE_MS), 'day')}</span>
        <span class="details__times">{`${time(target.start)} – ${time(target.end)}`}</span>
        <span class="details__length" data-n={target.end - target.start}>
          {t('details.length', { n: target.end - target.start })}
        </span>
        {/* How long it can still be watched from the archive (step 25c). */}
        {target.archive === true && target.daysLeft !== undefined && (
          <span class="details__left" data-testid="programme-left" data-days={target.daysLeft}>
            {t('badge.expires', { days: target.daysLeft })}
          </span>
        )}
      </p>
      {/* The reminder's state on its own line; the button says what OK does (step 96c, V4). */}
      {reminded === true && (
        <p class="details__reminded" data-testid="programme-reminded">
          {CHECK_ICON}
          <span>{t('details.reminded')}</span>
        </p>
      )}
      {/* An add refused at the cap (step 68b1). */}
      {details.full.value && (
        <p class="details__note details__full" data-testid="programme-full">
          {t('details.remindersFull', { n: MAX_REMINDERS })}
        </p>
      )}
      {tags.length > 0 && (
        <p class="details__tags" data-testid="programme-tags">
          {tags.map((text, i) => (
            <span key={i} class="details__tag" dir="auto" translate={false}>
              {text}
            </span>
          ))}
        </p>
      )}
      {status === 'reading' && (
        <div class="details__reading">
          <Spinner size="s" testId="programme-spinner" />
        </div>
      )}
      {/* (Only a read programme has a description.) */}
      {lines.desc !== '' && (
        <p class="details__desc" dir="auto" translate={false} data-testid="programme-desc">
          {lines.desc}
        </p>
      )}
      {status === 'read' && lines.desc === '' && (
        <p class="details__note" data-testid="programme-note">
          {t('details.noDescription')}
        </p>
      )}
      {status === 'failed' && (
        <p class="details__note" data-testid="programme-note">
          {t('details.failed')}
        </p>
      )}
    </div>
  );
  return (
    <Dialog title={target.title === '' ? t('guide.noInfo') : target.title} data={target.title !== ''} body={body} wide testId="programme">
      {buttons.map((action, i) => {
        const [text, testId] = ACTION_TEXT[action];
        const label = action === 'remind' && reminded === true ? 'details.unremind' : action === 'follow' && details.followed.value ? 'details.following' : text;
        return <Button key={action} label={t(label)} variant={i === 0 ? 'primary' : 'secondary'} {...actions.item(i)} testId={testId} />;
      })}
    </Dialog>
  );
}
