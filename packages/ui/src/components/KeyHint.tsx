import type { ColourKey } from './Button';
import './KeyHint.css';

/** A remote key a hint names (RELAY step 96j1): OK, or one of the colour keys. */
export type HintKey = 'ok' | ColourKey;

export interface KeyHintProps {
  /** The key: an OK keycap, or a dot of the colour key's own colour (Button's dots, step 39b). */
  readonly remoteKey: HintKey;
  /** What the key does, from the catalogs: the words carry the meaning. */
  readonly label: string;
  /** The OK keycap's text, from the catalogs (components hold no text of their own). Ignored for a colour. */
  readonly cap?: string;
  readonly testId?: string;
}

/**
 * One line of a key list (RELAY step 96j1, docs/design/ux-pass.md L1: setup's "Good to know"): the
 * key's symbol, then what it does. An `li`, so the caller gives the list. The symbol is decorative
 * (`aria-hidden`): a screen reader reads the words alone.
 */
export function KeyHint({ remoteKey, label, cap = '', testId }: KeyHintProps) {
  return (
    <li class="z-key-hint" data-key={remoteKey} data-testid={testId}>
      <span class="z-key-hint__key" aria-hidden="true">
        {remoteKey === 'ok' ? <span class="z-key-hint__cap">{cap}</span> : <span class={`z-key-hint__dot z-key-hint__dot--${remoteKey}`} />}
      </span>
      <span class="z-key-hint__label">{label}</span>
    </li>
  );
}
