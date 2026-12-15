import type { VNode } from 'preact';
import { signal } from '@preact/signals';
import type { PlaybackError } from '@lablo/player';
import { BLOCKED_CODE, classifyFailure } from '@lablo/player';
import type { ItemBinding } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appI18n } from '../i18n';
import { ES } from '../i18n/es';
import { FR } from '../i18n/fr';
import { arabicHelp } from '../i18n/help-ar';
import { englishHelp } from '../i18n/help-en';
import { spanishHelp } from '../i18n/help-es';
import { frenchHelp } from '../i18n/help-fr';
import { HELP, LOADED } from '../i18n/loaded';
import { HELP_SCREEN, HELP_TOPIC_SCREEN, createHelpPage, helpParts } from './help-page';
import { SETTINGS_VISIBLE } from './settings-window';
import { HelpListView, HelpTopicView, helpNames, topicText } from './HelpPage';
import type { ReportState } from './diag-report';
import type { HelpAction, HelpBlock, HelpNames, HelpTexts, HelpTopic, HelpTopicText } from './help-text';
import { HELP_ACTIONS, HELP_NAMES, HELP_TOPICS, SUPPORT_EMAIL, helpNamesBy, helpTopic } from './help-text';

/**
 * Settings › "Help" (RELAY step 40c): the pages' state, the words in both languages (every code
 * the error card can show is explained; the names quoted are the screen's own) and the view.
 */

type Props = Record<string, unknown> & { children?: unknown };

function walk(node: unknown, out: VNode[] = []): VNode[] {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, out);
    return out;
  }
  if (node === null || typeof node !== 'object' || !('props' in node)) return out;
  const v = node as VNode;
  out.push(v);
  walk((v.props as Props).children, out);
  return out;
}

const propsOf = (v: unknown): Props => ((v as VNode | undefined)?.props ?? {}) as Props;
const byTestId = (root: unknown, id: string): VNode[] => walk(root).filter((v) => propsOf(v)['data-testid'] === id);
const byButton = (root: unknown, id: string): VNode | undefined => walk(root).find((v) => propsOf(v)['testId'] === id);
const textOf = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || typeof node !== 'object' || !('props' in node)) return '';
  return textOf((node as VNode).props.children);
};

const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });
const xa = appI18n('en-XA', { isolate: false });
/** Whether the text holds a letter of the Arabic block (U+0600 to U+06FF). */
function hasArabic(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c >= 0x600 && c <= 0x6ff) return true;
  }
  return false;
}

const idle: ItemBinding = { state: 'idle', onHover: () => undefined, onPress: () => undefined } as unknown as ItemBinding;

/** `pages`: the buttons' pages this app has (all three); `ran`: the steps the pages' buttons ran. */
function setup(listed: (row: 'prayer' | 'licence') => boolean = () => true, pages: readonly HelpAction[] = ['sources', 'connection', 'report']) {
  const ran: HelpAction[] = [];
  const report = signal<ReportState>({ state: 'idle' });
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  nav.push({ id: 'settings', zones: [{ kind: 'list', id: 'items', axis: 'vertical', count: 12, visible: 7 }] });
  const act = (action: HelpAction): (() => void) | null => (pages.indexOf(action) === -1 ? null : () => void ran.push(action));
  return { nav, ran, report, page: createHelpPage({ nav, report, act, listed }) };
}

