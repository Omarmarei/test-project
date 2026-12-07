/**
 * React's static markup read as a tree (RELAY step 83a, shared in 83c2): apps/web's unit tests run
 * without a DOM, so a component is drawn with `renderToStaticMarkup` and read here.
 */

/** An element of React's markup (the unit tests run without a DOM). */
export interface El {
  readonly tag: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly children: readonly (El | string)[];
  getAttribute(name: string): string | null;
  readonly textContent: string;
  querySelector(test: (el: El) => boolean): El | null;
  querySelectorAll(test: (el: El) => boolean): El[];
}

function unhtml(text: string): string {
  return text.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function el(tag: string, attrs: Record<string, string>): El & { children: (El | string)[] } {
  const children: (El | string)[] = [];
  const all = (self: El, test: (e: El) => boolean): El[] =>
    self.children.flatMap((child) => (typeof child === 'string' ? [] : [...(test(child) ? [child] : []), ...all(child, test)]));
  const node = {
    tag,
    attrs,
    children,
    getAttribute: (name: string) => attrs[name] ?? null,
    get textContent(): string {
      return children.map((child) => (typeof child === 'string' ? child : child.textContent)).join('');
    },
    querySelector: (test: (e: El) => boolean) => all(node, test)[0] ?? null,
    querySelectorAll: (test: (e: El) => boolean) => all(node, test),
  };
  return node;
}

/** React's static markup as a tree: well-formed, so a tag stack is enough. */
export function parse(markup: string): El {
  const root = el('#root', {});
  const stack = [root];
  for (const [token, close, name, rest] of markup.matchAll(/<(\/?)([a-z0-9]+)([^>]*)>|[^<]+/g)) {
    const top = stack[stack.length - 1]!;
    if (name === undefined) top.children.push(unhtml(token));
    else if (close === '/') stack.pop();
    else {
      const attrs: Record<string, string> = {};
      for (const [, key, value] of rest!.matchAll(/([\w:-]+)="([^"]*)"/g)) attrs[key!] = unhtml(value!);
      const child = el(name, attrs);
      top.children.push(child);
      if (!rest!.endsWith('/')) stack.push(child);
    }
  }
  return root;
}

export const testId = (id: string) => (e: El) => e.attrs['data-testid'] === id;
export const tag = (name: string) => (e: El) => e.tag === name;
