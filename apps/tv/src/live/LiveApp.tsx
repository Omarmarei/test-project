import type { ReadonlySignal } from '@preact/signals';
import type { HijriDate } from '@lablo/core';
import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { EpgNowNext } from '@lablo/data';
import type { Platform } from '@lablo/platform-api';
import type { ItemBinding, Language, ProgrammeLine, RowLogo } from '@lablo/ui';
import { Badge, Button, Chip, Dialog, LAYOUT, ListRow, Spinner, Tile, VirtualGrid, VirtualList, connectRemote, resolveLocale, useFocus, useZone } from '@lablo/ui';
import { GuideScreen } from '../guide/GuideScreen';
import type { Guide } from '../guide/guide-state';
import { GUIDE_SCREEN } from '../guide/guide-state';
import { NOW_SCREEN } from '../guide/now-menu';
import { DETAILS_SCREEN } from '../guide/programme-details';
import { HomeScreen } from '../home/HomeScreen';
import type { Home } from '../home/home-state';
import { HOME_DETAILS, HOME_SCREEN } from '../home/home-state';
import type { AppI18n } from '../i18n';
import { appI18n, loadLanguage, pickedLocale } from '../i18n';
import type { Logos } from '../player/appearance';
import type { Player } from '../player/player-state';
import { PlayerScreen } from '../player/PlayerScreen';
import type { FavouriteMenu } from '../player/favourite-menu';
import { FAVOURITES_SCREEN, NEW_LIST_SCREEN } from '../player/favourite-menu';
import { FavouritePanel, NewListForm } from '../player/FavouritePanel';
import { MoviesScreen } from '../movies/MoviesScreen';
import type { Movies } from '../movies/movies-state';
import { MOVIES_SCREEN, SERIES_SCREEN } from '../movies/movies-state';
import { MovieDetailsScreen } from '../movies/MovieDetailsScreen';
import type { MovieDetails } from '../movies/movie-details';
import { MOVIE_SCREEN } from '../movies/movie-details';
import { ShowDetailsScreen } from '../shows/ShowDetailsScreen';
import type { ShowDetails } from '../shows/show-details';
import { SHOW_SCREEN } from '../shows/show-details';
import { SearchScreen } from '../search/SearchScreen';
import { SEARCH_ICON } from '../search/icon';
import type { Search } from '../search/search-state';
import { SEARCH_SCREEN } from '../search/search-state';
import type { CityPickerHost } from '../lazy/cities-file';
import type { LicenceFileHost } from '../lazy/licence-file';
import type { RemoteFileHost } from '../lazy/remote-file';
import type { ViewersHost } from '../lazy/startup-file';
import type { LicenceView } from '../licence/licence-schedule';
import { licenceChip } from '../licence/licence-chip';
import type { LazyFile } from '../lazy/lazy-file';
import { LoadingScreen } from '../lazy/LoadingScreen';
import type { LoadedSettings } from '../settings/settings';
import { railIcon } from '../parental/icons';
import type { Parental } from '../parental/parental';
import type { RamadanCountdown } from '../prayer/ramadan';
import { countdownText } from '../prayer/ramadan-text';
import { hijriText } from '../prayer/hijri-date';
import { NO_PIN_SCREEN, PIN_SCREEN } from '../parental/parental';
import { NoPinScreen, PinPadScreen } from '../parental/PinPad';
import { headerSlot } from './header-slot';
import type { Live, LiveRow, RailEntry } from './live-state';
import { GRID_GAP, HEADER_GUIDE, HEADER_HOME, HEADER_MOVIES, HEADER_SEARCH, HEADER_SERIES, HEADER_SETTINGS, LIVE, channelRows, whoAt } from './live-state';
import './live.css';

/** The header's "Settings" (step 28b1): a gear, ours, drawn in the text's colour. */
const SETTINGS_ICON = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill-rule="evenodd"
      d="M19.5 10 22.4 10.4 22.4 13.6 19.5 14 18.8 15.9 20.5 18.2 18.2 20.5 15.9 18.8 14 19.5 13.6 22.4 10.4 22.4 10 19.5 8.1 18.8 5.8 20.5 3.5 18.2 5.2 15.9 4.5 14 1.6 13.6 1.6 10.4 4.5 10 5.2 8.1 3.5 5.8 5.8 3.5 8.1 5.2 10 4.5 10.4 1.6 13.6 1.6 14 4.5 15.9 5.2 18.2 3.5 20.5 5.8 18.8 8.1zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7z"
    />
  </svg>
);

