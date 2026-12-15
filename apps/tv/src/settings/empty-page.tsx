import type { ItemBinding } from '@lablo/ui';
import { Button } from '@lablo/ui';

/**
 * A Settings page with nothing on it yet (RELAY step 96s, ux-pass G4): what goes there and how, in
 * the page's middle, over a button that leads to the next step (`lead`: its binding; `null`: no
 * button). `page`: the page's test id. Called, not a component, so VNode tests see it.
 */
export function emptyPage(page: string, words: string, button: string, lead: ItemBinding | null) {
  return (
    <div class="settings__message" data-testid={`${page}-none`}>
      <p class="settings__text" data-testid={`${page}-intro`}>
        {words}
      </p>
      {lead !== null && (
        <div class="settings__lead">
          <Button label={button} variant="primary" {...lead} testId={`${page}-lead`} />
        </div>
      )}
    </div>
  );
}
