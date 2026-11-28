import type { VNode } from 'preact';
import type { ItemBinding } from '@lablo/ui';
import { Button, Dialog } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../i18n';
import { AlertLayer, alertWords } from './AlertApp';
import type { AlertSpec } from './alert-host';

/**
 * The alert as drawn (RELAY step 62a): the root is an assertive live region that is always in
 * the page, the card goes into it, so the TV's screen reader says the card once; the buttons in
 * the alert's order, the first primary.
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

const focused: ItemBinding = { state: 'focused', onHover: () => undefined, onPress: () => undefined };
const idle: ItemBinding = { state: 'idle', onHover: () => undefined, onPress: () => undefined };
const buttons = (root: unknown): Props[] => walk(root).filter((v) => v.type === Button).map((v) => v.props as Props);

const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });

const SPEC: AlertSpec = {
  id: 'reminder-1',
  actions: ['watch', 'dismiss'],
  text: (i18n) =>
    i18n.locale.language === 'ar'
      ? { title: 'يبدأ بعد دقيقة', message: 'الأخبار على القناة 1', labels: ['شاهد', 'تجاهل'] }
      : { title: 'Starts in a minute', message: 'The news on channel 1', labels: ['Watch', 'Dismiss'] },
};

describe('the alert as drawn (RELAY step 62a)', () => {
  it('keeps an empty assertive live region in the page while nothing shows', () => {
    const root = AlertLayer({ shown: null, item: () => idle });
    expect(root.props as Props).toMatchObject({ class: 'alerts', 'aria-live': 'assertive', 'aria-atomic': 'true', 'data-testid': 'alerts', 'data-shown': '' });
    expect(walk(root).filter((v) => v.type === Dialog)).toEqual([]);
  });

  it('puts the card into the region: title, message, and the buttons in order, the first primary', () => {
    const asked: number[] = [];
    const root = AlertLayer({ shown: { id: SPEC.id, actions: SPEC.actions, words: alertWords(SPEC, en) }, item: (i) => (asked.push(i), i === 0 ? focused : idle) });
    expect(root.props as Props).toMatchObject({ class: 'alerts', 'aria-live': 'assertive', 'aria-atomic': 'true', 'data-shown': 'reminder-1' });
    const dialogs = walk(root).filter((v) => v.type === Dialog);
    expect(dialogs).toHaveLength(1);
    expect(dialogs[0]!.props as Props).toMatchObject({ title: 'Starts in a minute', message: 'The news on channel 1', testId: 'alert' });
    expect(asked).toEqual([0, 1]);
    expect(buttons(root)).toMatchObject([
      { label: 'Watch', variant: 'primary', state: 'focused', testId: 'alert-watch' },
      { label: 'Dismiss', state: 'idle', testId: 'alert-dismiss' },
    ]);
    expect(buttons(root)[1]!['variant']).toBeUndefined();
  });

  it('asks the alert for its words in the language on screen', () => {
    expect(alertWords(SPEC, ar)).toEqual({ title: 'يبدأ بعد دقيقة', message: 'الأخبار على القناة 1', labels: ['شاهد', 'تجاهل'] });
    expect(alertWords(SPEC, en).labels).toEqual(['Watch', 'Dismiss']);
  });

  it('never draws a button without a label: one missing falls back to its answer id', () => {
    const short: AlertSpec = { ...SPEC, text: () => ({ title: 'T', message: 'M', labels: ['Only'] }) };
    expect(alertWords(short, en).labels).toEqual(['Only', 'dismiss']);
  });
});
