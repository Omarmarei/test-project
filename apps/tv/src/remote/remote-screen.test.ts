import type { VNode } from 'preact';
import type { QrMatrix } from '@lablo/core';
import type { ItemBinding } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../i18n';
import { QrCode } from '../pairing/PairPage';
import type { RemoteView } from './companion';
import { RemoteContent } from './RemoteScreen';

// RELAY step 78a1: the phone remote's screen as drawn, each view in English and Arabic; step 78a2b's typed code and question.

const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });
/** An Arabic letter (U+0600 to U+06FF). */
const ARABIC = new RegExp('[' + String.fromCharCode(0x600) + '-' + String.fromCharCode(0x6ff) + ']');
const idle: ItemBinding = { state: 'idle', onHover: () => undefined, onPress: () => undefined } as unknown as ItemBinding;
const LINK = 'http://api.test/r#r=' + 'R'.repeat(21) + 'A&k=' + 'K'.repeat(42) + 'A';
const QR: QrMatrix = { size: 25, version: 2, level: 'M', mask: 0, rows: ['1'.repeat(25)] };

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
const textOf = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || typeof node !== 'object' || !('props' in node)) return '';
  return textOf((node as VNode).props.children);
};
const buttonsOf = (tree: unknown) =>
  walk(tree)
    .filter((v) => typeof propsOf(v)['testId'] === 'string')
    .map((b) => [propsOf(b)['testId'], propsOf(b)['label'], propsOf(b)['variant']]);
const draw = (i18n: typeof en, view: RemoteView) => RemoteContent({ i18n, view, button: () => idle });
const words = (tree: unknown): string[] =>
  walk(tree)
    .filter((v) => v.type === 'p')
    .map(textOf);
const rootOf = (tree: unknown) => {
  const root = propsOf(tree);
  return [root['data-testid'], root['data-view'], root['data-link'], root['data-up'], root['data-phone'], root['data-failure'], root['data-why'], root['data-code'], root['data-sas']];
};

