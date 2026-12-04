import type { ReadonlySignal } from '@preact/signals';
import type { RemoteFile } from '../remote/remote';
import type { HelperServe } from './helper-link';
import type { RemoteFileHost } from './remote-file';

/**
 * Main's way to remote.js's answers to a helper's requests (RELAY step 79d1): what a helper may do
 * (remote.js's `helper-requests.ts`) stays out of main.js. With the file in, a request and a
 * session's end go there at once. Otherwise a request loads it quietly (the mark's `fetch()`, one
 * load shared), then goes; an end that comes meanwhile follows it. No live screen to hold the file
 * (onboarding), or a load that fails, answers `refused`.
 */
export function serveHelpers(host: ReadonlySignal<Pick<RemoteFileHost, 'file'> | null>): HelperServe {
  /** The quiet load a request waits for: an end that comes meanwhile waits for it too. */
  let waiting: Promise<RemoteFile | null> | null = null;
  return {
    request(id, body, answer) {
      const made = host.peek();
      const file = made === null ? null : made.file.loaded.peek();
      if (file !== null) return file.helpers.request(id, body, answer);
      if (made === null) return answer({ k: 'ack', re: body.n, why: 'refused' });
      const loading = made.file.fetch();
      waiting = loading;
      void loading.then((got) => {
        if (waiting === loading) waiting = null;
        if (got === null) answer({ k: 'ack', re: body.n, why: 'refused' });
        else got.helpers.request(id, body, answer);
      });
    },
    left(id) {
      const made = host.peek();
      const file = made === null ? null : made.file.loaded.peek();
      if (file !== null) file.helpers.left(id);
      else if (waiting !== null)
        void waiting.then((got) => {
          if (got !== null) got.helpers.left(id);
        });
    },
  };
}
