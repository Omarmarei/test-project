import type { Page } from '@playwright/test';

/**
 * What a source's loading screen showed (S9, step 96g3), on onboarding, Settings' add screen and
 * the pair page: each phase in order, how the list and guide phases looked, and the most
 * programmes the guide's status counted.
 */

/** The test ids of one loading screen's status line, bar and "Big lists can take a minute." line. */
export interface LoadIds {
  readonly status: string;
  readonly bar: string;
  readonly slow: string;
}

export const ONBOARDING_LOAD: LoadIds = { status: 'load-status', bar: 'load-progress', slow: 'load-slow' };
export const SETTINGS_LOAD: LoadIds = { status: 'source-add-status', bar: 'source-add-progress', slow: 'source-add-slow' };
export const PAIR_LOAD: LoadIds = { status: 'pair-load', bar: 'pair-progress', slow: 'pair-slow' };

export interface LoadSeen {
  /** Each phase in the order shown (`checking`, `download`, `saving`, `guide`). */
  readonly phases: string[];
  /**
   * `<phase>:moving` (an indeterminate bar), `<phase>:filled` (a share > 0), `<phase>:empty`,
   * and `<phase>:slow` when the line shows; for the `download` and `guide` phases only.
   */
  readonly looks: string[];
  /** The most programmes the guide's status counted, and its words then. */
  readonly kept: { readonly n: number; readonly text: string };
}

/** Starts recording; call it before the key that starts the load. */
export async function recordLoad(page: Page, ids: LoadIds): Promise<void> {
  await page.evaluate((ids) => {
    const seen: LoadSeen = { phases: [], looks: [], kept: { n: 0, text: '' } };
    (window as unknown as { loadSeen: LoadSeen }).loadSeen = seen;
    const note = (look: string): void => {
      if (!seen.looks.includes(look)) seen.looks.push(look);
    };
    new MutationObserver(() => {
      const status = document.querySelector(`[data-testid="${ids.status}"]`);
      const phase = status?.getAttribute('data-phase');
      if (phase && seen.phases[seen.phases.length - 1] !== phase) seen.phases.push(phase);
      if (phase !== 'download' && phase !== 'guide') return;
      const bar = document.querySelector(`[data-testid="${ids.bar}"]`);
      const fill = bar?.querySelector<HTMLElement>('.z-progress__fill');
      if (bar?.classList.contains('is-indeterminate') === true) note(`${phase}:moving`);
      else note(`${phase}:${parseFloat(fill?.style.width ?? '') > 0 ? 'filled' : 'empty'}`);
      if (document.querySelector(`[data-testid="${ids.slow}"]`) !== null) note(`${phase}:slow`);
      const kept = Number(status?.getAttribute('data-kept') ?? 0);
      if (phase === 'guide' && kept > seen.kept.n) (seen as { kept: LoadSeen['kept'] }).kept = { n: kept, text: status?.textContent ?? '' };
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-phase', 'data-kept', 'class', 'style'] });
  }, ids);
}

export function loadSeen(page: Page): Promise<LoadSeen> {
  return page.evaluate(() => (window as unknown as { loadSeen: LoadSeen }).loadSeen);
}
