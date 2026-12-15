import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { stripIsolates } from '../packages/core/src/bidi';

/**
 * The alert host from e2e (RELAY step 62a): an alert through the test hook
 * (`window.__LABLO_TEST__.alert`), its answer kept on the page so a test can press keys meanwhile.
 * `REMINDER` is longer than a real reminder's alert (step 68b1, reminders.spec.ts: two buttons):
 * the text-fit walk checks the larger card.
 */

/** A reminder's words, at about the length step 68b's will have: three buttons, a two-line message. */
export const REMINDER: LabloTestAlert = {
  id: 'reminder',
  title: { en: 'Starting in 1 minute', ar: 'يبدأ بعد دقيقة' },
  message: {
    en: 'The evening news starts in 1 minute on Channel 1 HD. Watch it now, or dismiss this reminder.',
    ar: 'تبدأ نشرة الأخبار المسائية بعد دقيقة على القناة 1 HD. شاهدها الآن أو تجاهل هذا التذكير.',
  },
  actions: [
    { id: 'watch', label: { en: 'Watch now', ar: 'شاهد الآن' } },
    { id: 'later', label: { en: 'Remind me later', ar: 'ذكّرني لاحقًا' } },
    { id: 'dismiss', label: { en: 'Dismiss', ar: 'تجاهل' } },
  ],
};

/** A one-button alert with `id`. */
export function notice(id: string, fields: Partial<LabloTestAlert> = {}): LabloTestAlert {
  return {
    id,
    title: { en: `Alert ${id}`, ar: `تنبيه ${id}` },
    message: { en: 'Something to say now.', ar: 'شيء يقال الآن.' },
    actions: [{ id: 'ok', label: { en: 'OK', ar: 'حسنًا' } }],
    ...fields,
  };
}

interface AnswerWindow {
  __alertAnswers?: Record<string, string | null>;
}

/** Queues `alert`; its answer lands in the page (`answerOf`). */
export async function pushAlert(page: Page, alert: LabloTestAlert): Promise<void> {
  await page.evaluate((spec) => {
    const answers = ((window as unknown as AnswerWindow).__alertAnswers ??= {});
    delete answers[spec.id];
    void window.__LABLO_TEST__!.alert(spec).then(
      (answer) => {
        answers[spec.id] = answer;
      },
      (error: unknown) => {
        answers[spec.id] = `error: ${String(error)}`;
      },
    );
  }, alert);
}

/** The answer of the alert with `id` (`undefined`: none yet). */
export function answerOf(page: Page, id: string): Promise<string | null | undefined> {
  return page.evaluate((key) => (window as unknown as AnswerWindow).__alertAnswers?.[key], id);
}

/** Waits for the alert with `id` to answer `answer`. */
export async function expectAnswer(page: Page, id: string, answer: string): Promise<void> {
  await expect.poll(() => answerOf(page, id), { message: `alert ${id} should answer ${answer}` }).toBe(answer);
}

/** The alert on show: its id (`''`: none), title, message, buttons' labels and the focused one's index. */
export function shownAlert(page: Page): Promise<{ id: string; title: string; message: string; labels: string[]; focused: number }> {
  return page.evaluate(() => {
    const region = document.querySelector('[data-testid=alerts]');
    const card = document.querySelector('[data-testid=alert]');
    const buttons = card === null ? [] : Array.from(card.querySelectorAll('.z-button'));
    return {
      id: region === null ? 'no region' : (region.getAttribute('data-shown') ?? ''),
      title: card?.querySelector('.z-dialog__title')?.textContent ?? '',
      message: card?.querySelector('.z-dialog__message')?.textContent ?? '',
      labels: buttons.map((b) => (b.textContent ?? '').trim()),
      focused: buttons.findIndex((b) => b.getAttribute('data-state') === 'focused'),
    };
  }).then((shown) => ({ ...shown, title: stripIsolates(shown.title), message: stripIsolates(shown.message), labels: shown.labels.map(stripIsolates) }));
}

/** Waits for the alert with `id` to show (`''`: none). */
export async function expectShown(page: Page, id: string): Promise<void> {
  await expect.poll(async () => (await shownAlert(page)).id, { message: `the alert on show should be "${id}"` }).toBe(id);
}

/** The profile's `tipsShown` (step 96i1; `null`: none written). */
export function tipsShown(page: Page): Promise<string[] | null> {
  return page.evaluate(
    () =>
      new Promise<string[] | null>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('profile').objectStore('profile').get('current');
          req.onsuccess = () => {
            db.close();
            resolve((req.result as { doc?: { tipsShown?: string[] } } | undefined)?.doc?.tipsShown ?? null);
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

/**
 * Waits for tip `id`'s card (step 96i2), answers it "Not now" by `back` (the TV's BACK, or a phone's) and waits for it
 * to go. A phone taken shows "Family helpers"' tip once the screen it was taken on closes (step 96i3).
 */
export async function answerTip(page: Page, id: string, back: () => Promise<void>): Promise<void> {
  await expect.poll(async () => (await shownAlert(page)).id, { message: `tip ${id}'s card should show`, timeout: 15_000 }).toBe(`tip-${id}`);
  await back();
  await expectShown(page, '');
}
