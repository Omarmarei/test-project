/**
 * A warning to Omar's phone (ntfy-alert.ts) that many instances may see due, pushed once: by
 * whichever sees it first. The mail meter (step 88b) and the call meter (step 98d2) use it.
 *
 * The shared limiter decides which instance pushes: it lets one entry in under the warning's key, so
 * of two at the same moment only one gets in. With the limiter down, each instance still pushes at
 * most once. Nothing here throws: what goes wrong is one log line naming an error's kind, never the
 * topic's URL.
 */
import { errorKind } from './health';
import type { AlertPush } from './ntfy-alert';
import type { RateLimiter } from './rate-limit';

export interface WarnOnceDeps {
  /** What the log lines start with, and the limiter's keys: `<name>-warned:<key>`. */
  readonly name: string;
  /** The shared limiter. It may throw (no services setup). */
  readonly limiter: () => RateLimiter;
  /** The push, or why there is none (said in each warning's log line). */
  readonly alert: AlertPush | string;
}

export class WarnOnce {
  readonly #deps: WarnOnceDeps;
  /** The warnings this process has dealt with: pushed, or found pushed by another. */
  readonly #warned = new Set<string>();

  constructor(deps: WarnOnceDeps) {
    this.#deps = deps;
  }

  /** Pushes `text` unless this process, or another by the limiter's answer, already did for `key` within `windowMs`. */
  async warn(key: string, windowMs: number, text: string): Promise<void> {
    const { name, limiter } = this.#deps;
    if (this.#warned.has(key)) return;
    this.#warned.add(key);
    try {
      const decision = await limiter().limit(`${name}-warned:${key}`, { limit: 1, windowMs, counted: 'shared' });
      if (!decision.ok) return;
    } catch (error) {
      // The limiter is down: this process warns anyway, once (`#warned`).
      console.warn(`${name}: the warning's check failed (${errorKind(error)})`);
    }
    await this.#push(text);
  }

  async #push(text: string): Promise<void> {
    const { name, alert } = this.#deps;
    if (typeof alert === 'string') {
      console.warn(`${name}: ${text} (no push: ${alert})`);
      return;
    }
    try {
      await alert.push(text);
      console.warn(`${name}: ${text} (pushed)`);
    } catch (error) {
      console.warn(`${name}: ${text} (the push failed: ${errorKind(error)})`);
    }
  }
}
