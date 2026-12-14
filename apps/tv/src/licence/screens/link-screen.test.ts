import type { VNode } from 'preact';
import type { PairCode } from '@lablo/data/client';
import type { ItemBinding } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../../i18n';
import { QrCode } from '../../pairing/PairPage';
import type { LinkView } from './link';
import { LinkContent } from './LinkScreen';

// RELAY step 73b2a: "Add this TV to your Lablo code" as drawn, in English and Arabic.

const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });
/** An Arabic letter (U+0600 to U+06FF). */
const ARABIC = new RegExp('[' + String.fromCharCode(0x600) + '-' + String.fromCharCode(0x6ff) + ']');
const idle: ItemBinding = { state: 'idle', onHover: () => undefined, onPress: () => undefined } as unknown as ItemBinding;
const CODE: PairCode = { code: 'K7M2X9QA', exp: 1, link: 'http://api.test/p#c=K7M2X9QA&k=KEY&p=link', typed: 'api.test/p', qr: { size: 25, version: 2, level: 'M', mask: 0, rows: ['1'.repeat(25)] } };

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
    .map((b) => [propsOf(b)['testId'], propsOf(b)['label']]);
const variantsOf = (tree: unknown) =>
  walk(tree)
    .filter((v) => typeof propsOf(v)['testId'] === 'string')
    .map((b) => propsOf(b)['variant']);
const draw = (i18n: typeof en, view: LinkView, sent: Parameters<typeof LinkContent>[0]['sent'] = null) => LinkContent({ i18n, view, sent, button: () => idle });