/** The header's "Who's watching?" (step 81c3): a person, ours, drawn in the text's colour. */
const VIEWER_ICON = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2.5a4.75 4.75 0 1 0 0 9.5 4.75 4.75 0 1 0 0-9.5zM2.5 21.5c0-5 4.25-8 9.5-8s9.5 3 9.5 8z" />
  </svg>
);

const MINUTE_MS = 60_000;

/** A programme on a row: its title, its start in the locale's time, and how far it is (now only). */
function line(i18n: AppI18n, programme: EpgNowNext['now'], clock: number, withProgress: boolean): ProgrammeLine | undefined {
  if (programme === null) return undefined;
  const start = programme.start * MINUTE_MS;
  const end = programme.end * MINUTE_MS;
  const progress = withProgress && end > start ? Math.min(1, Math.max(0, (clock - start) / (end - start))) : undefined;
  return { title: programme.title, time: i18n.time(new Date(start)), progress };
}

/**
 * A channel's row. Compact (step 82c2) is one line: the number, the name and its badges, then the
 * programme on now (its time and title, no progress) and no next column. Beside the preview a
 * compact row has no room for the programme either (Larger text, Arabic, a "Catch-up" badge): the
 * preview's column shows the focused channel's. With logos on (step 82c3) each row has its box
 * after the number: the logo once the window has rested on it, else the empty plate.
 */
function ChannelRow({ live, i18n, index, row, item, narrow, compact, logos }: { live: Live; i18n: AppI18n; index: number; row: LiveRow | null; item: ItemBinding; narrow: boolean; compact: boolean; logos: Logos }) {
  const { t } = i18n;
  const box = logos === 'off' ? undefined : rowLogo(live, row === null ? null : row.item.logo, logos);
  if (row === null) return <ListRow name="" logo={box} {...item} testId={`row-${index}`} />;
  const guide = compact && narrow ? undefined : live.guide(row.item.key);
  const clock = live.clock.value;
  const badges = [];
  if (row.item.catchup !== null) badges.push(<Badge key="catchup" label={t('badge.catchUp')} />);
  if (row.item.radio) badges.push(<Badge key="radio" label={t('badge.radio')} />);
  const now = guide === undefined ? undefined : line(i18n, guide.now, clock, !compact);
  // Beside the preview (step 67b) the row has no room for its next column: the preview's column shows the focused channel's.
  const next = guide === undefined || narrow || compact ? undefined : line(i18n, guide.next, clock, false);
  return (
    <ListRow
      number={row.number}
      name={row.item.name}
      now={now}
      next={next}
      nextLabel={t('guide.next')}
      placeholder={guide === undefined ? undefined : t('guide.none')}
      badges={badges.length > 0 ? badges : undefined}
      logo={box}
      {...item}
      testId={`row-${index}`}
    />
  );
}

/**
 * A channel's tile in the grid view (step 82d), as home's two-line tiles: the logo whole above the
 * caption (the plate with the name alone until it shows, or when it failed), the name, then the
 * programme on now; the number in the badge corner. The catch-up and radio badges stay the list's
 * and the preview's column's. Its test id is the row's, so a test finds a channel in either view.
 */
function ChannelTile({ live, index, row, item }: { live: Live; index: number; row: LiveRow | null; item: ItemBinding }) {
  if (row === null) return <Tile class="live__tile" title="" {...item} testId={`row-${index}`} />;
  const src = live.logo(row.item.logo);
  const guide = live.guide(row.item.key);
  const now = guide === undefined || guide.now === null || guide.now.title === '' ? undefined : guide.now.title;
  return (
    <Tile
      class="live__tile"
      title={row.item.name}
      subtitle={now}
      providerSubtitle
      image={src}
      onImageLoad={src === undefined ? undefined : () => live.logoLoaded(src)}
      onImageError={src === undefined ? undefined : () => live.logoFailed(src)}
      badge={<span class="live__tile-number">{row.number}</span>}
      {...item}
      testId={`row-${index}`}
    />
  );
}

/** A row's logo box: the picture the live screen gives for `url` (step 82c3), its events back to it. */
function rowLogo(live: Live, url: string | null, size: 'small' | 'large'): RowLogo {
  const src = live.logo(url);
  return src === undefined ? { size } : { size, src, onLoad: () => live.logoLoaded(src), onError: () => live.logoFailed(src) };
}

