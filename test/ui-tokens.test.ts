// The ui design tokens (RELAY step 11): the numbers code uses equal the CSS custom
// properties, text contrast in every theme (step 82a1), and the list-window helper. In root
// test/ because it reads the CSS from disk (package tests have no Node types, and Vitest gives
// `.css?raw` imports no text).
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LAYOUT, SCREEN, SPACE, fits, pxTokens } from '../packages/ui/src/design/tokens';

const repo = path.resolve(import.meta.dirname, '..');
const css = readFileSync(path.join(repo, 'packages/ui/src/styles/tokens.css'), 'utf8');

/** The custom properties a rule's body declares. */
function declarations(body: string): Map<string, string> {
  const tokens = new Map<string, string>();
  const declaration = /(--[a-z0-9-]+)\s*:\s*([^;]+);/g;
  for (let match = declaration.exec(body); match !== null; match = declaration.exec(body)) {
    tokens.set(match[1] ?? '', (match[2] ?? '').trim());
  }
  return tokens;
}

/** The custom properties `:root` declares in tokens.css. */
function rootTokens(): Map<string, string> {
  return declarations(/:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? '');
}

/** The themes: dark is `:root`'s (no attribute), the others `<html data-theme>`'s. */
const THEMES = ['dark', 'light', 'contrast', 'black'] as const;

/** The touch app's CSS (step 103a1), which draws no focus on a touch screen. */
const TOUCH_APP_CSS = 'apps/tv/src/touch/touch-app.css';
type Theme = (typeof THEMES)[number];

/** The selector a theme's block has: never while the player shows (its overlays stay dark). */
const themeSelector = (theme: Theme): string => `html[data-theme='${theme}']:not([data-player='on'])`;

/** What a theme's own block declares (empty for dark, which has none). */
function themeBlock(theme: Theme): Map<string, string> {
  if (theme === 'dark') return new Map();
  const at = css.indexOf(`${themeSelector(theme)} {`);
  if (at === -1) throw new Error(`no block for the ${theme} theme`);
  return declarations(css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at)));
}

/** A theme's tokens: `:root`'s, with its block's on top. */
function themeTokens(theme: Theme): Map<string, string> {
  const tokens = rootTokens();
  for (const [name, value] of themeBlock(theme)) tokens.set(name, value);
  return tokens;
}

/** The colours over a picture: the same in every theme, so no theme declares them. */
const PICTURE_COLOURS = /^--color-(scrim|scrim-clear|on-scrim|on-scrim-muted|picture|on-picture|caption-[a-z]+)$/;

/** The colours each theme declares: `:root`'s, but the picture's. */
function themeColours(): string[] {
  return [...rootTokens().keys()].filter((name) => name.startsWith('--color-') && !PICTURE_COLOURS.test(name));
}

/** `rgba(r, g, b, a)` laid over the opaque `#rrggbb` beneath it, as `#rrggbb`. */
function over(rgba: string, beneath: string): string {
  const [r, g, b, a] = (/rgba\(([^)]*)\)/.exec(rgba)?.[1] ?? '').split(',').map(Number);
  const mix = (top: number | undefined, i: number): string => {
    const value = Math.round((top ?? 0) * (a ?? 1) + parseInt(beneath.slice(1 + 2 * i, 3 + 2 * i), 16) * (1 - (a ?? 1)));
    return value.toString(16).padStart(2, '0');
  };
  return `#${mix(r, 0)}${mix(g, 1)}${mix(b, 2)}`;
}

/** Every `.css` file under `dir`, relative to the repo. */
function cssFiles(dir: string): string[] {
  return (readdirSync(path.join(repo, dir), { recursive: true }) as string[])
    .filter((file) => file.endsWith('.css'))
    .map((file) => `${dir}/${file.split(path.sep).join('/')}`);
}

