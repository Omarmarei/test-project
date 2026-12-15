import type { ReadonlySignal } from '@preact/signals';
import type { ZoneView } from '@lablo/ui';
import { Button } from '@lablo/ui';
import type { AppI18n } from '../i18n';
import { SEARCH_ICON } from '../search/icon';
import { HEADER_GUIDE, HEADER_HOME, HEADER_MOVIES, HEADER_SEARCH, HEADER_SERIES, HEADER_SETTINGS, whoAt } from './live-state';
import type { ViewerBadge } from './viewer-badge';
import { viewerMark } from './viewer-badge';

/** The header's "Settings" (step 28b1): a gear, ours, drawn in the text's colour. */
const SETTINGS_ICON = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill-rule="evenodd"
      d="M19.5 10 22.4 10.4 22.4 13.6 19.5 14 18.8 15.9 20.5 18.2 18.2 20.5 15.9 18.8 14 19.5 13.6 22.4 10.4 22.4 10 19.5 8.1 18.8 5.8 20.5 3.5 18.2 5.2 15.9 4.5 14 1.6 13.6 1.6 10.4 4.5 10 5.2 8.1 3.5 5.8 5.8 3.5 8.1 5.2 10 4.5 10.4 1.6 13.6 1.6 14 4.5 15.9 5.2 18.2 3.5 20.5 5.8 18.8 8.1zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7z"
    />
  </svg>
);

/** The header's "Who's watching?" (step 81c3) until the viewer watching is known: a person, ours, drawn in the text's colour. */
const VIEWER_ICON = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2.5a4.75 4.75 0 1 0 0 9.5 4.75 4.75 0 1 0 0-9.5zM2.5 21.5c0-5 4.25-8 9.5-8s9.5 3 9.5 8z" />
  </svg>
);

/** The viewer watching (step 96u2), as the picker's tile draws it: the circle in its colour, its mark in it. */
function viewerIcon(i18n: AppI18n, viewer: ViewerBadge) {
  return (
    <span class="live__viewer" style={{ background: `var(--color-viewer-${viewer.colour})` }} data-testid="header-viewer" data-viewer-colour={viewer.colour}>
      {viewerMark(viewer.name, i18n.number(viewer.place))}
    </span>
  );
}

interface Props {
  readonly i18n: AppI18n;
  /** The header's zone (`header` on the live screen and on Home). */
  readonly zone: ZoneView;
  /** A kids viewer watches (step 81e2): no "Settings". */
  readonly kids: boolean;
  /** The TV has more than one viewer (step 81c3): "Who's watching?" last. */
  readonly viewerSwitch: boolean;
  /** The viewer watching (step 96u2): its circle on "Who's watching?"; a person while there is none. */
  readonly viewer?: ReadonlySignal<ViewerBadge | null>;
  /** Whose header: on Home (step 96p1) "Live TV" sits where the live screen has "Home". */
  readonly on: 'live' | 'home';
}

/**
 * The header's buttons, one list for the live screen and Home (step 96p1, ux-pass W6): "Guide"
 * (the green key's bar), "Movies", "Series", "Home" (on Home: "Live TV"), then the icons "Search"
 * (the blue key's bar), "Settings" and "Who's watching?", at the indexes `HEADER_*` and `whoAt`.
 * Test ids `<on>-guide`, `<on>-movies`, …; the fourth is `live-home` or `home-live`. A kids
 * viewer's header has no "Settings", six buttons at the seven's spacing ("One channel" in Arabic
 * with Larger text needs it on the live screen).
 */
export function HeaderButtons({ i18n, zone, kids, viewerSwitch, viewer, on }: Props) {
  const { t } = i18n;
  const watching = viewer === undefined ? null : viewer.value;
  return (
    <div class={viewerSwitch ? 'live__end live__end--seven' : 'live__end'}>
      <Button label={t('guide.open')} colourKey="green" {...zone.item(HEADER_GUIDE)} testId={`${on}-guide`} />
      <Button label={t('movies.open')} {...zone.item(HEADER_MOVIES)} testId={`${on}-movies`} />
      <Button label={t('series.open')} {...zone.item(HEADER_SERIES)} testId={`${on}-series`} />
      {on === 'live' ? (
        <Button label={t('home.open')} {...zone.item(HEADER_HOME)} testId="live-home" />
      ) : (
        <Button label={t('live.title')} {...zone.item(HEADER_HOME)} testId="home-live" />
      )}
      <Button label={t('search.open')} icon={SEARCH_ICON} iconOnly colourKey="blue" {...zone.item(HEADER_SEARCH)} testId={`${on}-search`} />
      {!kids && <Button label={t('settings.open')} icon={SETTINGS_ICON} iconOnly {...zone.item(HEADER_SETTINGS)} testId={`${on}-settings`} />}
      {viewerSwitch && <Button label={t('viewers.switch')} icon={watching === null ? VIEWER_ICON : viewerIcon(i18n, watching)} iconOnly {...zone.item(whoAt(kids))} testId={`${on}-who`} />}
    </div>
  );
}