/**
 * The preview's column (RELAY step 67b), at the body's inline end: the box the focused channel
 * plays in (a panel until it does; then a hole in the screen's background, `is-on`, over the
 * player's stage), and under it the list's focused channel: its name, the programme on now and
 * the next one. A preview that fails says so in the box; OK opens the player as ever. One that
 * ended by itself (step 67d2: no key for hours, or the sleep timer) says why until a key.
 */
function PreviewColumn({ live, i18n, player, at }: { live: Live; i18n: AppI18n; player: Player; at: number }) {
  const { t } = i18n;
  const on = player.previewing.value !== -1;
  const state = player.status.value.state;
  const failed = on && state === 'failed';
  const rest = on ? null : live.previewRest.value;
  // Painted again as rows and now/next arrive (step 67c: a channel that never previews has no preview's signals to wake it).
  void live.version.value;
  const row = live.row(at);
  const guide = row === null ? undefined : live.guide(row.item.key);
  const clock = live.clock.value;
  const now = guide === undefined ? undefined : line(i18n, guide.now, clock, false);
  const next = guide === undefined ? undefined : line(i18n, guide.next, clock, false);
  return (
    <aside class="live__preview" data-testid="live-preview" data-on={on ? 'true' : 'false'} data-state={on ? state : 'idle'} data-previews={player.previews.value}>
      <div class={on ? 'live__screen is-on' : 'live__screen'} data-testid="live-screen">
        {failed && (
          <p class="live__screen-failed" role="status" data-testid="live-preview-failed">
            {t('live.previewFailed')}
          </p>
        )}
        {rest !== null && (
          <p class="live__screen-failed" role="status" data-testid="live-preview-rested" data-reason={rest}>
            {t(rest === 'sleep' ? 'live.previewSlept' : 'live.previewRested')}
          </p>
        )}
      </div>
      {row !== null && (
        <div class="live__info" data-testid="live-preview-info">
          <p class="live__info-name" dir="auto" translate={false}>
            {row.item.name}
          </p>
          {now !== undefined && (
            <p class="live__info-line" data-testid="live-preview-now">
              <span class="live__info-time">{now.time}</span>
              <span class="live__info-title" dir="auto" translate={false}>
                {now.title}
              </span>
            </p>
          )}
          {next !== undefined && (
            <p class="live__info-line live__info-next" data-testid="live-preview-next">
              <span class="live__info-time">
                {t('guide.next')}
                {next.time !== undefined && ` · ${next.time}`}
              </span>
              <span class="live__info-title" dir="auto" translate={false}>
                {next.title}
              </span>
            </p>
          )}
        </div>
      )}
    </aside>
  );
}

/** A rail entry's label: ours for "All channels", a group without a name and a list without one ("Favourites"), else the provider's or the user's. */
function entryLabel(entry: RailEntry, t: AppI18n['t']): { label: string; data: boolean } {
  if (entry.kind === 'all') return { label: t('category.all'), data: false };
  // The rail's first entry while the channels played last hold one (step 92b).
  if (entry.kind === 'recent') return { label: t('live.recent'), data: false };
  // The rail's last entry (step 38b).
  if (entry.kind === 'locked') return { label: t(entry.unlocked === true ? 'parental.lockAgain' : 'parental.lockedGroups'), data: false };
  if (entry.name === '') return { label: t(entry.kind === 'list' ? 'category.favourites' : 'live.noGroup'), data: false };
  return { label: entry.name, data: true };
}

