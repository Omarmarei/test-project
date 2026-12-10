/**
 * The header's language links on a page whose address carries more than the language (RELAY step
 * 89e): the same page in the other language, with the page's own query values kept, so a mail
 * link's token (`t`) still works after the switch. A value that is null stays out.
 */
import type { Lang } from '../phone/lang';

export function switchHref(path: string, query: Readonly<Record<string, string | null>> = {}): (other: Lang) => string {
  return (other) => {
    let href = `${path}?lang=${other}`;
    for (const [name, value] of Object.entries(query)) {
      if (value !== null) href += `&${name}=${encodeURIComponent(value)}`;
    }
    return href;
  };
}
