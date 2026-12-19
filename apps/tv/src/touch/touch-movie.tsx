import { useEffect } from 'preact/hooks';
import { providerUrl } from '@lablo/core';
import { Spinner } from '@lablo/ui';
import { TouchButton } from '@lablo/ui/touch';
import type { AppI18n } from '../i18n';
import type { MovieAction, MovieDetails } from '../movies/movie-details';
import { MOVIE_ACTIONS, MOVIE_SCREEN, movieFacts } from '../movies/movie-details';
import { actionLabel, factsLine } from '../movies/MovieDetailsScreen';
import { TOUCH_ICONS } from './touch-icons';

/**
 * A movie's details on a phone (RELAY step 103f3): the TV's details screen (`MovieDetailsScreen`)
 * drawn for touch over it, the TV's hidden under it (`html[data-touch-movie]`, ./touch-app.css) with
 * its zone and ids. Back at the top, then the page scrolling: the poster, the title, the category,
 * the year, length and rating, the genre, the plot, the director and the cast, then the TV's
 * buttons one under the other ("Resume from 12:34" and "Start over", or "Play"). A tap is the
 * remote's OK on the TV's button (`Screen.click` on `MOVIE_ACTIONS`), Back too ("Back" is the
 * TV's last button), so the details' own `onSelect` plays, resumes and closes.
 */

/** `<html>`'s attribute while the touch details show: the TV's details screen hides under it. */
export const TOUCH_MOVIE_ATTR = 'data-touch-movie';

/** Whether the touch details draw: a movie's details on top. */
export function touchMovieShown(screen: string, open: boolean): boolean {
  return open && screen === MOVIE_SCREEN;
}

/** The buttons the page draws, each with its place among the TV's: all but "Back" (the arrow at the top). */
export function touchMovieButtons(actions: readonly MovieAction[]): { readonly action: MovieAction; readonly index: number }[] {
  const out: { action: MovieAction; index: number }[] = [];
  actions.forEach((action, index) => {
    if (action !== 'back') out.push({ action, index });
  });
  return out;
}

/** Marks `<html>` while the touch details show. */
function useShownMark(): void {
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute(TOUCH_MOVIE_ATTR, 'on');
    return () => root.removeAttribute(TOUCH_MOVIE_ATTR);
  }, []);
}

export interface TouchMovieProps {
  readonly details: MovieDetails;
  readonly i18n: AppI18n;
}

/** The details page: Back, the poster and the facts, the buttons. */
export function TouchMovie({ details, i18n }: TouchMovieProps) {
  useShownMark();
  const { t } = i18n;
  const shown = details.shown.value;
  const screen = details.screen.value;
  const point = details.point.value;
  const actions = details.actions.value;
  if (shown === null || screen === null) return null;
  const facts = movieFacts(shown.item, shown.info);
  const line = factsLine(i18n, facts);
  const poster = facts.poster !== null && !details.posterFailed.value ? facts.poster : null;
  const back = actions.indexOf('back');
  return (
    <section class="tk-movie" data-testid="touch-movie" data-status={shown.status} data-key={shown.item.key} data-resume={point === null ? '' : point.positionMs}>
      <header class="tk-movie__header">
        <TouchButton label={t('movie.back')} icon={TOUCH_ICONS.back} iconOnly testId="touch-movie-back" onPress={() => screen.click(MOVIE_ACTIONS, back)} />
      </header>
      <div class="tk-movie__body" data-testid="touch-movie-body">
        <div class="tk-movie__poster" data-testid="touch-movie-poster">
          <span class="tk-home__art tk-home__art--poster">
            {poster !== null ? (
              <img class="tk-home__image" src={providerUrl(poster)} alt="" onError={() => details.failPoster()} />
            ) : (
              <span class="tk-home__art-name tk-home__name" dir="auto" translate={false}>
                {facts.title}
              </span>
            )}
          </span>
        </div>
        <h1 class="tk-movie__title" dir="auto" translate={false} data-testid="touch-movie-title">
          {facts.title}
        </h1>
        {facts.group !== '' && (
          <p class="tk-movie__muted" dir="auto" translate={false} data-testid="touch-movie-group">
            {facts.group}
          </p>
        )}
        {line.length > 0 && (
          <p class="tk-movie__muted" data-testid="touch-movie-facts">
            {line.join(' · ')}
          </p>
        )}
        {facts.genre !== '' && (
          <p class="tk-movie__muted" dir="auto" translate={false} data-testid="touch-movie-genre">
            {facts.genre}
          </p>
        )}
        <div class="tk-movie__buttons" data-testid="touch-movie-buttons">
          {touchMovieButtons(actions).map(({ action, index }) => (
            <TouchButton
              key={action}
              label={actionLabel(i18n, action, point)}
              variant={index === 0 ? 'primary' : 'secondary'}
              testId={`touch-movie-${action}`}
              onPress={() => screen.click(MOVIE_ACTIONS, index)}
            />
          ))}
        </div>
        {shown.status === 'reading' && (
          <div class="tk-movie__wait">
            <Spinner size="m" label={t('movie.reading')} testId="touch-movie-spinner" />
          </div>
        )}
        {shown.status === 'failed' && (
          <p class="tk-movie__muted" data-testid="touch-movie-failed">
            {t('movie.failed')}
          </p>
        )}
        {facts.plot !== '' && (
          <p class="tk-movie__plot" dir="auto" translate={false} data-testid="touch-movie-plot">
            {facts.plot}
          </p>
        )}
        {facts.director !== '' && (
          <p class="tk-movie__muted" data-testid="touch-movie-director">
            {t('movie.director', { name: facts.director })}
          </p>
        )}
        {facts.cast !== '' && (
          <p class="tk-movie__muted" data-testid="touch-movie-cast">
            {t('movie.cast', { names: facts.cast })}
          </p>
        )}
      </div>
    </section>
  );
}