function LiveScreen({
  live,
  i18n,
  player,
  settings,
  cities,
  guide,
  movies,
  series,
  details,
  show,
  search,
  shelves,
  parental,
  favourites,
  storageFull,
  ramadan,
  hijri,
  licence,
  licencePage,
  remotePage,
  viewersPage,
}: {
  live: Live;
  i18n: AppI18n;
  player: Player | null;
  settings: LazyFile<LoadedSettings> | null;
  /** The city picker (step 69c2): cities.js's loading screen, then the picker it gives. */
  cities: CityPickerHost | null;
  guide: Guide | null;
  movies: Movies | null;
  series: Movies | null;
  details: MovieDetails | null;
  show: ShowDetails | null;
  search: Search | null;
  /** Home (step 28b1): its shelves (`live.home` is the live screen itself). */
  shelves: Home | null;
  /** Parental control (step 38b): the PIN pad and the no-PIN dialog paint over everything. */
  parental: Parental | null;
  /** The red key's favourites panel over the list (step 39b). */
  favourites: FavouriteMenu | null;
  /** Lablo's storage on the TV is full (step 39s1). */
  storageFull: boolean;
  /** Ramadan's Iftar or Suhoor countdown (step 69f1), beside the clock in the header and the info bar. */
  ramadan: ReadonlySignal<RamadanCountdown | null> | null;
  /** The Hijri date (step 69f2; `null`: the option off), beside the clock in the header and the info bar. */
  hijri: ReadonlySignal<HijriDate | null> | null;
  /** The licence's state (step 72b): the header's countdown. */
  licence: ReadonlySignal<LicenceView | null> | null;
  /** licence.js's pages (step 72b): its loading screen, then the Licence page it gives. */
  licencePage: LicenceFileHost | null;
  /** remote.js (step 78a1): its loading screen, then the phone remote's screen it gives. */
  remotePage: RemoteFileHost | null;
  /** startup.js for Settings › "Viewers" (step 81d1): its loading screen, then the page it gives. */
  viewersPage: ViewersHost | null;
}) {
  const { t } = i18n;
  const { binding, home } = live;
  let focus = useFocus(binding);
  // settings.js loading (step 35e), cities.js for the city picker (step 69c2), or licence.js (step 72b), each on its own loading screen: its first moments paint the screen under it, then a spinner or its failure.
  const loading =
    settings !== null && focus.screen === settings.id
      ? settings
      : cities !== null && focus.screen === cities.file.id
        ? cities.file
        : licencePage !== null && focus.screen === licencePage.file.id
          ? licencePage.file
          : remotePage !== null && focus.screen === remotePage.file.id
            ? remotePage.file
            : viewersPage !== null && focus.screen === viewersPage.file.id
              ? viewersPage.file
              : null;
  if (loading !== null) {
    const phase = loading.phase.value;
    if (phase !== 'quiet') return <LoadingScreen phase={phase} i18n={i18n} binding={binding} focus={focus} />;
    focus = loading.under.value ?? focus;
  }
  // The PIN pad (step 38b) over everything, the player's stage included.
  if (parental !== null && focus.screen === PIN_SCREEN) return <PinPadScreen parental={parental} i18n={i18n} binding={binding} focus={focus} />;
  if (focus.screen === NO_PIN_SCREEN) return <NoPinScreen i18n={i18n} binding={binding} focus={focus} canSet={parental !== null && parental.canSetPin} />;
  // The settings, once settings.js is in (step 35e).
  const loaded = settings === null ? null : settings.loaded.value;
  // The player covers the live screen (step 20a), its track menu too (20b), the favourites panel (35c) and settings.js's "Edit channel" (36c): only their own parts paint, over the stage.
  const above = loaded !== null && loaded.over(focus.screen);
  // The list's own favourites panel (step 39b) has the same screens: the live screen paints under it.
  const listPanel = favourites === null ? null : favourites.screen.value;
  const over = above || focus.screen === 'player' || focus.screen === 'tracks' || (listPanel === null && (focus.screen === FAVOURITES_SCREEN || focus.screen === NEW_LIST_SCREEN));
  if (over && player !== null) return <PlayerScreen live={live} player={player} i18n={i18n} ramadan={ramadan} hijri={hijri} over={above && loaded !== null ? <loaded.Over settings={loaded.settings} i18n={i18n} binding={binding} focus={focus} /> : null} />;
  // The settings screens (step 22b2) paint instead of the live screen.
  if (loaded !== null && loaded.screens.indexOf(focus.screen) !== -1) return <loaded.Screen settings={loaded.settings} i18n={i18n} binding={binding} focus={focus} />;
  // The city picker (step 69c2), once cities.js is in, paints instead of the screen it opened over.
  const opened = cities === null ? null : cities.file.loaded.value;
  if (opened !== null && opened.file.screens.indexOf(focus.screen) !== -1) return <opened.file.Picker picker={opened.picker} i18n={i18n} binding={binding} focus={focus} />;
  // The Licence page (step 72b) and the lock card with its exit dialog (step 72c), once licence.js is in, paint instead of the screen under them.
  const licensing = licencePage === null ? null : licencePage.file.loaded.value;
  if (licensing !== null && licensing.screens.indexOf(focus.screen) !== -1) return <licensing.Screen file={licensing} i18n={i18n} binding={binding} focus={focus} />;
  // The phone remote's screen (step 78a1), once remote.js is in, paints instead of the screen under it.
  const remote = remotePage === null ? null : remotePage.file.loaded.value;
  if (remote !== null && remote.screens.indexOf(focus.screen) !== -1) return <remote.Screen companion={remote.companion} i18n={i18n} binding={binding} focus={focus} />;
  // Settings › "Viewers" (step 81d1), once startup.js is in, paints instead of the settings under it.
  const people = viewersPage === null ? null : viewersPage.file.loaded.value;
  if (people !== null && people.screens.indexOf(focus.screen) !== -1) return <people.Screen page={people.page} i18n={i18n} binding={binding} focus={focus} />;
  // The guide (step 23c) paints instead of the live screen, with its programme details (24a) or its cell on air's menu (66c) over it; the player opens over it.
  if (guide !== null && (focus.screen === GUIDE_SCREEN || focus.screen === DETAILS_SCREEN || focus.screen === NOW_SCREEN)) return <GuideScreen guide={guide} i18n={i18n} binding={binding} focus={focus} clock={live.clock.value} listVersion={live.version.value} mapping={loaded === null ? null : loaded.settings.mapping} />;
  // The movies screen (step 26a) paints instead of the live screen.
  if (movies !== null && focus.screen === MOVIES_SCREEN) return <MoviesScreen movies={movies} i18n={i18n} binding={binding} focus={focus} clock={live.clock.value} />;
  // The series screen (step 27a): the movies screen for series.
  if (series !== null && focus.screen === SERIES_SCREEN) return <MoviesScreen movies={series} i18n={i18n} binding={binding} focus={focus} clock={live.clock.value} />;
  // A movie's details (step 26c) paint instead of the movies screen (or a playlist's episode's, instead of the series screen, step 27a); the player opens over them.
  if (details !== null && focus.screen === MOVIE_SCREEN) return <MovieDetailsScreen details={details} i18n={i18n} binding={binding} focus={focus} clock={live.clock.value} />;
  // A show's details (step 27b) paint instead of the series screen.
  if (show !== null && focus.screen === SHOW_SCREEN) return <ShowDetailsScreen details={show} i18n={i18n} binding={binding} focus={focus} clock={live.clock.value} />;
  // The search (step 28a) paints instead of the live screen; the player and the details open over it.
  if (search !== null && focus.screen === SEARCH_SCREEN) return <SearchScreen search={search} i18n={i18n} binding={binding} focus={focus} />;
  // Home (step 28b1) paints instead of the live screen; the details open over it, and a programme's (step 68e2) in it.
  if (shelves !== null && (focus.screen === HOME_SCREEN || focus.screen === HOME_DETAILS)) return <HomeScreen home={shelves} i18n={i18n} binding={binding} focus={focus} clock={live.clock.value} />;
  const status = live.status.value;
  const entries = live.rail.value;
  const shown = live.category.value;
  const entry = entries[shown];
  const selected = live.selected.value;
  // Read here so that the rows render again when chunks or now/next arrive.
  const version = live.version.value;
  // The preview's column (step 67b) while "Preview while browsing" is on (step 67c2); off, the list at its full width with its next column.
  const previewer = live.previews.value ? player : null;
  // "List density" (step 82c2): Compact's one-line rows, more of them.
  const compact = live.density.value === 'compact';
  const logos = live.logos.value;
  const rows = channelRows(live.density.value);
  // "Channel view" (step 82d): the grid's tiles instead of the list's rows.
  const grid = live.view.value === 'grid';
  const retry = useZone(binding, home, 'retry');
  const header = useZone(binding, home, 'header');
  const dialog = focus.screen === 'exit' ? useZone(binding, binding.nav.top, 'buttons') : null;
  const heading = entry === undefined ? null : entryLabel(entry, t);
  const countdown = ramadan === null ? null : ramadan.value;
  const date = hijri === null ? null : hijri.value;
  // The licence's countdown (step 72b) in the meta slot, after Ramadan's and before the Hijri date (`headerSlot`); in its last week
  // before Ramadan's too (step 96h1). Its days count on the time now: the minute tick (which paints the header again) lags it by up
  // to a minute, which reads a day more on day 1.
  const chip = licence === null ? null : licenceChip(licence.value, Date.now());
  const slot = headerSlot(countdown !== null, chip === null ? 'none' : chip.urgent ? 'urgent' : 'chip', date !== null);

  return (
    <main
      class="live"
      data-testid="live"
      data-ready={status === 'loading' ? 'false' : 'true'}
      data-status={status}
      data-pending={live.pending.value}
      data-version={version}
      data-category={shown}
      data-selected={selected ?? ''}
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-pointer={String(focus.pointer)}
      data-dir={focus.dir}
    >
      <header class="live__header">
        <h1 class="live__title">{t('live.title')}</h1>
        {/* Ramadan's countdown (step 69f1) takes the meta line's place while it shows: the rail's chip says the group and its count, and with
            Larger text the header has no room for both. The licence's countdown (step 72b) and the Hijri date (step 69f2) too, in that order. */}
        {slot === 'hijri' && date !== null && (
          <p class="live__meta live__hijri" data-testid="live-hijri" data-date={`${date.year}-${date.month}-${date.day}`}>
            {hijriText(i18n, date)}
          </p>
        )}
        {slot !== 'meta' ? null : (
          <p class="live__meta" data-testid="live-meta">
            {heading !== null && entry !== undefined && (
              <span>
                <span class="live__category" dir={heading.data ? 'auto' : undefined} translate={heading.data ? false : undefined}>
                  {heading.label}
                </span>
                {' · '}
                {entry.source !== undefined && (
                  <span class="live__source" dir="auto" translate={false} data-testid="live-source">
                    {entry.source}
                  </span>
                )}
                {entry.source !== undefined && ' · '}
                <span data-n={entry.count}>{t('live.channels', { n: entry.count })}</span>
              </span>
            )}
          </p>
        )}
        {slot === 'countdown' && countdown !== null && (
          <p class="live__meta live__countdown" data-testid="live-countdown" data-kind={countdown.kind} data-due={countdown.due}>
            {countdownText(i18n, countdown, live.clock.value)}
          </p>
        )}
        {/* "Free trial: 12 days" or "1-year pass: 12 days" (step 96h1, ux-pass T1); the accent colour in the last week. */}
        {slot === 'licence' && chip !== null && (
          <p
            class={chip.urgent ? 'live__meta live__licence live__licence--urgent' : 'live__meta live__licence'}
            data-testid="live-licence"
            data-kind={chip.kind}
            data-days={chip.days}
            data-urgent={chip.urgent ? 'true' : undefined}
          >
            {chip.kind === 'trial' ? t('licence.chip', { n: chip.days }) : t('licence.chipPass', { n: chip.days })}
          </p>
        )}
        <p class="live__clock" data-testid="live-clock">
          {i18n.time(new Date(live.clock.value))}
        </p>
        {/* A kids viewer's header (step 81e2): no "Settings", six buttons at the seven's spacing ("One channel" in Arabic with Larger text needs it). */}
        <div class={live.viewerSwitch ? 'live__end live__end--seven' : 'live__end'}>
          <Button label={t('guide.open')} colourKey="green" {...header.item(HEADER_GUIDE)} testId="live-guide" />
          <Button label={t('movies.open')} {...header.item(HEADER_MOVIES)} testId="live-movies" />
          <Button label={t('series.open')} {...header.item(HEADER_SERIES)} testId="live-series" />
          <Button label={t('home.open')} {...header.item(HEADER_HOME)} testId="live-home" />
          <Button label={t('search.open')} icon={SEARCH_ICON} iconOnly colourKey="blue" {...header.item(HEADER_SEARCH)} testId="live-search" />
          {!live.kids && <Button label={t('settings.open')} icon={SETTINGS_ICON} iconOnly {...header.item(HEADER_SETTINGS)} testId="live-settings" />}
          {live.viewerSwitch && <Button label={t('viewers.switch')} icon={VIEWER_ICON} iconOnly {...header.item(whoAt(live.kids))} testId="live-who" />}
        </div>
      </header>
      {storageFull && (
        <p class="live__storage" role="status" data-testid="live-storage">
          {t('live.storageFull')}
        </p>
      )}

      {status === 'loading' && (
        <div class="live__message">
          <Spinner size="l" label={t('live.loading')} testId="live-spinner" />
        </div>
      )}
      {status === 'empty' && (
        <div class="live__message" data-testid="live-empty">
          <p class="live__text">{t('live.empty')}</p>
        </div>
      )}
      {status === 'failed' && (
        <div class="live__message" data-testid="live-failed">
          <p class="live__text">{t('live.failed')}</p>
          <Button label={t('live.retry')} variant="primary" {...retry.item(0)} testId="live-retry" />
        </div>
      )}
      {status === 'ready' && (
        <div class="live__body">
          <VirtualList
            binding={binding}
            screen={home}
            zone="rail"
            itemSize={LAYOUT.railHeight}
            gap={LIVE.railGap}
            class="live__rail"
            testId="rail"
            renderItem={(i, item) => {
              const at = entries[i];
              if (at === undefined) return null;
              const { label, data } = entryLabel(at, t);
              return <Chip label={label} data={data} source={at.source} icon={railIcon(at)} selected={i === shown} count={at.kind === 'locked' ? undefined : i18n.number(at.count)} {...item} testId={`chip-${i}`} />;
            }}
          />
          {grid ? (
            // "Channel view: Grid" (step 82d): the zone is a grid of `channelShape`'s columns and rows.
            <VirtualGrid
              binding={binding}
              screen={home}
              zone="channels"
              itemWidth={LAYOUT.tileWidth}
              itemHeight={LAYOUT.tileHeight}
              columnGap={GRID_GAP}
              rowGap={GRID_GAP}
              class="live__channels live__grid"
              testId="channels"
              renderItem={(i, item) => <ChannelTile live={live} index={i} row={live.row(i)} item={item} />}
            />
          ) : (
            <VirtualList
              binding={binding}
              screen={home}
              zone="channels"
              itemSize={rows.size}
              gap={rows.gap}
              class={`live__channels${compact ? ' live__channels--compact' : ''}${logos === 'off' ? '' : ' live__channels--logos'}`}
              testId="channels"
              renderItem={(i, item) => <ChannelRow live={live} i18n={i18n} index={i} row={live.row(i)} item={item} narrow={previewer !== null} compact={compact} logos={logos} />}
            />
          )}
          {previewer !== null && <PreviewColumn live={live} i18n={i18n} player={previewer} at={live.home.position('channels').index} />}
        </div>
      )}

      {favourites !== null && listPanel !== null && <FavouritePanel menu={favourites} lists={live.lists.value} i18n={i18n} screen={listPanel} binding={binding} solid />}
      {favourites !== null && focus.screen === NEW_LIST_SCREEN && <NewListForm i18n={i18n} menu={favourites} binding={binding} />}
      {dialog !== null && (
        <Dialog title={t('exit.title')} message={t('exit.message')} testId="exit-dialog">
          <Button label={t('exit.stay')} {...dialog.item(0)} testId="dialog-0" />
          <Button label={t('exit.confirm')} {...dialog.item(1)} testId="dialog-1" />
        </Dialog>
      )}
    </main>
  );
}