/** Every rule of an app or ui CSS file, comments stripped: its selector (spaces collapsed) and body. */
function cssRules(): { file: string; selector: string; body: string }[] {
  const rules: { file: string; selector: string; body: string }[] = [];
  for (const file of [...cssFiles('apps/tv/src'), ...cssFiles('packages/ui/src')]) {
    const code = readFileSync(path.join(repo, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const match of code.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      rules.push({ file, selector: (match[1] ?? '').replace(/\s+/g, ' ').trim(), body: match[2] ?? '' });
    }
  }
  return rules;
}

/** The colour tokens a rule's body sets for `property` (`background` also matches `background-color`). */
function colourTokens(body: string, property: string): string[] {
  const set = new RegExp(`(?:^|[;\\s])${property}(?:-color)?\\s*:([^;]*)`, 'g');
  return [...body.matchAll(set)].flatMap((match) => [...(match[1] ?? '').matchAll(/var\((--color-[a-z0-9-]+)\)/g)].map((v) => v[1] ?? ''));
}

/** WCAG 2 relative luminance of `#rrggbb`. */
function luminance(hex: string): number {
  const channel = (i: number): number => {
    const c = parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

describe('design tokens', () => {
  it('has every layout number in tokens.css with the same value', () => {
    const tokens = rootTokens();
    const numbers = pxTokens();
    expect(Object.keys(numbers)).toHaveLength(19);
    for (const [name, px] of Object.entries(numbers)) {
      expect([name, tokens.get(name)]).toEqual([name, `${px}px`]);
    }
    // Every px token in the CSS layout and space groups is known to code too.
    const cssPx = [...tokens].filter(([name, value]) => /^--(space|screen|safe|row|rail|tile|poster|focus)-/.test(name) && /px$/.test(value));
    expect(cssPx.map(([name]) => name).sort()).toEqual(Object.keys(numbers).sort());
  });

  it('fits the safe area to the 1920x1080 canvas and keeps the spacing grid on 4 px', () => {
    expect([SCREEN.safeX, SCREEN.safeY]).toEqual([SCREEN.width * 0.05, SCREEN.height * 0.05]);
    for (const px of SPACE) expect(px % 4).toBe(0);
    expect(LAYOUT.rowHeight % 4).toBe(0);
  });

  it('declares every theme colour again in each theme, as #rrggbb, and no picture colour (step 82a1)', () => {
    const colours = themeColours();
    expect(colours).toHaveLength(31);
    for (const theme of THEMES) {
      const tokens = themeTokens(theme);
      for (const name of colours) expect([theme, name, tokens.get(name)]).toEqual([theme, name, expect.stringMatching(/^#[0-9a-f]{6}$/i)]);
      if (theme !== 'dark') expect([theme, [...themeBlock(theme).keys()].sort()]).toEqual([theme, [...colours].sort()]);
    }
  });

  it("keeps the page's text colour for text inside a focused element that sits on the page (step 96n2)", () => {
    // --color-text-page is --color-text in every theme, and the focused element's block leaves it
    // alone, so an icon button's caption (on its own plate under the teal fill) stays readable.
    for (const theme of THEMES) {
      const tokens = themeTokens(theme);
      expect([theme, tokens.get('--color-text-page')]).toEqual([theme, tokens.get('--color-text')]);
    }
    for (const file of ['packages/ui/src/components/Button.css', 'packages/ui/src/components/ScreenKeyboard.css']) {
      const code = readFileSync(path.join(repo, file), 'utf8');
      const caption = /__caption\s*\{([^}]*)\}/.exec(code)?.[1] ?? '';
      expect([file, /\bcolor:\s*var\(--color-text-page\)/.test(caption)]).toEqual([file, true]);
    }
  });

  it('gives every theme block the player rule, and no other rule sets a theme or a colour (step 82a1)', () => {
    // Every `data-theme` selector is a theme's whole selector: none applies while the player shows.
    const selectors = css.match(/html\[data-theme=[^{]*\{/g) ?? [];
    expect(selectors.map((s) => s.slice(0, -1).trim())).toEqual(THEMES.filter((t) => t !== 'dark').map(themeSelector));
    // Colours are declared only in `:root`, the theme blocks and the focused element's block
    // (step 96b: its text colours turn to the on-focus ones), of tokens.css alone.
    const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const blocks = bare.match(/[^{}]*\{[^}]*--color-[a-z0-9-]+\s*:[^}]*\}/g) ?? [];
    expect(blocks.map((block) => (block.split('{')[0] ?? '').replace(/\s+/g, ' ').trim())).toEqual([
      ':root',
      ...THEMES.filter((t) => t !== 'dark').map(themeSelector),
      // A field being typed in keeps the page's colours (step 103a2a): its box is the page's then.
      '.is-focused:not(.z-field), .z-field.is-focused:not(.is-editing) .z-field__box',
    ]);
    // That block only points text colours at the on-focus tokens; it declares no colour itself.
    const focused = declarations(bare.slice(bare.indexOf('.is-focused:not(.z-field)')).split('}')[0] ?? '');
    expect([...focused.values()].every((value) => /^var\(--color-on-focus(-muted)?\)$/.test(value))).toBe(true);
    expect([...focused.keys()]).toEqual(['--color-text', '--color-text-muted', '--color-text-disabled', '--color-accent', '--color-warn', '--color-danger', '--color-success']);
    for (const file of [...cssFiles('apps/tv/src'), ...cssFiles('packages/ui/src')]) {
      if (file.endsWith('styles/tokens.css')) continue;
      let code = readFileSync(path.join(repo, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      // The touch app draws no focus (step 103a1): inside a focused element its text colours stay
      // the page's, so its one block hands that block's tokens back, each `inherit`, and no colour.
      if (file === TOUCH_APP_CSS) {
        const block = /\.onboarding--touch \.is-focused:not\(\.z-field\)\s*\{([^}]*)\}/.exec(code);
        expect(block, TOUCH_APP_CSS).not.toBeNull();
        const undone = declarations(block![1]!);
        expect([...undone.keys()]).toEqual([...focused.keys()]);
        expect([...undone.values()].every((value) => value === 'inherit')).toBe(true);
        code = code.replace(block![0], '');
      }
      expect([file, /--color-[a-z0-9-]+\s*:/.test(code)]).toEqual([file, false]);
    }
  });

  it('keeps colours in tokens: no colour literal in any other app or ui CSS file (step 82a1)', () => {
    // Developer screens only (never in the store build): the Lab, the dev screens, the gallery's stand-ins.
    const allowed = ['apps/tv/src/lab/lab.css', 'apps/tv/src/dev/dev-screens.css', 'apps/tv/src/gallery/gallery.css'];
    const files = [...cssFiles('apps/tv/src'), ...cssFiles('packages/ui/src')];
    expect(files.length).toBeGreaterThan(30);
    for (const file of files) {
      if (file.endsWith('styles/tokens.css') || allowed.includes(file)) continue;
      const literals = readFileSync(path.join(repo, file), 'utf8').match(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/gi) ?? [];
      expect([file, literals]).toEqual([file, []]);
    }
  });

  it('makes the focus fill the only teal fill: an idle primary is outlined, small marks only use the accent (step 96b, V1)', () => {
    // The accent fills a few small marks, never a focusable's ground.
    // (Step 96f1: the source screen's "Easiest" pill, a badge drawn in onboarding.css. Step 96g4:
    // setup's current step dot, 40 x 16 px and never focused. Step 102e1: the touch kit's primary
    // button: a touch screen draws no focus, so a screen's main action is filled, as look A does.)
    const accentMarks = ['.z-badge--accent', '.z-progress__fill', '.z-field__caret', '.connection__bar', '.z-chip.is-selected::after', '.onboarding__easiest', '.onboarding__dot.is-current', '.tk-button--primary', '.tk-player__thumb'];
    // The developer screens (never in the store build) may mark a state in teal.
    const devOnly = ['apps/tv/src/lab/lab.css', 'apps/tv/src/dev/dev-screens.css', 'apps/tv/src/gallery/gallery.css'];
    const filled = cssRules().filter((rule) => !rule.selector.includes('.is-focused') && !devOnly.includes(rule.file));
    const teal = filled.filter((rule) => colourTokens(rule.body, 'background').some((t) => t === '--color-focus' || t === '--color-accent'));
    expect(teal.map((rule) => rule.selector).sort()).toEqual([...accentMarks].sort());
    expect(teal.every((rule) => !colourTokens(rule.body, 'background').includes('--color-focus'))).toBe(true);
  });

  it("draws a colour key's mark as a bar under the label, outlined 2 px in on-focus when focused (step 96o3, W2)", () => {
    const rule = (selector: string): string => cssRules().find((r) => r.file.endsWith('/Button.css') && r.selector === selector)?.body ?? '';
    const declared = (body: string): string[] => [...body.matchAll(/(?:^|[;\s])([a-z-]+)\s*:/g)].map((m) => m[1] ?? '').sort();
    // Inset on both sides (no corner: no top, no width), at the foot, 4 to 6 px tall.
    expect(declared(rule('.z-button__key'))).toEqual(['border-radius', 'bottom', 'height', 'left', 'position', 'right']);
    const height = /height:\s*(\d+)px/.exec(rule('.z-button__key'))?.[1];
    expect(Number(height)).toBeGreaterThanOrEqual(4);
    expect(Number(height)).toBeLessThanOrEqual(6);
    expect(rule('.z-button.is-focused .z-button__key')).toMatch(/box-shadow:\s*0 0 0 2px var\(--color-on-focus\)/);
  });

  it('draws no memory ring: no `.is-memory` rule sets a border (step 96b, V1; question 6)', () => {
    const memory = cssRules().filter((rule) => rule.selector.includes('.is-memory'));
    expect(memory.filter((rule) => /border/.test(rule.body)).map((rule) => `${rule.file} ${rule.selector}`)).toEqual([]);
  });

  it('gives every focus rule only the focus colours (step 96b, V1)', () => {
    const allowed = ['--color-focus', '--color-focus-ring', '--color-on-focus', '--color-on-focus-muted'];
    // A text field's label sits on the page above its box: it brightens to the page's text colour.
    const onPage = ['.z-field.is-focused .z-field__label'];
    // The touch app draws no focus (step 103a1): its focus rules give a focused row or button the
    // idle look (the page's tokens), each under `.onboarding--touch` or, for what is drawn over
    // setup or later screens (the PIN pad, step 103a3a), the touch root `html[data-ui='touch']`.
    const touch = cssRules().filter((rule) => rule.file === TOUCH_APP_CSS && rule.selector.includes('.is-focused'));
    expect(touch.length).toBeGreaterThan(3);
    for (const rule of touch) {
      expect([rule.selector, rule.selector.split(',').every((part) => part.trim().startsWith('.onboarding--touch ') || part.trim().startsWith("html[data-ui='touch'] "))]).toEqual([rule.selector, true]);
      const colours = ['background', 'border', 'color'].flatMap((property) => colourTokens(rule.body, property));
      expect([rule.selector, colours.filter((t) => t === '--color-focus' || t === '--color-on-focus' || t === '--color-focus-ring')]).toEqual([rule.selector, []]);
    }
    const rules = cssRules().filter((rule) => rule.selector.includes('.is-focused') && !onPage.includes(rule.selector) && rule.file !== TOUCH_APP_CSS);
    expect(rules.length).toBeGreaterThan(20);
    for (const rule of rules) {
      const colours = ['background', 'border', 'color'].flatMap((property) => colourTokens(rule.body, property));
      expect([rule.file, rule.selector, colours.filter((t) => !allowed.includes(t))]).toEqual([rule.file, rule.selector, []]);
    }
    // Every focused ground is the focus fill. A ground is the focused element itself, a field's
    // box or a tile's caption; a badge or a progress track inside one is a mark, not a ground.
    const ground = (part: string): boolean => (part.trim().split(' ').pop() ?? '').includes('.is-focused') || /\.is-focused \.z-(field__box|tile__caption)$/.test(part.trim());
    const grounds = rules.filter((rule) => colourTokens(rule.body, 'background').length > 0 && rule.selector.split(',').every(ground));
    expect(grounds.length).toBeGreaterThan(15);
    for (const rule of grounds) expect([rule.selector, colourTokens(rule.body, 'background')]).toEqual([rule.selector, ['--color-focus']]);
  });

  it('keeps the text over a picture readable in every theme: on the scrim over white, 4.5:1', () => {
    const tokens = rootTokens();
    const get = (name: string): string => tokens.get(name) ?? '';
    // The scrim at its darkest over the lightest picture: the caption's worst case.
    const scrim = over(get('--color-scrim'), '#ffffff');
    for (const text of ['--color-on-scrim', '--color-on-scrim-muted']) {
      expect([text, contrast(get(text), scrim) >= 4.5]).toEqual([text, true]);
    }
    expect(get('--color-scrim-clear')).toBe(get('--color-scrim').replace(/[\d.]+\)$/, '0)'));
    // Captions: each colour on the player's dark box and on its solid black (step 43).
    for (const caption of ['--color-on-picture', '--color-caption-yellow', '--color-caption-cyan', '--color-caption-green']) {
      for (const box of [over(get('--color-scrim'), '#ffffff'), get('--color-picture')]) {
        expect([caption, box, contrast(get(caption), box) >= 4.5]).toEqual([caption, box, true]);
      }
    }
  });

  it('sets no text size under 22 px', () => {
    const sizes = [...rootTokens()].filter(([name]) => name.startsWith('--font-size-')).map(([, value]) => parseInt(value, 10));
    expect(sizes.length).toBeGreaterThan(4);
    expect(Math.min(...sizes)).toBe(22);
  });

  it('counts how many fixed-size items fit, for a list window', () => {
    expect(fits(4 * LAYOUT.rowHeight, LAYOUT.rowHeight)).toBe(4);
    expect(fits(4 * LAYOUT.rowHeight - 1, LAYOUT.rowHeight)).toBe(3);
    // Gaps sit between items: 3 items of 100 with 2 gaps of 10 need exactly 320.
    expect(fits(320, 100, 10)).toBe(3);
    expect(fits(319, 100, 10)).toBe(2);
    expect(fits(0, 100)).toBe(0);
    expect(() => fits(100, 0)).toThrow(RangeError);
  });
});

describe.each(THEMES)('the %s theme', (theme) => {
  const tokens = themeTokens(theme);
  const get = (name: string): string => {
    const value = tokens.get(name);
    if (value === undefined || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error(`${name} is not #rrggbb in ${theme}: ${value}`);
    return value;
  };

  it('keeps text readable at 3 m: body and muted text at least 4.5:1 on every surface', () => {
    for (const surface of ['--color-bg', '--color-surface', '--color-surface-raised']) {
      for (const text of ['--color-text', '--color-text-muted']) {
        expect([surface, text, contrast(get(surface), get(text)) >= 4.5]).toEqual([surface, text, true]);
      }
    }
    expect(contrast(get('--color-accent'), get('--color-text-on-accent'))).toBeGreaterThanOrEqual(4.5);
    // The licence's last week in the live header: accent text on the page (step 96h1, `.live__licence--urgent`).
    expect(contrast(get('--color-bg'), get('--color-accent'))).toBeGreaterThanOrEqual(4.5);
    // The focus fill and its ring stand out from the surfaces they sit on (WCAG 1.4.11: 3:1).
    for (const surface of ['--color-bg', '--color-surface', '--color-surface-raised']) {
      expect([surface, contrast(get(surface), get('--color-focus')) >= 3]).toEqual([surface, true]);
      expect([surface, 'ring', contrast(get(surface), get('--color-focus-ring')) >= 3]).toEqual([surface, 'ring', true]);
    }
  });

  it('keeps the text on the focus fill readable: on-focus and its muted text 4.5:1, the muted one dimmer (step 96b, V1)', () => {
    for (const text of ['--color-on-focus', '--color-on-focus-muted']) {
      expect([text, contrast(get('--color-focus'), get(text)) >= 4.5]).toEqual([text, true]);
    }
    expect(contrast(get('--color-focus'), get('--color-on-focus-muted'))).toBeLessThan(contrast(get('--color-focus'), get('--color-on-focus')));
    // The ring is the page's text colour, so it reads the same as the words around it.
    expect(get('--color-focus-ring')).toBe(get('--color-text'));
  });

  it('keeps the components’ coloured text readable (step 11b)', () => {
    // Badges and the focused primary button: the on-accent text on a colour fill, 4.5:1.
    for (const fill of ['--color-accent', '--color-live', '--color-warn', '--color-focus']) {
      expect([fill, contrast(get(fill), get('--color-text-on-accent')) >= 4.5]).toEqual([fill, true]);
    }
    // Coloured text on the page and its cards (step 82a1: a status word, a link-like value), 4.5:1.
    for (const text of ['--color-accent', '--color-warn', '--color-danger', '--color-success']) {
      for (const surface of ['--color-bg', '--color-surface', '--color-surface-raised']) {
        expect([text, surface, contrast(get(surface), get(text)) >= 4.5]).toEqual([text, surface, true]);
      }
    }
    // Idle danger buttons (bold 28 px, large text) and the disabled label (a chip's source frame
    // too): 3:1 on what they sit on. Focused, a danger button has the one focus look.
    expect(contrast(get('--color-surface-raised'), get('--color-danger'))).toBeGreaterThanOrEqual(3);
    expect(contrast(get('--color-surface'), get('--color-text-disabled'))).toBeGreaterThanOrEqual(3);
    // An idle primary's accent outline shows on its raised ground (step 96b, V1).
    expect(contrast(get('--color-surface-raised'), get('--color-accent'))).toBeGreaterThanOrEqual(3);
  });

  it("shows the colour keys' marks on the buttons' surface (step 39b: 3:1), outlined in on-focus on the focus fill (steps 96b, 96o3)", () => {
    for (const key of ['--color-key-red', '--color-key-green', '--color-key-yellow', '--color-key-blue']) {
      expect([key, contrast(get('--color-surface-raised'), get(key)) >= 3]).toEqual([key, true]);
      // Focused: the bar against its outline (a key colour on the teal fill itself is under 3:1).
      expect([key, contrast(get('--color-on-focus'), get(key)) >= 3]).toEqual([key, true]);
    }
    // The outline against the fill.
    expect(contrast(get('--color-focus'), get('--color-on-focus'))).toBeGreaterThanOrEqual(3);
  });

  it("keeps a picture's plate dark, so a white logo and the text on it show (step 82a3)", () => {
    // No lighter than the dark theme's own raised surface, where the logos were first drawn.
    expect(luminance(get('--color-plate'))).toBeLessThanOrEqual(luminance(themeTokens('dark').get('--color-surface-raised') ?? ''));
    for (const text of ['#ffffff', '--color-on-scrim', '--color-on-scrim-muted']) {
      const colour = text.startsWith('#') ? text : get(text);
      expect([text, contrast(get('--color-plate'), colour) >= 4.5]).toEqual([text, true]);
    }
    // A tile's focus ring is drawn on the page around it.
    expect(contrast(get('--color-bg'), get('--color-focus-ring'))).toBeGreaterThanOrEqual(3);
  });

  it("keeps a viewer's letter readable on each of its 8 colours, and the colours apart from the page (step 81c2)", () => {
    for (let c = 0; c < 8; c += 1) {
      const fill = `--color-viewer-${c}`;
      expect([fill, contrast(get(fill), get('--color-text-on-accent')) >= 4.5]).toEqual([fill, true]);
      expect([fill, contrast(get(fill), get('--color-bg')) >= 3]).toEqual([fill, true]);
    }
    expect(tokens.has('--color-viewer-8')).toBe(false);
  });
});