describe('the help pages (RELAY step 40c)', () => {
  it('opens the list of topics, then a topic with one Close button; Back and OK on Close go back one page each', () => {
    const { nav, page } = setup();
    page.open();
    expect(nav.snapshot()).toMatchObject({ screen: HELP_SCREEN, zone: 'topics', index: 0 });
    expect(nav.top.zone('topics')).toMatchObject({ count: HELP_TOPICS.length });
    nav.top.focus('topics', 3);
    nav.handle('OK');
    expect(nav.snapshot()).toMatchObject({ screen: HELP_TOPIC_SCREEN, zone: 'actions', index: 0 });
    expect(page.topic.value).toBe(HELP_TOPICS[3]);
    nav.handle('OK');
    expect(nav.snapshot()).toMatchObject({ screen: HELP_SCREEN, zone: 'topics', index: 3 });
    nav.handle('OK');
    nav.handle('BACK');
    expect(nav.snapshot()).toMatchObject({ screen: HELP_SCREEN, index: 3 });
    nav.handle('BACK');
    expect(nav.snapshot().screen).toBe('settings');
  });

  it('lists the ten topics in this order, "how do I…" first and the error codes last (RELAY step 96r1, L3)', () => {
    expect(HELP_TOPICS).toEqual(['add', 'play', 'features', 'phone', 'family', 'prayer', 'licence', 'keys', 'support', 'codes']);
  });

  it('lists "Your licence" and "Prayer times" only while the settings list has their rows, asked at each opening', () => {
    const rows = { prayer: true, licence: false };
    const { nav, page } = setup((row) => rows[row]);
    page.open();
    expect(page.topics).toEqual(['add', 'play', 'features', 'phone', 'family', 'prayer', 'keys', 'support', 'codes']);
    expect(nav.top.zone('topics')).toMatchObject({ count: 9 });
    // The rows after the missing one open their own topics.
    nav.top.focus('topics', 6);
    nav.handle('OK');
    expect(page.topic.value).toBe('keys');
    nav.handle('BACK');
    nav.handle('BACK');
    rows.prayer = false;
    rows.licence = true;
    page.open();
    expect(page.topics).toEqual(['add', 'play', 'features', 'phone', 'family', 'licence', 'keys', 'support', 'codes']);
  });

  it('moves down the list with DOWN and back with UP', () => {
    const { nav, page } = setup();
    page.open();
    nav.handle('DOWN');
    expect(nav.snapshot()).toMatchObject({ screen: HELP_SCREEN, zone: 'topics', index: 1 });
    nav.handle('UP');
    expect(nav.snapshot()).toMatchObject({ index: 0 });
  });

  it('scrolls the list in the settings list\'s window (RELAY step 96r1)', () => {
    const { nav, page } = setup();
    page.open();
    expect(nav.top.zone('topics')).toMatchObject({ count: 10, visible: SETTINGS_VISIBLE });
    expect(HELP_TOPICS.length).toBeGreaterThan(SETTINGS_VISIBLE);
  });

  it('cuts a page into parts of whole blocks: as many as fit, never an empty part', () => {
    const boxes = [0, 100, 200, 300, 400].map((top) => ({ top, bottom: top + 90 }));
    expect(helpParts(boxes, 490)).toEqual([{ from: 0, to: 5, top: 0 }]);
    // A pixel's grace for fractional lines, not two.
    expect(helpParts(boxes, 489)).toHaveLength(1);
    expect(helpParts(boxes, 488)).toEqual([{ from: 0, to: 4, top: 0 }, { from: 4, to: 5, top: 400 }]);
    expect(helpParts(boxes, 200)).toEqual([{ from: 0, to: 2, top: 0 }, { from: 2, to: 4, top: 200 }, { from: 4, to: 5, top: 400 }]);
    // A block taller than the body has a part of its own.
    expect(helpParts([{ top: 0, bottom: 300 }, { top: 310, bottom: 340 }], 200)).toEqual([{ from: 0, to: 1, top: 0 }, { from: 1, to: 2, top: 310 }]);
    expect(helpParts([], 200)).toEqual([{ from: 0, to: 0, top: 0 }]);
  });

  it('turns a long page with DOWN and UP within its parts, and starts each topic at its first', () => {
    const { nav, page } = setup();
    page.open();
    page.openTopic('codes');
    // Not measured yet, or all in view: the keys do nothing.
    nav.handle('DOWN');
    expect(page.part.value).toBe(0);
    page.measured(3);
    expect(page.parts.value).toBe(3);
    nav.handle('UP');
    expect(page.part.value).toBe(0);
    nav.handle('DOWN');
    nav.handle('DOWN');
    nav.handle('DOWN');
    expect(page.part.value).toBe(2);
    nav.handle('UP');
    expect(page.part.value).toBe(1);
    expect(nav.snapshot()).toMatchObject({ screen: HELP_TOPIC_SCREEN, zone: 'actions', index: 0 });
    // The words became shorter under it: the last part there is.
    page.turn(1);
    page.measured(2);
    expect(page.part.value).toBe(1);
    nav.handle('OK');
    expect(nav.snapshot().screen).toBe(HELP_SCREEN);
    page.openTopic('keys');
    expect([page.part.value, page.parts.value]).toEqual([0, 1]);
  });

  it('opens each topic by its own row', () => {
    for (let i = 0; i < HELP_TOPICS.length; i++) {
      const { nav, page } = setup();
      page.open();
      nav.top.focus('topics', i);
      nav.handle('OK');
      expect(page.topic.value).toBe(HELP_TOPICS[i]);
    }
  });

  it("has the button that does the topic's step before \"Close\" on three topics (RELAY step 96r2, L4)", () => {
    expect(HELP_ACTIONS).toEqual({ add: 'sources', play: 'connection', support: 'report' });
    const { nav, page, ran } = setup();
    page.open();
    for (const topic of HELP_TOPICS) {
      const step = HELP_ACTIONS[topic] ?? null;
      ran.length = 0;
      page.openTopic(topic);
      expect(page.action.value, topic).toBe(step);
      expect(nav.top.zone('actions'), topic).toMatchObject({ count: step === null ? 1 : 2 });
      expect(nav.snapshot(), topic).toMatchObject({ screen: HELP_TOPIC_SCREEN, zone: 'actions', index: 0 });
      if (step !== null) {
        // OK runs the step and leaves the page open; "Close" is the second button.
        nav.handle('OK');
        expect(nav.snapshot().screen, topic).toBe(HELP_TOPIC_SCREEN);
        nav.handle('RIGHT');
        expect(nav.snapshot(), topic).toMatchObject({ zone: 'actions', index: 1 });
      }
      nav.handle('OK');
      expect(nav.snapshot().screen, topic).toBe(HELP_SCREEN);
      expect(ran, topic).toEqual(step === null ? [] : [step]);
    }
    // A step this app has no page for: "Close" alone.
    const none = setup(undefined, ['sources']);
    none.page.openTopic('support');
    expect(none.page.action.value).toBeNull();
    expect(none.nav.top.zone('actions')).toMatchObject({ count: 1 });
    none.nav.handle('OK');
    expect([none.ran, none.nav.snapshot().screen]).toEqual([[], 'settings']);
  });

  it('opens one topic over the player with "Close" alone (RELAY step 96r2, L4): Back and "Close" go back, STOP closes the player too', () => {
    const { nav, page, ran } = setup();
    const stops: string[] = [];
    const open = (): void => page.openOver('play', () => stops.push(nav.snapshot().screen));
    nav.push({ id: 'player', zones: [{ kind: 'list', id: 'card', axis: 'horizontal', count: 3 }] });
    nav.top.focus('card', 2);
    expect(page.over.value).toBe(false);
    for (const key of ['BACK', 'OK'] as const) {
      open();
      expect([page.over.value, page.topic.value, page.action.value]).toEqual([true, 'play', null]);
      expect(nav.snapshot()).toMatchObject({ screen: HELP_TOPIC_SCREEN, index: 0 });
      expect(nav.top.zone('actions')).toMatchObject({ count: 1 });
      nav.handle(key);
      expect(nav.snapshot(), key).toMatchObject({ screen: 'player', zone: 'card', index: 2 });
    }
    expect([ran, stops]).toEqual([[], []]);
    // STOP: the page is gone when the player closes.
    open();
    nav.handle('STOP');
    expect(stops).toEqual(['player']);
    // The player closing, or its card going, takes the page with it, once.
    open();
    page.closeOver();
    expect(nav.snapshot().screen).toBe('player');
    page.closeOver();
    expect(nav.snapshot().screen).toBe('player');
    nav.pop();
    // From Help's own list STOP does nothing, and the player has no page to close.
    page.openTopic('play');
    expect([page.over.value, page.action.value]).toEqual([false, 'connection']);
    nav.handle('STOP');
    page.closeOver();
    expect(nav.snapshot().screen).toBe(HELP_TOPIC_SCREEN);
    expect(stops).toHaveLength(1);
  });
});