interface Props {
  readonly platform: Platform;
  readonly live: Live;
  /** The language picked in onboarding (`null`: the TV's). */
  readonly language: Language | null;
  /** The player OK on a channel opens (step 20a; `null`: the row is only marked). */
  readonly player?: Player | null;
  /**
   * The settings the header's button opens (step 22b2; `null`: none paint), from settings.js, which
   * loads the first time they open (step 35e).
   */
  readonly settings?: LazyFile<LoadedSettings> | null;
  /** The city picker (step 69c2; `null`: none paints), from cities.js, which loads the first time it opens. */
  readonly cities?: CityPickerHost | null;
  /** The guide the header's "Guide" opens (step 23c; `null`: none paints). */
  readonly guide?: Guide | null;
  /** The movies screen the header's "Movies" opens (step 26a; `null`: none paints). */
  readonly movies?: Movies | null;
  /** The series screen the header's "Series" opens (step 27a; `null`: none paints). */
  readonly series?: Movies | null;
  /** A movie's details, opened from the movies screen (step 26c; `null`: none paint). */
  readonly details?: MovieDetails | null;
  /** A show's details, opened from the series screen (step 27b; `null`: none paint). */
  readonly show?: ShowDetails | null;
  /** The search the header's "Search" opens (step 28a; `null`: none paints). */
  readonly search?: Search | null;
  /** Home, which the header's "Home" opens (step 28b1; `null`: none paints). */
  readonly home?: Home | null;
  /** Parental control (step 38b; `null`: no PIN pad paints). */
  readonly parental?: Parental | null;
  /** The red key's favourites panel over the list (step 39b; `null`: none paints). */
  readonly favourites?: FavouriteMenu | null;
  /** Lablo's storage on the TV is full (step 39s1): a line under the header says so. */
  readonly storageFull?: ReadonlySignal<boolean>;
  /** Ramadan's Iftar or Suhoor countdown (step 69f1; `null`: none), beside the clock in the header and the info bar. */
  readonly ramadan?: ReadonlySignal<RamadanCountdown | null> | null;
  /** The Hijri date (step 69f2; `null`: none), beside the clock in the header and the info bar. */
  readonly hijri?: ReadonlySignal<HijriDate | null> | null;
  /** The licence's state (step 72b; `null`: none): the header's countdown. */
  readonly licence?: ReadonlySignal<LicenceView | null> | null;
  /** licence.js's pages (step 72b; `null`: none paint), loaded the first time Settings › "Licence" or the lock card (step 72c) opens. */
  readonly licencePage?: LicenceFileHost | null;
  /** remote.js (step 78a1): the phone remote's screen. */
  readonly remotePage?: RemoteFileHost | null;
  /** startup.js's Settings › "Viewers" (step 81d1). */
  readonly viewersPage?: ViewersHost | null;
  /** The page's language is in (`<html lang>` set): at the start, and after each switch (step 79b3b: the helper listener's language). */
  readonly onLanguage?: () => void;
  /** Each remote key this screen hears (step 96i4: the key strip hides). */
  readonly onKey?: () => void;
}

