import type { Focus, FocusBinding } from '@lablo/ui';
import { Button, LAYOUT, Spinner, Tile, VirtualList, useZone } from '@lablo/ui';
import { ProgrammeDialog } from '../guide/ProgrammeDialog';
import type { AppI18n, MessageKey } from '../i18n';
import { episodeLabel } from '../movies/movies-state';
import { localDay } from '../reminders/local-day';
import type { Home, ShelfId } from './home-state';
import { HeaderButtons } from '../live/HeaderButtons';
import { HOME, HOME_COMING, HOME_HEADER, HOME_MORE, HOME_RETRY, HOME_SHELVES, landscapeShelf } from './home-state';
import { MORE_ICONS } from './more-icons';
import type { MoreTile } from './home-more';
import './home.css';

const MINUTE_MS = 60_000;

/** Each shelf's title. */
export const SHELF_TITLES: Readonly<Record<ShelfId, MessageKey>> = {
  coming: 'home.coming',
  continue: 'continue.title',
  channels: 'home.channels',
  movies: 'home.movies',
  series: 'home.series',
  more: 'home.more',
};

/** Each tile's words in "Get more from Lablo" (step 96q1). */
export const MORE_TEXT: Readonly<Record<MoreTile, MessageKey>> = {
  follow: 'home.moreFollow',
  prayer: 'home.morePrayer',
  phone: 'home.morePhone',
  viewers: 'home.moreViewers',
  hide: 'home.moreHide',
};

/**
 * When a programme of "Coming up for you" (step 68e2) starts, as its tile says it at `at` (ms):
 * "On now" once it has started, else "Today" or the weekday (its short name: the tile is narrow;
 * a reminder is at most the guide's 7 days ahead) and its time. Our words only: never cut ("Today" is
 * the tile's own word, French's short "Auj.", step 84f).
 */
export function comingWhen(i18n: AppI18n, start: number, at: number): string {
  const ms = start * MINUTE_MS;
  if (ms <= at) return i18n.t('reminder.onNow');
  const date = new Date(ms);
  const day = localDay(ms) === localDay(at) ? i18n.t('home.today') : i18n.weekday(date, 'short');
  return `${day} ${i18n.time(date)}`;
}

interface Props {
  readonly home: Home;
  readonly i18n: AppI18n;
  readonly binding: FocusBinding;
  readonly focus: Focus;
  /** The live screen's clock at its last minute tick (ms): the header's time. */
  readonly clock: number;
}

/**
 * Home (RELAY step 28b1), painted instead of the live screen while it is on top of the live
 * navigator: a header with the title, the clock and the live header's buttons (step 96p1,
 * `HeaderButtons`: "Live TV" where "Home" sits), then the shelves in view (`HOME_SHELVES` from
 * `home.top`), each its title over a row of poster tiles (`VirtualList`, the tiles in view only).
 * A tile draws its poster when `home.poster` gives one, else its title on the tile's background,
 * and its bar when the item was left part way. "Recent channels" (step 28b2) is a row of
 * landscape channel tiles: the logo whole over the name, else the name. Names are the provider's
 * data (`Tile`: `dir="auto"`, `translate=false`). "Coming up for you" (step 68e2) has channel tiles
 * too: the channel's logo whole (else its name at the top), over the programme's title and when it
 * starts (`comingWhen`, at the clock's minute); its details open over Home (`ProgrammeDialog`), and
 * a line beside its title says where its programmes come from (step 96q1). "Get more from Lablo"
 * (step 96q1) has landscape tiles with an icon over our own words, two lines at most; alone, the
 * empty screen's line stands above it.
 */