describe('the help words', () => {
  const kinds = (blocks: readonly HelpBlock[]): string => blocks.map((b) => b.kind).join(',');

  it('names live pause and the minute back among the keys, after Info, in every language (RELAY step 96o2, W1)', () => {
    const terms = (help: Readonly<Record<HelpTopic, HelpTopicText>>): string[] => help.keys.blocks.map((b) => (b.kind === 'item' ? b.term : ''));
    expect(terms(englishHelp(helpNames(en))).slice(4, 7)).toEqual(['Info', 'Play/Pause', 'Left']);
    expect(terms(arabicHelp(helpNames(ar))).slice(4, 7)).toEqual(['Info', 'تشغيل/إيقاف مؤقت', 'يسار']);
    const fr = appI18n('fr-CA', { isolate: false });
    const es = appI18n('es-US', { isolate: false });
    expect(terms(frenchHelp(helpNames(fr))).slice(4, 7)).toEqual(['Info', 'Lecture/Pause', 'Gauche']);
    expect(terms(spanishHelp(helpNames(es))).slice(4, 7)).toEqual(['Info', 'Reproducir/Pausa', 'Izquierda']);
    // The line for OK on the timeline names the channel badge's word.
    const play = englishHelp(helpNames(en)).keys.blocks[5]!;
    expect(play.kind === 'item' && play.text).toContain(en.t('badge.catchUp'));
  });

  it("splits yellow's two jobs: the last channel on a channel, the phone remote on the list (RELAY step 96o3, W2)", () => {
    const items = (help: Readonly<Record<HelpTopic, HelpTopicText>>): string[][] => help.keys.blocks.slice(7, 9).map((b) => (b.kind === 'item' ? [b.term, b.text] : []));
    const fr = appI18n('fr-CA', { isolate: false });
    const es = appI18n('es-US', { isolate: false });
    const lines = [
      [items(englishHelp(helpNames(en))), 'Yellow', 'Phone remote'],
      [items(arabicHelp(helpNames(ar))), 'الأصفر', 'التحكم بالهاتف'],
      [items(frenchHelp(helpNames(fr))), 'Jaune', 'télécommande par téléphone'],
      [items(spanishHelp(helpNames(es))), 'Amarillo', 'control por teléfono'],
    ] as const;
    for (const [[last, remote], yellow, name] of lines) {
      expect(last![0]!.startsWith(yellow) && last![0] !== yellow).toBe(true);
      expect([remote![0], remote![1]!.includes(name)]).toEqual([yellow, true]);
    }
  });

  it('has every topic in both languages with the same blocks in the same order', () => {
    for (const topic of HELP_TOPICS) {
      const e = helpTopic('en', helpNames(en), topic);
      const a = helpTopic('ar', helpNames(ar), topic);
      expect(e.title.length).toBeGreaterThan(0);
      expect(a.title.length).toBeGreaterThan(0);
      expect(kinds(a.blocks)).toBe(kinds(e.blocks));
      // Codes are never translated.
      const codes = (blocks: readonly HelpBlock[]): string[] => blocks.filter((b) => b.kind === 'item' && b.ltr).map((b) => (b as { term: string }).term);
      expect(codes(a.blocks)).toEqual(codes(e.blocks));
      expect(a.title).not.toBe(e.title);
      expect(a.hint).not.toBe(e.hint);
    }
  });

  it("gives Lablo's support address, public on purpose (info@lablo.net since step 34)", () => {
    expect(SUPPORT_EMAIL).toBe('info@lablo.net');
  });

  it('writes the Arabic in Arabic', () => {
    for (const topic of HELP_TOPICS) {
      const text = helpTopic('ar', helpNames(ar), topic);
      expect(hasArabic(text.title)).toBe(true);
      for (const b of text.blocks) if (b.kind === 'p') expect(hasArabic(b.text)).toBe(true);
    }
  });

  it('explains every code the error card can show', () => {
    const errors: PlaybackError[] = [
      { kind: 'network', code: 'X' },
      { kind: 'timeout', code: 'X' },
      { kind: 'stall', code: 'X' },
      { kind: 'unsupported', code: 'X' },
      { kind: 'decode', code: 'X' },
      { kind: 'app', code: 'X' },
      { kind: 'http', code: 'X' },
      { kind: 'http', code: 'X', status: 404 },
    ];
    const shown = new Set<string>([BLOCKED_CODE]);
    for (const error of errors) {
      shown.add(classifyFailure({ error, online: true }).code);
      shown.add(classifyFailure({ error, online: false }).code);
    }
    const account = { auth: true, status: 'Active', expDate: null, activeCons: 0, maxConnections: 1 };
    const problems = [{ ...account, auth: false }, { ...account, status: 'Expired' }, { ...account, status: 'Banned' }, { ...account, activeCons: 1 }];
    for (const a of problems) shown.add(classifyFailure({ error: errors[0]!, online: true, account: a }).code);
    const explained = new Set<string>();
    for (const topic of HELP_TOPICS) {
      for (const b of helpTopic('en', helpNames(en), topic).blocks) if (b.kind === 'item' && b.ltr) explained.add(b.term);
    }
    for (const code of shown) {
      // `PRV-HTTP-404` is explained with `PRV-HTTP`: the number after it is the server's answer.
      const term = code.indexOf('PRV-HTTP') === 0 ? 'PRV-HTTP' : code;
      expect(explained.has(term), code).toBe(true);
    }
    // ... and nothing else is explained that the app never shows.
    for (const term of explained) {
      const known = shown.has(term) || (term === 'PRV-HTTP' && shown.has('PRV-HTTP-404'));
      expect(known, term).toBe(true);
    }
  });

  it("quotes the screen's own words for the rows and buttons it names", () => {
    const names = helpNames(en);
    expect(names).toMatchObject({ sources: 'Sources', addPhone: 'Add from your phone', connection: 'Check the connection', report: 'Send a report', watching: "Who's watching?", profiles: 'Profiles', phones: 'Family helpers' });
    // Every name is a word of the catalogs, never a key that is not in (en-viewers.js's words come later).
    for (const name of Object.keys(HELP_NAMES) as (keyof HelpNames)[]) expect(names[name], name).not.toBe(HELP_NAMES[name]);
    const add = helpTopic('en', names, 'add').blocks.map((b) => (b.kind === 'p' ? b.text : '')).join(' ');
    expect(add).toContain('“Sources”');
    expect(add).toContain('“Add from your phone”');
    const arNames = helpNames(ar);
    const arAdd = helpTopic('ar', arNames, 'add').blocks.map((b) => (b.kind === 'p' ? b.text : '')).join(' ');
    expect(arAdd).toContain(`«${arNames.addPhone}»`);
    const support = helpTopic('en', names, 'support').blocks.map((b) => (b.kind === 'p' ? b.text : '')).join(' ');
    expect(support).toContain('“Send a report”');
  });
});

