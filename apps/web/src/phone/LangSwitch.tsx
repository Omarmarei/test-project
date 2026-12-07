/**
 * A page's language switch (RELAY step 84e2): the other three languages, each in its own name and
 * with its own `lang` and `dir`, so a reader finds theirs whatever language the page is in. The
 * plain pages switch by a link (`LangLinks`); the phone and remote pages, which keep their state,
 * switch in place by a button (`LangButtons`).
 */
import type { ReactNode } from 'react';
import type { Lang } from './lang';
import { dirOf, LANG_NAMES, otherLangs } from './lang';

interface SwitchProps {
  /** The page's language: the switch offers the others. */
  readonly lang: Lang;
  /** The group's accessible name, in the page's language ("Language"). */
  readonly label: string;
  readonly className: string;
  /** The group's test id; each choice's is `<testId>-<lang>`. */
  readonly testId: string;
}

export function LangLinks({ lang, label, className, testId, href, itemClassName }: SwitchProps & { readonly href: (other: Lang) => string; readonly itemClassName?: string }): ReactNode {
  return (
    <nav className={className} aria-label={label} data-testid={testId}>
      {otherLangs(lang).map((other) => (
        <a key={other} className={itemClassName} href={href(other)} hrefLang={other} lang={other} dir={dirOf(other)} data-testid={`${testId}-${other}`}>
          {LANG_NAMES[other]}
        </a>
      ))}
    </nav>
  );
}

export function LangButtons({ lang, label, className, testId, onPick, itemClassName }: SwitchProps & { readonly onPick: (other: Lang) => void; readonly itemClassName?: string }): ReactNode {
  return (
    <div className={className} role="group" aria-label={label} data-testid={testId}>
      {otherLangs(lang).map((other) => (
        <button key={other} type="button" className={itemClassName} lang={other} dir={dirOf(other)} onClick={() => onPick(other)} data-testid={`${testId}-${other}`}>
          {LANG_NAMES[other]}
        </button>
      ))}
    </div>
  );
}
