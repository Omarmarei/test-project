/**
 * The way to the phone's home screen (RELAY step 96x, `install.ts`): Android's button, or the
 * iPhone's how-to; nothing where the browser offers neither. Drawn under this phone's TVs (`/h`),
 * and in "Keep this phone as a helper" (`/r`).
 */
import type { ReactNode, RefObject } from 'react';
import type { MessageKey } from '../phone/catalog';
import type { Install } from './install';

export interface InstallView {
  readonly kind: Install;
  readonly ask: () => void;
}

export function InstallNote({ t, install, heading }: { readonly t: (key: MessageKey) => string; readonly install: InstallView; readonly heading: RefObject<HTMLHeadingElement | null> }): ReactNode {
  if (install.kind === 'ios') {
    return (
      <p className="phone__hint phone__install" data-testid="install-ios">
        {t('install.ios')}
      </p>
    );
  }
  if (install.kind !== 'offer') return null;
  return (
    <button
      type="button"
      className="phone__act phone__install"
      onClick={() => {
        // One answer per offer, so the button goes: the focus takes the heading.
        install.ask();
        heading.current?.focus();
      }}
      data-testid="install"
    >
      {t('install.add')}
    </button>
  );
}