describe("the phone remote's screen as drawn", () => {
  it("shows the QR of the phone page's link with the steps; the state follows the TV's link and the phone", () => {
    for (const i18n of [en, ar]) {
      const waiting = draw(i18n, { kind: 'code', link: LINK, qr: QR, up: true, phone: false, typed: null });
      expect(rootOf(waiting)).toEqual(['remote', 'code', LINK, 'true', 'false', '', '', '', '']);
      expect(textOf(byTestId(waiting, 'remote-title'))).toBe(i18n.t('remote.title'));
      expect(words(waiting)).toEqual([i18n.t('remote.what'), i18n.t('pair.scan', { qr: 'QR' }), i18n.t('pair.waiting'), i18n.t('remote.private')]);
      const qr = walk(waiting).find((v) => v.type === QrCode)!;
      expect(propsOf(qr)['code']).toEqual({ qr: QR, typed: i18n.t('remote.title') });
      expect(propsOf(byTestId(waiting, 'remote-state')[0])['class']).toBe('pair__state');
      expect(buttonsOf(waiting)).toEqual([['remote-done', i18n.t('pair.done'), undefined]]);
      const joining = draw(i18n, { kind: 'code', link: LINK, qr: QR, up: true, phone: true, typed: null });
      expect(rootOf(joining)[4]).toBe('true');
      expect(textOf(byTestId(joining, 'remote-state'))).toBe(i18n.t('remote.joining'));
      const down = draw(i18n, { kind: 'code', link: LINK, qr: QR, up: false, phone: true, typed: null });
      expect(rootOf(down)[3]).toBe('false');
      expect(textOf(byTestId(down, 'remote-state'))).toBe(i18n.t('remote.reconnecting'));
      expect(propsOf(byTestId(down, 'remote-state')[0])['class']).toBe('pair__state pair__state--trouble');
    }
  });

  it("adds the typed code under the QR's steps: pairing's address line and the code in two groups, left to right (step 78a2b)", () => {
    for (const i18n of [en, ar]) {
      const tree = draw(i18n, { kind: 'code', link: LINK, qr: QR, up: true, phone: false, typed: { code: 'ABCD2345', address: 'api.test/r' } });
      expect(rootOf(tree)).toEqual(['remote', 'code', LINK, 'true', 'false', '', '', 'ABCD2345', '']);
      expect(words(tree)).toEqual([i18n.t('remote.what'), i18n.t('pair.scan', { qr: 'QR' }), i18n.t('pair.open'), 'api.test/r', i18n.t('pair.enter'), 'ABCD 2345', i18n.t('pair.waiting'), i18n.t('remote.private')]);
      for (const id of ['remote-address', 'remote-code']) {
        const p = propsOf(byTestId(tree, id)[0]);
        expect([p['dir'], p['translate']], id).toEqual(['ltr', false]);
      }
      expect(buttonsOf(tree)).toEqual([['remote-done', i18n.t('pair.done'), undefined]]);
    }
  });

  it('asks about a phone that came with the typed code: the six digits, left to right; "Allow" leads (step 78a2b)', () => {
    for (const i18n of [en, ar]) {
      const tree = draw(i18n, { kind: 'allow', sas: '042917' });
      expect(rootOf(tree)).toEqual(['remote', 'allow', '', '', '', '', '', '', '042917']);
      expect(textOf(byTestId(tree, 'remote-title'))).toBe(i18n.t('remote.allowTitle'));
      expect(words(tree)).toEqual([i18n.t('remote.allowBody'), '042 917']);
      expect(propsOf(byTestId(tree, 'remote-sas')[0])['dir']).toBe('ltr');
      expect(buttonsOf(tree)).toEqual([
        ['remote-allow', i18n.t('remote.allow'), 'primary'],
        ['remote-refuse', i18n.t('remote.refuse'), undefined],
      ]);
    }
  });

  it('shows the spinner while the room opens', () => {
    for (const i18n of [en, ar]) {
      const tree = draw(i18n, { kind: 'opening' });
      expect(rootOf(tree)).toEqual(['remote', 'opening', '', '', '', '', '', '', '']);
      expect(words(tree)).toEqual([i18n.t('pair.opening')]);
      expect(buttonsOf(tree)).toEqual([['remote-done', i18n.t('pair.done'), undefined]]);
    }
  });

  it('says why there is no room, the wait after too many first; "Try again" leads', () => {
    for (const i18n of [en, ar]) {
      const network = draw(i18n, { kind: 'unavailable', failure: 'network', retryMs: null });
      expect(rootOf(network)).toEqual(['remote', 'unavailable', '', '', '', 'network', '', '', '']);
      expect(textOf(byTestId(network, 'remote-error'))).toBe(i18n.t('remote.unavailable'));
      expect(buttonsOf(network)).toEqual([
        ['remote-retry', i18n.t('loading.retry'), 'primary'],
        ['remote-done', i18n.t('pair.done'), undefined],
      ]);
      const rate = draw(i18n, { kind: 'unavailable', failure: 'rate', retryMs: 60000 });
      expect(textOf(byTestId(rate, 'remote-error'))).toBe(i18n.t('pair.rate'));
      const link = draw(i18n, { kind: 'unavailable', failure: 'link', retryMs: null });
      expect(textOf(byTestId(link, 'remote-error'))).toBe(i18n.t('remote.unavailable'));
    }
  });

  it('says where a taken phone is, under "Phone connected"; "Done" leads', () => {
    for (const i18n of [en, ar]) {
      const here = draw(i18n, { kind: 'paired', up: true, phone: 'here' });
      expect(rootOf(here)).toEqual(['remote', 'paired', '', 'true', 'here', '', '', '', '']);
      expect(textOf(byTestId(here, 'remote-title'))).toBe(i18n.t('remote.connected'));
      expect(words(here)).toEqual([i18n.t('remote.connectedBody')]);
      expect(propsOf(byTestId(here, 'remote-state')[0])['class']).toBe('pair__text');
      expect(buttonsOf(here)).toEqual([
        ['remote-done', i18n.t('pair.done'), 'primary'],
        ['remote-new-code', i18n.t('pair.newCode'), undefined],
        ['remote-disconnect', i18n.t('remote.disconnect'), undefined],
      ]);
      const cases: Array<[RemoteView, string]> = [
        [{ kind: 'paired', up: true, phone: 'away' }, i18n.t('remote.away')],
        [{ kind: 'paired', up: true, phone: 'left' }, i18n.t('remote.left')],
        [{ kind: 'paired', up: false, phone: 'here' }, i18n.t('remote.reconnecting')],
        [{ kind: 'paired', up: false, phone: 'left' }, i18n.t('remote.reconnecting')],
      ];
      for (const [view, text] of cases) {
        const tree = draw(i18n, view);
        expect(textOf(byTestId(tree, 'remote-state'))).toBe(text);
        expect(propsOf(byTestId(tree, 'remote-state')[0])['class']).toBe('pair__text remote__notice');
      }
    }
  });

  it("says the room's end: its time or a room gone, else the remote stopped; \"New code\" leads", () => {
    for (const i18n of [en, ar]) {
      for (const why of ['time', 'gone'] as const) {
        const tree = draw(i18n, { kind: 'ended', why });
        expect(rootOf(tree)).toEqual(['remote', 'ended', '', '', '', '', why, '', '']);
        expect(textOf(byTestId(tree, 'remote-ended'))).toBe(i18n.t('remote.ended'));
      }
      for (const why of ['taken', 'refused', 'failed'] as const) expect(textOf(byTestId(draw(i18n, { kind: 'ended', why }), 'remote-ended'))).toBe(i18n.t('remote.stopped'));
      expect(buttonsOf(draw(i18n, { kind: 'ended', why: 'time' }))).toEqual([
        ['remote-new-code', i18n.t('pair.newCode'), 'primary'],
        ['remote-done', i18n.t('pair.done'), undefined],
      ]);
    }
  });

  it('has its own words in each language: Arabic for every remote word', () => {
    const keys = [
      'remote.title',
      'remote.what',
      'remote.joining',
      'remote.reconnecting',
      'remote.private',
      'remote.connected',
      'remote.connectedBody',
      'remote.away',
      'remote.left',
      'remote.unavailable',
      'remote.ended',
      'remote.stopped',
      'remote.disconnect',
      'remote.allowTitle',
      'remote.allowBody',
      'remote.allow',
      'remote.refuse',
    ] as const;
    for (const key of keys) {
      expect(en.t(key)).not.toBe(key);
      expect(ARABIC.test(ar.t(key)), key).toBe(true);
    }
    // The phone page's name for the feature (apps/web's catalog).
    expect(ar.t('remote.title')).toBe('التحكم بالهاتف');
  });
});
