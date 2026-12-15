import type { ReadonlySignal } from '@preact/signals';
import { effect } from '@preact/signals';
import type { Platform } from '@lablo/platform-api';
import type { HelperLink } from './helper-link';
import type { RemoteFileHost } from './remote-file';

/**
 * Main's side of the helper's mark (RELAY step 79b3b): the mark itself ("‹name› is connected")
 * is remote.js's (apps/tv/src/remote/HelperMark.tsx). Its host is the one the live screen makes
 * (`showLive`): onboarding has none, so no mark shows there (a TV with a helper has passed
 * onboarding, and a restore lands on the live screen).
 */

/** remote.js's host, once the live screen has made one. */
type MarkHost = ReadonlySignal<Pick<RemoteFileHost, 'file'> | null>;

/**
 * Loads remote.js quietly (`fetch()`: no loading screen) while a helper is connected and the file
 * isn't in. A load that fails leaves it out, so the next change of the helpers asks again. Gives
 * the effect's end.
 */
export function loadMarkOnConnect(link: Pick<HelperLink, 'connected'>, host: MarkHost): () => void {
  return effect(() => {
    const made = host.value;
    if (made === null || link.connected.value.length === 0) return;
    if (made.file.loaded.value === null) void made.file.fetch();
  });
}

/**
 * The mark's root (main.tsx's own, before the alerts'): a polite live region that is always in the
 * page, so the TV's reader says each new line; remote.js's mark inside it once the file is in, with
 * the keyboard's "Type on your phone" and the phone's mute (step 96x).
 */
export function HelperMarkRoot({ platform, host, link }: { platform: Pick<Platform, 'info'>; host: MarkHost; link: Pick<HelperLink, 'connected'> }) {
  const helpers = link.connected.value;
  const made = host.value;
  const file = made === null ? null : made.file.loaded.value;
  const Mark = file === null ? null : file.Mark;
  return (
    <div role="status" aria-live="polite" data-testid="helper-mark-root">
      {Mark !== null && <Mark platform={platform} helpers={helpers} typing={file!.companion.typing.value} muted={file!.companion.muted.value} />}
    </div>
  );
}