export function HomeScreen({ home, i18n, binding, focus, clock }: Props) {
  const { t } = i18n;
  const screen = home.screen.value;
  if (screen === null) return null;
  const status = home.status.value;
  const shelves = home.shelves.value;
  const top = home.top.value;
  // Read here so the tiles draw again when the shelves or the posters change.
  const version = home.version.value;
  const retry = useZone(binding, screen, HOME_RETRY);
  const buttons = useZone(binding, screen, HOME_HEADER);
  const header = home.header;
  const inView = shelves.slice(top, top + HOME_SHELVES);

  return (
    <main
      class="home"
      data-testid="home-screen"
      data-ready={status === 'loading' ? 'false' : 'true'}
      data-status={status}
      data-pending={home.pending.value}
      data-version={version}
      data-shelves={shelves.join(' ')}
      data-top={top}
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-pointer={String(focus.pointer)}
      data-dir={focus.dir}
    >
      <header class="home__header">
        <h1 class="home__title">{t('home.title')}</h1>
        <p class="home__clock" data-testid="home-clock">
          {i18n.time(new Date(clock))}
        </p>
        {/* The live header's buttons (step 96p1), "Live TV" where "Home" sits. */}
        {header !== null && <HeaderButtons i18n={i18n} zone={buttons} kids={header.kids} viewerSwitch={header.viewerSwitch} viewer={header.viewer} on="home" />}
      </header>

      {status === 'loading' && (
        <div class="home__message">
          <Spinner size="l" label={t('home.loading')} testId="home-spinner" />
        </div>
      )}
      {status === 'empty' && (
        <div class="home__message" data-testid="home-empty">
          <p class="home__text">{t('home.empty')}</p>
        </div>
      )}
      {status === 'failed' && (
        <div class="home__message" data-testid="home-failed">
          <p class="home__text">{t('home.failed')}</p>
          <Button label={t('live.retry')} variant="primary" {...retry.item(0)} testId="home-retry" />
        </div>
      )}
      {status === 'ready' && (
        <div class="home__body">
          {shelves[0] === HOME_MORE && (
            <p class="home__text home__text--above" data-testid="home-empty">
              {t('home.empty')}
            </p>
          )}
          {inView.map((shelf) => {
            const channels = landscapeShelf(shelf);
            const title = <h2 class="home__shelf-title">{t(SHELF_TITLES[shelf])}</h2>;
            return (
              <section key={shelf} class={channels ? 'home__shelf home__shelf--channels' : 'home__shelf'} data-testid={`home-shelf-${shelf}`}>
                {shelf === HOME_COMING ? (
                  <div class="home__shelf-head">
                    {title}
                    <p class="home__shelf-note" data-testid="home-coming-note">
                      {t('home.comingLine')}
                    </p>
                  </div>
                ) : (
                  title
                )}
                <VirtualList
                  binding={binding}
                  screen={screen}
                  zone={shelf}
                  itemSize={channels ? LAYOUT.tileWidth : LAYOUT.posterWidth}
                  gap={HOME.tileGap}
                  class={channels ? 'home__tiles home__tiles--channels' : 'home__tiles'}
                  testId={`home-${shelf}`}
                  renderItem={(i, item) => {
                    if (shelf === HOME_MORE) {
                      const tile = home.invite(i);
                      if (tile === null) return null;
                      return <Tile ours class="home__more" title={t(MORE_TEXT[tile])} badge={MORE_ICONS[tile]} {...item} testId={`home-more-${tile}`} />;
                    }
                    const found = home.item(shelf, i);
                    const poster = home.poster(shelf, i);
                    if (shelf === HOME_COMING) {
                      const programme = home.programme(i);
                      return (
                        <Tile
                          class="home__programme"
                          title={programme === null ? '' : programme.title === '' ? t('reminders.untitled') : programme.title}
                          subtitle={programme === null ? undefined : comingWhen(i18n, programme.start, clock)}
                          image={poster}
                          badge={
                            // The channel's name until its logo shows (none, not asked yet, or failed).
                            poster === undefined && found !== null ? (
                              <span class="home__programme-channel" dir="auto" translate={false}>
                                {found.name}
                              </span>
                            ) : undefined
                          }
                          onImageLoad={poster === undefined ? undefined : () => home.posterLoaded(poster)}
                          onImageError={poster === undefined ? undefined : () => home.posterFailed(poster)}
                          {...item}
                          testId={`home-${shelf}-${i}`}
                        />
                      );
                    }
                    if (channels) {
                      return (
                        <Tile
                          class="home__channel"
                          title={found === null ? '' : found.name}
                          image={poster}
                          onImageLoad={poster === undefined ? undefined : () => home.posterLoaded(poster)}
                          onImageError={poster === undefined ? undefined : () => home.posterFailed(poster)}
                          {...item}
                          testId={`home-${shelf}-${i}`}
                        />
                      );
                    }
                    // A name that ends in "S01 E01" (a playlist's episode): the mark under the name, never cut.
                    const label = found === null ? null : episodeLabel(found.name);
                    return (
                      <Tile
                        poster
                        title={label === null ? '' : label.title}
                        subtitle={label === null || label.mark === null ? undefined : label.mark}
                        image={poster}
                        progress={home.progress(shelf, i)}
                        onImageLoad={poster === undefined ? undefined : () => home.posterLoaded(poster)}
                        onImageError={poster === undefined ? undefined : () => home.posterFailed(poster)}
                        {...item}
                        testId={`home-${shelf}-${i}`}
                      />
                    );
                  }}
                />
              </section>
            );
          })}
        </div>
      )}
      {/* A programme's details over Home (step 68e2). */}
      {home.details !== null && <ProgrammeDialog details={home.details} i18n={i18n} binding={binding} />}
    </main>
  );
}
