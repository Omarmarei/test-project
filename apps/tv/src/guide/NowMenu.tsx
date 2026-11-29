import type { FocusBinding } from '@lablo/ui';
import { Button, Dialog, useZone } from '@lablo/ui';
import type { AppI18n } from '../i18n';
import type { NowMenu as Menu } from './now-menu';
import { NOW_ZONE } from './now-menu';

const MINUTE_MS = 60_000;

interface Props {
  readonly menu: Menu;
  readonly i18n: AppI18n;
  readonly binding: FocusBinding;
}

/**
 * The guide's cell on air (RELAY step 66c) over the guide screen: the programme's title, its
 * channel and times (the details' lines), then "Watch live" (the primary, focused first) and
 * "Start over". The guide's texts are the provider's data (`dir="auto"`, `translate=false`).
 */
export function NowMenu({ menu, i18n, binding }: Props) {
  const { t } = i18n;
  const shown = menu.shown.value;
  if (shown === null) return null;
  const actions = useZone(binding, binding.nav.top, NOW_ZONE);
  const time = (minute: number): string => i18n.time(new Date(minute * MINUTE_MS));
  const body = (
    <div class="details" data-testid="guide-now-body">
      <p class="details__channel">
        {shown.channel.number !== undefined && <span class="details__number">{shown.channel.number}</span>}
        <span class="details__name" dir="auto" translate={false}>
          {shown.channel.name}
        </span>
      </p>
      <p class="details__when">
        <span class="details__times">{`${time(shown.start)} – ${time(shown.end)}`}</span>
      </p>
    </div>
  );
  return (
    <Dialog title={shown.title === '' ? t('guide.noInfo') : shown.title} data={shown.title !== ''} body={body} testId="guide-now-menu">
      <Button label={t('player.watchLive')} variant="primary" {...actions.item(0)} testId="guide-now-live" />
      <Button label={t('player.startOver')} {...actions.item(1)} testId="guide-now-start-over" />
    </Dialog>
  );
}
