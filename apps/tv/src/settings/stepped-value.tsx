import type { ItemBinding } from '@lablo/ui';
import type { ValueEnds } from './player-settings';

/**
 * A row's value with its cue (RELAY step 96s, ux-pass G3): while the row is focused, a chevron on
 * each side says LEFT and RIGHT step the value, and the one towards an end is dimmed (`is-end`).
 * `ends` is null for a value they don't step (a prayer's time, a switch that is busy): no chevrons,
 * their room kept, so a page's values line up and stay still as the focus moves. The chevrons are
 * drawn in CSS, outside the value's own text. Called, not a component, so VNode tests see it.
 */
export function steppedValue(text: string, testId: string, ends: ValueEnds | null, item: ItemBinding) {
  const cue = item.state === 'focused' ? ends : null;
  return (
    <span class="settings__choice">
      {cue !== null && <span class={cue.first ? 'settings__step settings__step--back is-end' : 'settings__step settings__step--back'} data-testid={`${testId}-back`} />}
      <span class="settings__value" data-testid={testId}>
        {text}
      </span>
      {cue !== null && <span class={cue.last ? 'settings__step settings__step--on is-end' : 'settings__step settings__step--on'} data-testid={`${testId}-on`} />}
    </span>
  );
}