/**
 * The live screen in the language picked in onboarding, in the TV's region (the formats keep
 * the region's), or the TV's own when none was picked. Settings › "Language" (RELAY step 38d2)
 * paints it again with another `language`: the page, the focus engine's direction and every
 * screen's words switch in place, the remote's keys untouched. The language's catalog loads
 * first (step 61d: ar.js): the spinner, or on a switch the old language, stays meanwhile; a file
 * that fails gives English in the region.
 */
export function LiveApp({ platform, live, language, player = null, settings = null, cities = null, guide = null, movies = null, series = null, details = null, show = null, search = null, home = null, parental = null, favourites = null, storageFull, ramadan = null, hijri = null, licence = null, licencePage = null, remotePage = null, viewersPage = null, onLanguage, onKey }: Props) {
  const i18n = useSignal<AppI18n | null>(null);
  useEffect(() => {
    let closed = false;
    const start = (tag: string, country: string | null): void => {
      if (closed) return;
      const locale = pickedLocale(resolveLocale(tag, { country }), language, country);
      void loadLanguage(locale.language).then(() => {
        if (closed) return;
        const shown = appI18n(locale);
        live.nav.setDir(shown.locale.dir);
        document.documentElement.lang = shown.locale.tag;
        document.documentElement.dir = shown.locale.dir;
        i18n.value = shown;
        onLanguage?.();
      });
    };
    platform.info().then(
      (info) => start(info.locale, info.country),
      () => start('en-US', null),
    );
    return () => {
      // An older answer, for the language before a switch, is dropped.
      closed = true;
    };
  }, [platform, live, language]);
  // The remote's keys, apart from the language: a switch keeps them connected. Each key is told to
  // the refresh schedule (it pauses), to the player ("Still watching?" counts from it, step 39c) and
  // to `onKey` (the key strip, step 96i4).
  useEffect(
    () =>
      connectRemote({
        platform,
        nav: live.nav,
        target: window,
        onIntent: () => {
          live.activity();
          if (player !== null) player.activity();
          onKey?.();
        },
      }),
    [platform, live, player, onKey],
  );

  if (i18n.value === null) {
    return (
      <main class="live is-loading" data-testid="live" data-ready="false">
        <Spinner size="l" />
      </main>
    );
  }
  return <LiveScreen live={live} i18n={i18n.value} player={player} settings={settings} cities={cities} guide={guide} movies={movies} series={series} details={details} show={show} search={search} shelves={home} parental={parental} favourites={favourites} storageFull={storageFull?.value === true} ramadan={ramadan} hijri={hijri} licence={licence} licencePage={licencePage} remotePage={remotePage} viewersPage={viewersPage} />;
}
