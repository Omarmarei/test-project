import { describe, expect, it } from 'vitest';
import { PLAY_ACTIONS, RESUME_ACTIONS } from '../movies/movie-details';
import { touchMovieButtons, touchMovieShown } from './touch-movie';

describe("the touch movie's details (step 103f3)", () => {
  it('draws over a movie’s details only, while they are open', () => {
    expect(touchMovieShown('movie', true)).toBe(true);
    expect(touchMovieShown('movie', false)).toBe(false);
    expect(touchMovieShown('movies', true)).toBe(false);
    expect(touchMovieShown('show', true)).toBe(false);
    expect(touchMovieShown('player', true)).toBe(false);
  });

  it('draws the TV’s buttons but Back, each with its place among them', () => {
    expect(touchMovieButtons(PLAY_ACTIONS)).toEqual([{ action: 'play', index: 0 }]);
    expect(touchMovieButtons(RESUME_ACTIONS)).toEqual([
      { action: 'resume', index: 0 },
      { action: 'play', index: 1 },
    ]);
    // Back anywhere in the row leaves the others' places as the TV's.
    expect(touchMovieButtons(['back', 'play'])).toEqual([{ action: 'play', index: 1 }]);
  });
});