describe('the help in French and Spanish (RELAY step 84e1)', () => {
  const NBSP = String.fromCharCode(0xa0);
  const LANGUAGES = [
    { tag: 'fr-CA', language: 'fr', help: frenchHelp, open: `«${NBSP}`, close: `${NBSP}»` },
    { tag: 'es-US', language: 'es', help: spanishHelp, open: '“', close: '”' },
  ] as const;
  beforeAll(() => {
    // As once fr.js and es.js are in (./language-files.ts keeps each language's help with its catalog).
    LOADED.fr = FR;
    LOADED.es = ES;
    HELP.fr = frenchHelp;
    HELP.es = spanishHelp;
  });
  afterAll(() => {
    delete LOADED.fr;
    delete LOADED.es;
    delete HELP.fr;
    delete HELP.es;
  });

  /** Every string a topic shows: its title, its line and each block's words (a key's or a code's term too). */
  function strings(text: HelpTopicText): string[] {
    const out = [text.title, text.hint];
    for (const b of text.blocks) {
      if (b.kind === 'item') out.push(b.term, b.text);
      else if (b.kind === 'code') out.push(b.text, b.none);
      else out.push(b.text);
    }
    return out;
  }

  it("has every topic with English's blocks in the same order, its codes untranslated and every line its own", () => {
    for (const { tag, language } of LANGUAGES) {
      const i18n = appI18n(tag, { isolate: false });
      for (const topic of HELP_TOPICS) {
        const e = helpTopic('en', helpNames(en), topic);
        const t = helpTopic(language, helpNames(i18n), topic);
        expect(t.blocks.map((b) => b.kind).join(','), `${language} ${topic}`).toBe(e.blocks.map((b) => b.kind).join(','));
        expect(t.title, `${language} ${topic}`).not.toBe(e.title);
        expect(t.hint, `${language} ${topic}`).not.toBe(e.hint);
        for (let i = 0; i < t.blocks.length; i++) {
          const a = t.blocks[i]!;
          const b = e.blocks[i]!;
          if (a.kind === 'item' && b.kind === 'item') {
            expect(a.ltr).toBe(b.ltr);
            // Codes are never translated; a key's meaning always is.
            if (a.ltr) expect(a.term).toBe(b.term);
            expect(a.text, `${language} ${topic} ${i}`).not.toBe(b.text);
          } else if (a.kind === 'code' && b.kind === 'code') {
            expect(a.text).not.toBe(b.text);
            expect(a.none).not.toBe(b.none);
          } else {
            expect((a as { text: string }).text, `${language} ${topic} ${i}`).not.toBe((b as { text: string }).text);
          }
        }
      }
    }
  });

  it('names the codes in the topics’ lines, in every language', () => {
    const all: readonly { language: 'en' | 'ar' | 'fr' | 'es'; tag: string }[] = [{ language: 'en', tag: 'en-US' }, { language: 'ar', tag: 'ar-SA' }, ...LANGUAGES];
    for (const { language, tag } of all) {
      const hint = helpTopic(language, helpNames(appI18n(tag, { isolate: false })), 'codes').hint;
      for (const code of ['PRV-AUTH', 'NET-OFFLINE']) expect(hint, language).toContain(code);
    }
  });

  it('names its own topics and the licence\'s buttons as the screen does, in every language (RELAY step 96r1)', () => {
    // The catalogs write straight apostrophes, the help curly ones.
    const curly = (s: string): string => s.split("'").join('’');
    const all = [{ tag: 'en-US', language: 'en', help: englishHelp, open: '“', close: '”' }, { tag: 'ar-SA', language: 'ar', help: arabicHelp, open: '«', close: '»' }, ...LANGUAGES] as const;
    for (const { tag, language, help, open, close } of all) {
      const { t } = appI18n(tag, { isolate: false });
      const texts = help(helpNames(appI18n(tag, { isolate: false })));
      const words = (topic: HelpTopic): string => strings(texts[topic]).join(' ');
      expect(words('play'), language).toContain(`${open}${texts.codes.title}${close}`);
      expect(words('licence'), language).toContain(`${open}${texts.support.title}${close}`);
      for (const key of ['lock.have', 'licence.addTv', 'licence.tvs'] as const) expect(words('licence'), `${language} ${key}`).toContain(`${open}${curly(t(key))}${close}`);
      // The two licences by the names the Buy screen gives them.
      for (const key of ['licence.one', 'licence.home'] as const) {
        const name = language === 'en' ? (key === 'licence.one' ? 'One licence' : 'Home licence') : t(key);
        expect(words('licence'), `${language} ${key}`).toContain(name);
      }
    }
  });

  it("quotes the screen's own words for the rows and buttons it names, in the language's quotation marks", () => {
    for (const { tag, language, open, close } of LANGUAGES) {
      const i18n = appI18n(tag, { isolate: false });
      const names = helpNames(i18n);
      expect(names.addPhone).toBe(i18n.t('sources.addPhone'));
      expect(names.addPhone).not.toBe(helpNames(en).addPhone);
      const words = (topic: HelpTopic): string =>
        helpTopic(language, names, topic)
          .blocks.map((b) => (b.kind === 'p' ? b.text : ''))
          .join(' ');
      expect(words('add'), language).toContain(`${open}${names.sources}${close}`);
      expect(words('add'), language).toContain(`${open}${names.addPhone}${close}`);
      expect(words('play'), language).toContain(`${open}${names.connection}${close}`);
      expect(words('support'), language).toContain(`${open}${names.report}${close}`);
    }
    // Each name is put in, quoted, wherever English puts it (marks, since a catalog's word can match a typed one: "Sources").
    const marks = helpNamesBy((_, name) => `${name}-MARK`);
    // A term that is the name alone stands without marks ("What Lablo can do").
    const times = (texts: ReturnType<HelpTexts>, mark: string, quoted: string): number => {
      let n = 0;
      for (const topic of HELP_TOPICS) for (const s of strings(texts[topic])) n += s === mark ? 1 : s.split(quoted).length - 1;
      return n;
    };
    // ... and nowhere else: every mark is quoted or a term.
    const bare = (texts: ReturnType<HelpTexts>, mark: string): number => HELP_TOPICS.reduce((n, topic) => n + strings(texts[topic]).reduce((m, s) => m + s.split(mark).length - 1, 0), 0);
    for (const { language, help, open, close } of LANGUAGES) {
      for (const name of Object.keys(HELP_NAMES) as (keyof HelpNames)[]) {
        const english = times(englishHelp(marks), marks[name], `“${marks[name]}”`);
        expect(english, name).toBeGreaterThan(0);
        expect(times((help as HelpTexts)(marks), marks[name], `${open}${marks[name]}${close}`), `${language} ${name}`).toBe(english);
        expect(bare((help as HelpTexts)(marks), marks[name]), `${language} ${name}`).toBe(english);
      }
    }
  });

  it('follows each language’s typography: curly marks only; French « » and a no-break space before a colon, Spanish “ ” and none', () => {
    const marks = helpNamesBy(() => 'N');
    for (const { language, help } of LANGUAGES) {
      const texts = (help as HelpTexts)(marks);
      for (const topic of HELP_TOPICS) {
        for (const s of strings(texts[topic])) {
          expect(s.indexOf("'"), `${language} ${topic}: ${s}`).toBe(-1);
          expect(s.indexOf('"'), `${language} ${topic}: ${s}`).toBe(-1);
          expect(s.indexOf('${'), s).toBe(-1);
          expect(s.indexOf('undefined'), s).toBe(-1);
          for (let i = 0; i < s.length; i++) {
            const c = s.charAt(i);
            if (language === 'fr') {
              if (c === ':' || c === '»') expect(s.charAt(i - 1), `${topic}: ${s}`).toBe(NBSP);
              if (c === '«') expect(s.charAt(i + 1), `${topic}: ${s}`).toBe(NBSP);
              if (c === ';' || c === '!' || c === '?') expect(s.charAt(i - 1), `${topic}: ${s}`).not.toBe(' ');
            } else {
              expect(c === NBSP || c === '«' || c === '»', `${topic}: ${s}`).toBe(false);
              if (c === ':') expect(s.charAt(i - 1), `${topic}: ${s}`).not.toBe(' ');
            }
          }
        }
      }
    }
  });

  it("draws the page's language: its help once its file is in, else English's", () => {
    const fr = appI18n('fr-CA', { isolate: false });
    expect(topicText(fr, 'add').title).toBe(frenchHelp(helpNames(fr)).add.title);
    const support = HelpTopicView({ i18n: fr, topic: 'support', report: null, button: () => idle });
    expect(textOf(byTestId(support, 'help-mail')[0])).toBe(`Écrivez-nous à ${SUPPORT_EMAIL}`);
    const es = appI18n('es-US', { isolate: false });
    expect(textOf(walk(HelpListView({ i18n: es, item: () => idle, top: 3 })).find((v) => propsOf(v)['data-testid'] === 'help-topic-keys'))).toBe(
      `${spanishHelp(helpNames(es)).keys.title}${spanishHelp(helpNames(es)).keys.hint}`,
    );
    // A language whose help is not in reads English, as its catalog would; with no help in at all, an empty page.
    delete HELP.fr;
    try {
      expect(helpTopic('fr', helpNames(fr), 'keys')).toEqual(englishHelp(helpNames(fr)).keys);
      const english = HELP.en;
      delete HELP.en;
      try {
        expect(helpTopic('fr', helpNames(fr), 'keys')).toEqual({ title: '', hint: '', blocks: [] });
      } finally {
        HELP.en = english;
      }
    } finally {
      HELP.fr = frenchHelp;
    }
    // English and Arabic come from their own files too (the test setup keeps them as main and ar.js would).
    expect(HELP.en).toBe(englishHelp);
    expect(HELP.ar).toBe(arabicHelp);
  });
});