describe('the link screen as drawn', () => {
  it('shows the code in two groups and the QR code, left to right in both languages, with the phone’s steps', () => {
    for (const i18n of [en, ar]) {
      const tree = draw(i18n, { kind: 'code', code: CODE, trouble: false, note: null });
      const root = propsOf(tree);
      expect([root['data-testid'], root['data-view'], root['data-code'], root['data-trouble'], root['data-sent']]).toEqual(['licence-link', 'code', 'K7M2X9QA', 'false', '']);
      expect(textOf(byTestId(tree, 'licence-link-title'))).toBe(i18n.t('licence.linkTitle'));
      const code = byTestId(tree, 'licence-link-code')[0];
      expect(textOf(code)).toBe('K7M2 X9QA');
      expect([propsOf(code)['dir'], propsOf(code)['translate']]).toEqual(['ltr', false]);
      const address = byTestId(tree, 'licence-link-address')[0];
      expect([textOf(address), propsOf(address)['dir']]).toEqual(['api.test/p', 'ltr']);
      const words = walk(tree)
        .filter((v) => v.type === 'p')
        .map(textOf);
      // Step 96l2 (T6): the other TV's two steps and the link code first, the phone's route after
      // them; the address under the QR code, beside the steps.
      expect(words).toEqual([
        i18n.t('licence.linkStep1', { n: 1 }),
        i18n.t('licence.linkStep2', { n: 2 }),
        'K7M2 X9QA',
        i18n.t('licence.linkPhoneRoute', { qr: 'QR' }),
        i18n.t('licence.linkPhone'),
        i18n.t('pair.waiting'),
        'api.test/p',
        i18n.t('licence.linkPrivate'),
      ]);
      expect(walk(tree).filter((v) => v.type === QrCode).map((v) => propsOf(v)['code'])).toEqual([CODE]);
      expect(buttonsOf(tree)).toEqual([
        ['licence-link-type', i18n.t('licence.linkType')],
        ['licence-link-close', i18n.t('action.close')],
      ]);
      // "Type the Lablo code instead" is the last resort: no button is primary on the code.
      expect(variantsOf(tree)).toEqual([undefined, undefined]);
    }
    expect(en.t('licence.linkTitle')).toBe('Add this TV to your Lablo code');
    // Step 96l3 (T12): one typing label, here and on the join screen's title.
    for (const i18n of [en, ar]) expect(i18n.t('licence.linkType')).toBe(i18n.t('licence.join'));
    expect(en.t('licence.linkType')).toBe('Type your Lablo code');
    expect([en.t('licence.linkStep1', { n: 1 }), en.t('licence.linkStep2', { n: 2 })]).toEqual(['1. On your other TV: Settings › Licence › Your TVs › Add a TV.', '2. Type this link code there:']);
    // The step numbers follow the digit setting (ADR-011): Western by default, Arabic-Indic when set.
    expect(ar.t('licence.linkStep2', { n: 2 }).startsWith('2.')).toBe(true);
    expect(appI18n('ar-SA', { isolate: false, digits: 'arab' }).t('licence.linkStep2', { n: 2 }).startsWith(String.fromCharCode(0x662) + '.')).toBe(true);
    for (const key of ['licence.linkTitle', 'licence.linkStep1', 'licence.linkStep2', 'licence.linkPhoneRoute', 'licence.linkPhone', 'licence.linkPrivate', 'licence.linkType', 'licence.newLinkCode'] as const) expect(ar.t(key, { n: 1, qr: 'QR' })).toMatch(ARABIC);
  });

  it('says "still trying" and the note over a new code', () => {
    const tree = draw(en, { kind: 'code', code: CODE, trouble: true, note: 'unreadable' });
    expect(propsOf(tree)['data-trouble']).toBe('true');
    expect(textOf(byTestId(tree, 'licence-link-state'))).toBe(en.t('pair.trouble'));
    expect(textOf(byTestId(tree, 'licence-link-note'))).toBe(en.t('pair.unreadable'));
    const opening = draw(en, { kind: 'opening', note: 'unreadable' });
    expect(textOf(byTestId(opening, 'licence-link-note'))).toBe(en.t('pair.unreadable'));
    expect(byTestId(draw(en, { kind: 'opening', note: null }), 'licence-link-note')).toHaveLength(0);
  });

  it('words "no code", the codes’ end, the join running and each notice, with their buttons', () => {
    const rate = draw(en, { kind: 'unavailable', failure: 'rate' });
    expect([textOf(byTestId(rate, 'licence-link-error')), propsOf(byTestId(rate, 'licence-link-error')[0])['data-failure']]).toEqual([en.t('pair.rate'), 'rate']);
    expect(textOf(byTestId(draw(en, { kind: 'unavailable', failure: 'network' }), 'licence-link-error'))).toBe(en.t('pair.unavailable'));
    expect(buttonsOf(rate)).toEqual([
      ['licence-link-retry', en.t('loading.retry')],
      ['licence-link-type', en.t('licence.linkType')],
      ['licence-link-close', en.t('action.close')],
    ]);
    expect(variantsOf(rate)).toEqual(['primary', undefined, undefined]);
    const ended = draw(en, { kind: 'ended' });
    expect(textOf(byTestId(ended, 'licence-link-ended'))).toBe(en.t('pair.ended'));
    expect(buttonsOf(ended).map((b) => b[0])).toEqual(['licence-link-new-code', 'licence-link-type', 'licence-link-close']);
    // Step 96l2 (T6): the link screen's own "Show a new link code", not pairing's "Show a new code".
    expect([buttonsOf(ended)[0]?.[1], variantsOf(ended)]).toEqual(['Show a new link code', ['primary', undefined, undefined]]);
    expect(en.t('pair.newCode')).toBe('Show a new code');
    const joining = draw(ar, { kind: 'joining' }, 'joined');
    expect(textOf(byTestId(joining, 'licence-link-title'))).toBe(ar.t('licence.adding'));
    expect(
      walk(joining)
        .filter((v) => v.type === 'p')
        .map(textOf),
    ).toEqual([ar.t('licence.joiningBody')]);
    expect(propsOf(joining)['data-sent']).toBe('joined');
    expect(buttonsOf(joining)).toEqual([['licence-link-close', ar.t('action.close')]]);
    expect(variantsOf(joining)).toEqual([undefined]);
    const words = { unknown: 'licence.joinUnknown', full: 'licence.joinFull', elsewhere: 'licence.joinElsewhere', failed: 'licence.addFailed' } as const;
    for (const notice of ['unknown', 'full', 'elsewhere', 'failed'] as const) {
      const tree = draw(en, { kind: 'failed', notice });
      expect([propsOf(tree)['data-notice'], textOf(byTestId(tree, 'licence-link-notice'))]).toEqual([notice, en.t(words[notice])]);
      expect(buttonsOf(tree).map((b) => b[0])).toEqual(notice === 'full' ? ['licence-link-see', 'licence-link-new-code', 'licence-link-close'] : ['licence-link-new-code', 'licence-link-type', 'licence-link-close']);
    }
    expect(buttonsOf(draw(en, { kind: 'failed', notice: 'full' }))[0]).toEqual(['licence-link-see', en.t('licence.seeTvs')]);
    expect(variantsOf(draw(en, { kind: 'failed', notice: 'full' }))).toEqual(['primary', undefined, undefined]);
    expect(buttonsOf(draw(ar, { kind: 'failed', notice: 'unknown' }))[0]).toEqual(['licence-link-new-code', ar.t('licence.newLinkCode')]);
  });
});
