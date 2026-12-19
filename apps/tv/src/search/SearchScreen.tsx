import type { ContentKind } from '@lablo/core';
import type { Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { Chip, ListRow, Spinner, TextField, Tile, VirtualGrid, VirtualList, useZone } from '@lablo/ui';
import type { AppI18n, MessageKey } from '../i18n';
import { episodeLabel } from '../movies/movies-state';
import type { Search, SearchCategoryOnShow, SearchFilter } from './search-state';
import { SEARCH, SEARCH_FIELD, SEARCH_FIELD_ID, SEARCH_FILTERS, SEARCH_FILTER_ORDER, SEARCH_RECENT, SEARCH_RESULTS, SEARCH_SCOPE, rowsShown, tileSize } from './search-state';
import './search.css';

/**
 * The search screen (RELAY step 28a; tiles and the kind filter, step 92d), painted instead of the
 * live screen while it is on top of the live navigator: the header with the count found, the
 * search field with the filter buttons at its end, then the results as tiles: with "All", a row
 * per kind (Channels, Movies, Series), each titled with its count; with a kind, its grid. A
 * channel shows its logo, a movie or a show its poster; until the image is drawn, the name on the
 * tile's background. Names are data (`dir=auto`, `translate=false`). Opened on a screen's
 * category (step 92e), a line between the field and the results names it ("In Action"; the name
 * is isolated by the catalog's argument), with one button, "Search everything". While nothing is
 * typed, the viewer's recent searches (step 96p3) take the results' place: "Recent searches", a
 * row each (as typed: `dir=auto`, `translate=false`), then "Clear recent searches".
 */

const FILTER_WORDS: Readonly<Record<SearchFilter, MessageKey>> = {
  all: 'search.filterAll',
  live: 'search.filterLive',
  movie: 'search.filterMovies',
  series: 'search.filterSeries',
};

const ROW_WORDS: Readonly<Record<ContentKind, MessageKey>> = { live: 'search.rowLive', movie: 'search.rowMovies', series: 'search.rowSeries' };

/** A group the playlist didn't name, as its screen's rail calls it (step 92e). */
const NO_GROUP: Readonly<Record<ContentKind, MessageKey>> = { live: 'live.noGroup', movie: 'movies.noGroup', series: 'series.noGroup' };

/** The category's line (step 92e): "In Action", its name isolated by the catalog's argument. */
export function scopeText(i18n: AppI18n, scope: SearchCategoryOnShow, filter: SearchFilter): string {
  // (The filter is the category's kind: another one dropped it.)
  const name = scope.name !== '' ? scope.name : i18n.t(NO_GROUP[filter === 'all' ? 'live' : filter]);
  return i18n.t('search.inCategory', { name });
}

/** The line under the field: what to type, or why nothing is listed. */
export function searchHint(i18n: AppI18n, search: Pick<Search, 'status' | 'count'>): string {
  return search.status.value === 'ready' && search.count.value === 0 ? i18n.t('search.none') : i18n.t('search.hint');
}

/** The header's count: every match, or the best listed of them all. */
export function countText(i18n: AppI18n, search: Pick<Search, 'count' | 'total'>): string {
  const listed = search.count.value;
  const total = search.total.value;
  return listed < total ? i18n.t('search.more', { n: listed, total }) : i18n.t('search.count', { n: total });
}

/**
 * Tile `index` of kind `kind`: a channel's logo over its name and the programme on now, its number
 * in the badge corner, as the live grid's (step 96p2, W7; a short last word such as "HD" kept when
 * the name is cut); or a poster (a playlist's episode: its "S01 E01" under the name, never cut).
 */
export function SearchTile({ search, kind, index, item }: { search: Search; kind: ContentKind; index: number; item: ItemBinding }) {
  const found = search.item(kind, index);
  const image = search.image(kind, index);
  const onImageLoad = image === undefined ? undefined : () => search.imageLoaded(image);
  const onImageError = image === undefined ? undefined : () => search.imageFailed(image);
  const testId = `result-${kind}-${index}`;
  if (kind === 'live') {
    const number = search.number(index);
    return (
      <Tile
        class="search__channel"
        title={found === null ? '' : found.name}
        keepEnd
        subtitle={search.onNow(index)}
        providerSubtitle
        badge={number === null ? undefined : <span class="search__number">{number}</span>}
        image={image}
        onImageLoad={onImageLoad}
        onImageError={onImageError}
        {...item}
        testId={testId}
      />
    );
  }
  const label = found === null ? null : episodeLabel(found.name);
  return (
    <Tile
      poster
      title={label === null ? '' : label.title}
      subtitle={label === null || label.mark === null ? undefined : label.mark}
      image={image}
      onImageLoad={onImageLoad}
      onImageError={onImageError}
      {...item}
      testId={testId}
    />
  );
}

interface Props {
  readonly search: Search;
  readonly i18n: AppI18n;
  readonly binding: FocusBinding;
  readonly focus: Focus;
}

export function SearchScreen({ search, i18n, binding, focus }: Props) {
  const { t } = i18n;
  const screen = search.screen.value;
  if (screen === null) return null;
  const field = useZone(binding, screen, SEARCH_FIELD);
  const filters = useZone(binding, screen, SEARCH_FILTERS);
  const scoped = useZone(binding, screen, SEARCH_SCOPE);
  const recentRows = useZone(binding, screen, SEARCH_RECENT);
  const recent = search.recent.value;
  const scope = search.scope.value;
  const status = search.status.value;
  const count = search.count.value;
  const query = search.query.value;
  const filter = search.filter.value;
  const layout = search.layout.value;
  const rows = search.rows.value;
  const top = search.top.value;
  // (Read so that new tiles and images draw the screen again: they come from `item()` and `image()`.)
  const drawn = search.drawn.value;
  return (
    <main
      class="search"
      data-testid="search-screen"
      data-ready="true"
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-status={status}
      data-answered={search.answered.value}
      data-filter={filter}
      data-scoped={String(scope !== null)}
      data-layout={layout}
      data-rows={rows.join(' ')}
      data-top={top}
      data-count={count}
      data-total={search.total.value}
      data-drawn={drawn}
      data-pending={search.pending.value}
      data-recent={recent.length}
      data-editing={search.editor.editing.value ?? ''}
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-pointer={String(focus.pointer)}
      data-dir={focus.dir}
    >
      <header class="search__header">
        <h1 class="search__title">{t('search.title')}</h1>
        {status === 'searching' && <Spinner size="s" testId="search-spinner" />}
        {status === 'ready' && (
          <span class="search__count" data-testid="search-count" data-n={search.total.value}>
            {countText(i18n, search)}
          </span>
        )}
      </header>
      <div class="search__bar">
        <div class="search__field">
          <TextField
            id={SEARCH_FIELD_ID}
            label={t('search.field')}
            value={query}
            hint={searchHint(i18n, search)}
            error={status === 'failed' ? t('search.failed') : null}
            onValue={(value) => search.setQuery(value)}
            edit={search.editor.field(SEARCH_FIELD_ID)}
            {...field.item(0)}
            testId="search-field"
          />
        </div>
        <div class="search__filters" role="tablist" data-testid="search-filters">
          {SEARCH_FILTER_ORDER.map((at, i) => (
            <Chip key={at} label={t(FILTER_WORDS[at])} selected={at === filter} {...filters.item(i)} testId={`search-filter-${at}`} />
          ))}
        </div>
      </div>
      {scope !== null && (
        <div class="search__scope" data-testid="search-scope">
          <span class="search__scope-name" data-testid="search-scope-name">
            {scopeText(i18n, scope, filter)}
          </span>
          <Chip label={t('search.everything')} {...scoped.item(0)} testId="search-everything" />
        </div>
      )}
      {recent.length > 0 && (
        <section class="search__recent" data-testid="search-recent">
          <h2 class="search__shelf-title">{t('search.recent')}</h2>
          {recent.map((text, i) => (
            <ListRow key={`${i} ${text}`} name={text} {...recentRows.item(i)} testId={`search-recent-${i}`} />
          ))}
          <ListRow key="clear" name={t('search.recentClear')} {...recentRows.item(recent.length)} testId="search-recent-clear" />
        </section>
      )}
      {count > 0 && layout === 'all' && (
        <div class="search__body">
          {rows.slice(top, top + rowsShown(search.drawnOn.value)).map((kind) => (
            <section key={kind} class={`search__shelf search__shelf--${kind}`} data-testid={`search-row-${kind}`}>
              <h2 class="search__shelf-title">
                <span class="search__shelf-name">{t(ROW_WORDS[kind])}</span>
                <span class="search__shelf-count" data-testid={`search-row-${kind}-count`} data-n={search.matched(kind)}>
                  {i18n.number(search.matched(kind))}
                </span>
              </h2>
              <VirtualList
                binding={binding}
                screen={screen}
                zone={kind}
                itemSize={tileSize(kind).width}
                gap={SEARCH.tileGap}
                class={`search__tiles search__tiles--${kind}`}
                testId={`search-${kind}`}
                renderItem={(i, item) => <SearchTile search={search} kind={kind} index={i} item={item} />}
              />
            </section>
          ))}
        </div>
      )}
      {count > 0 && layout !== 'all' && (
        <VirtualGrid
          binding={binding}
          screen={screen}
          zone={SEARCH_RESULTS}
          itemWidth={tileSize(layout).width}
          itemHeight={tileSize(layout).height}
          columnGap={SEARCH.tileGap}
          rowGap={SEARCH.tileGap}
          class={`search__grid search__grid--${layout}`}
          testId="search-results"
          renderItem={(i, item) => <SearchTile search={search} kind={layout} index={i} item={item} />}
        />
      )}
    </main>
  );
}