describe('the help view', () => {
  it('lists the topics with their lines', () => {
    const root = HelpListView({ i18n: en, item: () => idle });
    expect(textOf(byTestId(root, 'help-topic-add')[0])).toBe('Add a playlist or a loginYour provider’s link or login, from your phone');
    expect(textOf(walk(root).find((v) => v.type === 'h1'))).toBe('Help');
    expect(propsOf(walk(root).find((v) => propsOf(v)['role'] === 'menu'))).toMatchObject({ 'data-count': HELP_TOPICS.length });
    // The window's rows only, from `top`, with a chevron at each end that has more (the settings list's).
    const rows = (view: unknown): string[] => walk(view).map((v) => String(propsOf(v)['data-testid'] ?? '')).filter((id) => id.indexOf('help-topic-') === 0);
    expect(rows(root)).toEqual(HELP_TOPICS.slice(0, SETTINGS_VISIBLE).map((topic) => `help-topic-${topic}`));
    expect([byTestId(root, 'help-more-up').length, byTestId(root, 'help-more-down').length]).toEqual([0, 1]);
    const asked: number[] = [];
    const end = HelpListView({ i18n: en, item: (i) => (asked.push(i), idle), top: 3, at: 9 });
    expect(rows(end)).toEqual(HELP_TOPICS.slice(3).map((topic) => `help-topic-${topic}`));
    expect(asked).toEqual([3, 4, 5, 6, 7, 8, 9]);
    expect([byTestId(end, 'help-more-up').length, byTestId(end, 'help-more-down').length]).toEqual([1, 0]);
    expect(rows(HelpListView({ i18n: en, item: () => idle, topics: ['add', 'keys'] }))).toEqual(['help-topic-add', 'help-topic-keys']);
    const arabic = HelpListView({ i18n: ar, item: () => idle });
    expect(textOf(walk(arabic).find((v) => v.type === 'h1'))).toBe('المساعدة');
  });

  it('draws the error codes left to right, each with its meaning', () => {
    const root = HelpTopicView({ i18n: ar, topic: 'codes', report: null, button: () => idle });
    const items = walk(root).filter((v) => String(propsOf(v)['data-testid'] ?? '').indexOf('help-item-') === 0);
    expect(items).toHaveLength(13);
    const term = walk(items[0]).find((v) => String(propsOf(v)['class'] ?? '').indexOf('help__term') !== -1);
    expect(propsOf(term)['dir']).toBe('ltr');
    expect(textOf(term)).toBe('PRV-AUTH');
  });

  it('shows the address, and the support code when the report gave one', () => {
    const none = HelpTopicView({ i18n: en, topic: 'support', report: null, button: () => idle });
    expect(textOf(byTestId(none, 'help-mail')[0])).toBe(`Write to ${SUPPORT_EMAIL}`);
    expect(textOf(byTestId(none, 'help-code')[0])).toBe('No code yet.');
    expect(byTestId(none, 'help-code-value')).toHaveLength(0);
    const given = HelpTopicView({ i18n: en, topic: 'support', report: { state: 'sent', code: 'K7Q2-M9XA' }, button: () => idle });
    expect(textOf(byTestId(given, 'help-code')[0])).toBe('Your support code K7Q2-M9XA');
    expect(propsOf(byTestId(given, 'help-code-value')[0])['dir']).toBe('ltr');
    // The page sends the report too (step 96r2): it says so while it goes, and why it didn't.
    const said = (report: ReportState): [string, unknown] => {
      const line = byTestId(HelpTopicView({ i18n: en, topic: 'support', report, button: () => idle }), 'help-code')[0];
      return [textOf(line), propsOf(line)['class']];
    };
    expect(said({ state: 'idle' })).toEqual(['No code yet.', 'help__p help__none']);
    expect(said({ state: 'sending' })).toEqual(['Sending…', 'help__p help__none']);
    expect(said({ state: 'failed' })).toEqual(["Couldn't send it. Check your internet connection and try again.", 'help__p help__warn']);
    const arabic = HelpTopicView({ i18n: ar, topic: 'support', report: null, button: () => idle });
    expect(textOf(byTestId(arabic, 'help-mail')[0])).toBe(`راسلنا على ${SUPPORT_EMAIL}`);
    // The address is left to right in both languages, and the Arabic names the report row as the screen does.
    const address = walk(arabic).filter((v) => String(propsOf(v)['class'] ?? '') === 'help__address');
    expect(address).toHaveLength(1);
    expect(propsOf(address[0])['dir']).toBe('ltr');
    const sentence = helpTopic('ar', helpNames(ar), 'support').blocks.map((b) => (b.kind === 'p' ? b.text : '')).join(' ');
    expect(sentence).toContain(`«${helpNames(ar).report}»`);
  });

  it('puts the pseudo-locale through the same pseudo-localizer as the catalogs, but never a code', () => {
    const text = topicText(xa, 'codes');
    expect(text.title.charAt(0)).toBe('[');
    const first = text.blocks[0]!;
    expect(first.kind === 'item' && first.term).toBe('PRV-AUTH');
    expect(first.kind === 'item' && first.text.charAt(0)).toBe('[');
    expect(topicText(en, 'codes').title).toBe('Error codes');
  });

  it('closes with one primary button', () => {
    const asked: number[] = [];
    const root = HelpTopicView({ i18n: en, topic: 'keys', report: null, button: (i) => (asked.push(i), idle) });
    expect(asked).toEqual([0]);
    expect(propsOf(byButton(root, 'help-close'))).toMatchObject({ label: 'Close', variant: 'primary' });
    expect(byButton(root, 'help-action')).toBeUndefined();
    expect(propsOf(byTestId(root, 'help-page')[0])).toMatchObject({ 'data-topic': 'keys' });
    const topics: HelpTopic[] = HELP_TOPICS.slice();
    expect(topics).toContain('keys');
  });

  it("draws the topic's own button first, in its words, and \"Close\" after it (RELAY step 96r2)", () => {
    const words = (i18n: typeof en, action: HelpAction): unknown[] => {
      const asked: number[] = [];
      const root = HelpTopicView({ i18n, topic: 'add', report: null, action, button: (i) => (asked.push(i), idle) });
      const buttons = walk(root).filter((v) => typeof propsOf(v)['testId'] === 'string');
      expect(asked).toEqual([0, 1]);
      expect(buttons.map((v) => propsOf(v)['testId'])).toEqual(['help-action', 'help-close']);
      expect(buttons.map((v) => propsOf(v)['variant'])).toEqual(['primary', undefined]);
      return buttons.map((v) => propsOf(v)['label']);
    };
    expect(words(en, 'sources')).toEqual(['Open Sources', 'Close']);
    expect(words(en, 'connection')).toEqual(['Check the connection', 'Close']);
    expect(words(en, 'report')).toEqual(['Send a report', 'Close']);
    expect(words(ar, 'report')).toEqual(['إرسال تقرير', 'إغلاق']);
  });

  it('says beside "Close" how to turn a page in parts, and turns it for the pointer (RELAY step 96r1)', () => {
    const view = (part: number, parts: number, turned: number[] = []): VNode | undefined => byTestId(HelpTopicView({ i18n: en, topic: 'codes', report: null, button: () => idle, part, parts, turn: (by) => void turned.push(by) }), 'help-turn')[0];
    expect(view(0, 1)).toBeUndefined();
    expect(textOf(view(0, 3))).toBe('Press Down for more');
    expect(textOf(view(1, 3))).toBe('Press Down for more');
    expect(textOf(view(2, 3))).toBe('Press Up to go back');
    const turned: number[] = [];
    (propsOf(view(0, 2, turned))['onClick'] as () => void)();
    (propsOf(view(1, 2, turned))['onClick'] as () => void)();
    expect(turned).toEqual([1, -1]);
  });
});
