import { signal } from '@preact/signals';
import type { Focus } from '@lablo/ui';
import { describe, expect, it, vi } from 'vitest';
import type { AlertSpec } from '../alerts/alert-host';
import { ALERT_PRIORITY } from '../alerts/alert-host';
import { appI18n } from '../i18n';
import type { TipBudget } from '../tips/tip-budget';
import type { TipCard, TipsFile } from '../tips/tips';
import { openTips } from '../tips/tips';
import { TIP_ACTIONS, createTipOffers } from './tips-file';

const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

function setup(allow = true, file: TipsFile | Error = openTips()) {
  const budget: TipBudget & { [K in keyof TipBudget]: ReturnType<typeof vi.fn> } = {
    offer: vi.fn(() => allow),
    claim: vi.fn(),
    painted: vi.fn(),
    release: vi.fn(),
    note: vi.fn(),
  };
  const shown = signal<AlertSpec | null>(null);
  const answers: Array<(answer: string) => void> = [];
  const specs: AlertSpec[] = [];
  const closes: Array<ReturnType<typeof vi.fn>> = [];
  const alerts = {
    shown,
    show: vi.fn((spec: AlertSpec) => {
      specs.push(spec);
      let answer: (value: string) => void = () => undefined;
      const promise = new Promise<string>((resolve) => {
        answer = resolve;
      });
      answers.push(answer);
      const close = vi.fn(() => answer('closed'));
      closes.push(close);
      return { answer: promise, close };
    }),
  };
  const playerOpen = signal(false);
  const listeners = new Set<(focus: Focus) => void>();
  const nav = {
    subscribe: (listener: (focus: Focus) => void) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
  };
  const changed = (): void => listeners.forEach((listener) => listener({ screen: 'live' } as Focus));
  const load = vi.fn(() => (file instanceof Error ? Promise.reject(file) : Promise.resolve(file)));
  const open = vi.fn();
  const answered = vi.fn();
  const offers = createTipOffers({ budget, alerts, playerOpen, nav, open, load, answered });
  return { budget, alerts, shown, specs, answers, closes, playerOpen, listeners, changed, load, open, answered, offers };
}

describe('the tips’ host (step 96i2)', () => {
  it('loads nothing when the start’s budget says no', async () => {
    const t = setup(false);
    t.offers.offer('follow-after-reminder');
    await flush();
    expect(t.budget.offer).toHaveBeenCalledWith('follow-after-reminder');
    expect(t.load).not.toHaveBeenCalled();
    expect(t.alerts.show).not.toHaveBeenCalled();
  });

  it('shows the card low priority with "Show me" and "Not now"; its first paint writes the tip, "Show me" opens My teams', async () => {
    const t = setup();
    t.offers.offer('follow-after-reminder');
    await flush();
    expect(t.load).toHaveBeenCalledTimes(1);
    const spec = t.specs[0]!;
    expect(spec.priority).toBe(ALERT_PRIORITY.low);
    expect(spec.actions).toEqual(['show', 'later']);
    expect(TIP_ACTIONS).toEqual(['show', 'later']);
    expect(spec.text(appI18n('en-US'))).toEqual({
      title: 'Follow your teams',
      message: 'Follow a team or a show in My teams: Lablo lists every programme to come that names it.',
      labels: ['Show me', 'Not now'],
    });
    // Queued behind another alert: not painted, nothing written.
    t.shown.value = { id: 'reminder', actions: ['ok'], text: spec.text };
    expect(t.budget.painted).not.toHaveBeenCalled();
    t.shown.value = spec;
    expect(t.budget.painted).toHaveBeenCalledWith('follow-after-reminder');
    // Painted again after a reminder took its place: written once.
    t.shown.value = null;
    t.shown.value = spec;
    expect(t.budget.painted).toHaveBeenCalledTimes(1);
    t.answers[0]!('show');
    await flush();
    expect(t.open.mock.calls).toEqual([['follows', undefined]]);
    expect(t.budget.release).not.toHaveBeenCalled();
    expect(t.answered.mock.calls).toEqual([['follow-after-reminder', 'show']]);
  });

  it('"Show me" on the "Still watching?" tip opens "Player" on "Sleep timer"; `note` writes through the budget (step 96i3)', async () => {
    const t = setup();
    t.offers.offer('sleep-after-still');
    await flush();
    t.shown.value = t.specs[0]!;
    t.answers[0]!('show');
    await flush();
    expect(t.open.mock.calls).toEqual([['player', 'sleep']]);
    t.offers.note('remote-used');
    expect(t.budget.note.mock.calls).toEqual([['remote-used']]);
    expect(t.load).toHaveBeenCalledTimes(1);
  });

  it('"Not now" opens nothing; the tip stays written', async () => {
    const t = setup();
    t.offers.offer('follow-after-reminder');
    await flush();
    t.shown.value = t.specs[0]!;
    t.answers[0]!('later');
    await flush();
    expect(t.open).not.toHaveBeenCalled();
    expect(t.budget.painted).toHaveBeenCalledTimes(1);
    expect(t.budget.release).not.toHaveBeenCalled();
    expect(t.answered.mock.calls).toEqual([['follow-after-reminder', 'later']]);
  });

  it('tells the answer only of a card that painted (step 96i6): the player closing a shown card tells `closed`', async () => {
    const t = setup();
    t.offers.offer('kids-after-pin');
    await flush();
    t.shown.value = t.specs[0]!;
    t.playerOpen.value = true;
    await flush();
    expect(t.answered.mock.calls).toEqual([['kids-after-pin', 'closed']]);
    // Closed before it painted: the start goes back and nothing is told.
    const waiting = setup();
    waiting.offers.offer('kids-after-pin');
    await flush();
    waiting.answers[0]!('later');
    await flush();
    expect(waiting.budget.release).toHaveBeenCalledWith('kids-after-pin');
    expect(waiting.answered).not.toHaveBeenCalled();
  });

  it('gives the start back when tips.js fails to load, or has no card for the id', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failed = setup(true, new Error('gone'));
    failed.offers.offer('follow-after-reminder');
    await flush();
    expect(failed.budget.release).toHaveBeenCalledWith('follow-after-reminder');
    expect(failed.alerts.show).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
    const none = setup();
    none.offers.offer('no-such-tip');
    await flush();
    expect(none.budget.release).toHaveBeenCalledWith('no-such-tip');
    expect(none.alerts.show).not.toHaveBeenCalled();
  });

  it('"What\'s new" offers a card of its own (step 96i5): its buttons, "Show me" opens its row, OK nothing; no card gives the start back', async () => {
    const t = setup();
    const ok: TipCard = { text: () => ({ title: 'T', message: 'M', labels: ['OK'] }), actions: ['ok'] };
    const shows: TipCard = { target: 'follows', text: ok.text, actions: ['show', 'ok'] };
    t.offers.offer('new-9.9.9', () => shows);
    await flush();
    expect(t.budget.offer).toHaveBeenCalledWith('new-9.9.9');
    expect(t.specs[0]).toMatchObject({ id: 'tip-new-9.9.9', priority: ALERT_PRIORITY.low, actions: ['show', 'ok'] });
    t.shown.value = t.specs[0]!;
    expect(t.budget.painted).toHaveBeenCalledWith('new-9.9.9');
    t.answers[0]!('show');
    await flush();
    expect(t.open.mock.calls).toEqual([['follows', undefined]]);
    // OK alone: OK opens nothing (and a "show" with no row neither).
    const plain = setup();
    plain.offers.offer('new-9.9.9', () => ok);
    await flush();
    expect(plain.specs[0]!.actions).toEqual(['ok']);
    plain.shown.value = plain.specs[0]!;
    plain.answers[0]!('show');
    await flush();
    expect(plain.open).not.toHaveBeenCalled();
    expect([t.answered.mock.calls, plain.answered.mock.calls]).toEqual([[['new-9.9.9', 'show']], [['new-9.9.9', 'show']]]);
    const none = setup();
    none.offers.offer('new-9.9.9', () => null);
    await flush();
    expect(none.budget.release).toHaveBeenCalledWith('new-9.9.9');
    expect(none.alerts.show).not.toHaveBeenCalled();
  });

  it('waits for a card that waits (step 96j3): it shows once ready, a failed wait gives the start back; `then` hears a shown card’s answer only', async () => {
    const card: TipCard = { text: () => ({ title: 'T', message: 'M', labels: ['Riyadh', 'Another city', 'Not now'] }), actions: ['show', 'other', 'later'] };
    const t = setup();
    let ready: (value: TipCard) => void = () => undefined;
    const then = vi.fn();
    t.offers.offer(
      'prayer-offer',
      () =>
        new Promise<TipCard>((resolve) => {
          ready = resolve;
        }),
      then,
    );
    await flush();
    expect(t.alerts.show).not.toHaveBeenCalled();
    ready(card);
    await flush();
    expect(t.specs[0]).toMatchObject({ id: 'tip-prayer-offer', priority: ALERT_PRIORITY.low, actions: ['show', 'other', 'later'] });
    t.shown.value = t.specs[0]!;
    t.answers[0]!('other');
    await flush();
    expect(then.mock.calls).toEqual([['other', card]]);
    expect(t.answered.mock.calls).toEqual([['prayer-offer', 'other']]);
    expect(t.open).not.toHaveBeenCalled();
    // A failed wait (cities.js didn't load): no card, the start back, nothing heard.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failed = setup();
    const unheard = vi.fn();
    failed.offers.offer('prayer-offer', () => Promise.reject(new Error('cities.js')), unheard);
    await flush();
    expect(failed.budget.release).toHaveBeenCalledWith('prayer-offer');
    expect(failed.alerts.show).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
    // Closed before it painted: nothing heard either.
    const waiting = setup();
    waiting.offers.offer('prayer-offer', () => card, unheard);
    await flush();
    waiting.answers[0]!('show');
    await flush();
    expect(unheard).not.toHaveBeenCalled();
    expect(waiting.budget.release).toHaveBeenCalledWith('prayer-offer');
  });

  it('follows a chain (step 96j5, the welcome tour): "Next" shows the next card, spending and writing nothing more; one answer at its end, with the card answered', async () => {
    const t = setup();
    const then = vi.fn();
    const cards = openTips().welcome('en', 'US');
    t.offers.offer('welcome', () => cards[0]!, then);
    await flush();
    t.shown.value = t.specs[0]!;
    expect(t.budget.painted).toHaveBeenCalledWith('welcome');
    t.answers[0]!('next');
    await flush();
    expect(t.specs).toHaveLength(2);
    expect(t.specs[1]).toMatchObject({ id: 'tip-welcome', priority: ALERT_PRIORITY.low, actions: ['show', 'next', 'later'] });
    expect(t.specs[1]!.text(appI18n('en-US')).title).toBe('Welcome to Lablo (2 of 3)');
    t.shown.value = t.specs[1]!;
    t.answers[1]!('next');
    await flush();
    expect(t.specs[2]).toMatchObject({ actions: ['show', 'ok'] });
    expect([t.answered.mock.calls, then.mock.calls]).toEqual([[], []]);
    t.shown.value = t.specs[2]!;
    t.answers[2]!('show');
    await flush();
    expect(t.answered.mock.calls).toEqual([['welcome', 'show']]);
    expect(then.mock.calls).toEqual([['show', cards[2]]]);
    expect([t.budget.offer.mock.calls.length, t.budget.painted.mock.calls.length, t.budget.release.mock.calls.length, t.open.mock.calls.length]).toEqual([1, 1, 0, 0]);

    // "Skip" on the first card ends it there; the player opening over a later card ends it `closed`.
    const skip = setup();
    skip.offers.offer('welcome', () => cards[0]!);
    await flush();
    skip.shown.value = skip.specs[0]!;
    skip.answers[0]!('later');
    await flush();
    expect([skip.specs.length, skip.answered.mock.calls]).toEqual([1, [['welcome', 'later']]]);
    const player = setup();
    player.offers.offer('welcome', () => cards[0]!);
    await flush();
    player.shown.value = player.specs[0]!;
    player.answers[0]!('next');
    await flush();
    player.playerOpen.value = true;
    await flush();
    expect(player.closes[1]).toHaveBeenCalled();
    expect(player.answered.mock.calls).toEqual([['welcome', 'closed']]);
    expect(player.budget.release).not.toHaveBeenCalled();
  });

  it('never shows over the player: open at load, nothing; opened while the card waits, it closes and gives the start back', async () => {
    const t = setup();
    t.playerOpen.value = true;
    t.offers.offer('follow-after-reminder');
    await flush();
    expect(t.alerts.show).not.toHaveBeenCalled();
    expect(t.budget.release).toHaveBeenCalledTimes(1);
    t.playerOpen.value = false;
    t.offers.offer('follow-after-reminder');
    await flush();
    expect(t.alerts.show).toHaveBeenCalledTimes(1);
    t.playerOpen.value = true;
    expect(t.closes[0]).toHaveBeenCalledTimes(1);
    await flush();
    expect(t.budget.release).toHaveBeenCalledTimes(2);
    expect(t.budget.painted).not.toHaveBeenCalled();
    expect(t.open).not.toHaveBeenCalled();
  });

  it('offers a tip after its dialog has left the navigator, once; a later dialog takes the place of a waiting one', async () => {
    const t = setup();
    const dialog = { open: true };
    t.offers.afterClose(dialog, 'follow-after-reminder');
    t.changed();
    await flush();
    expect(t.budget.offer).not.toHaveBeenCalled();
    dialog.open = false;
    t.changed();
    t.changed();
    await flush();
    expect(t.budget.offer).toHaveBeenCalledTimes(1);
    expect(t.listeners.size).toBe(0);
    const first = { open: true };
    const second = { open: true };
    t.offers.afterClose(first, 'follow-after-reminder');
    t.offers.afterClose(second, 'follow-after-reminder');
    expect(t.listeners.size).toBe(1);
    first.open = false;
    t.changed();
    await flush();
    expect(t.budget.offer).toHaveBeenCalledTimes(1);
    second.open = false;
    t.changed();
    await flush();
    expect(t.budget.offer).toHaveBeenCalledTimes(2);
    expect(t.listeners.size).toBe(0);
  });
});

describe('tips.js (step 96i2)', () => {
  it('gives a card per tip id, with its target, and none for another name', () => {
    const file = openTips();
    expect(file.card('follow-after-reminder')?.target).toBe('follows');
    expect(file.card('toString')).toBeNull();
    expect(file.card('')).toBeNull();
    expect(file.card('follow-after-reminder')!.text(appI18n('ar-SA')).labels).toEqual(['أرني', 'ليس الآن']);
  });

  it("gives step 96i3's four cards: each its page, \"Player\"'s on \"Sleep timer\", its words in English", () => {
    const file = openTips();
    const cards = ['keyboard-phone', 'kids-after-pin', 'sleep-after-still', 'helper-after-remote'].map((id) => {
      const card = file.card(id)!;
      return [id, card.target, card.row, card.text(appI18n('en-US'))];
    });
    expect(cards).toEqual([
      ['keyboard-phone', 'remote', undefined, { title: 'Type with your phone', message: 'Typing with the remote takes a while. With Phone remote, your phone types for the TV: scan the code once, then type there.', labels: ['Show me', 'Not now'] }],
      ['kids-after-pin', 'viewerList', undefined, { title: 'A profile for children', message: 'Add a profile in Profiles and set it as kids: it shows only the groups you choose, and your PIN guards the rest.', labels: ['Show me', 'Not now'] }],
      ['sleep-after-still', 'player', 'sleep', { title: 'Set a sleep timer', message: 'Dozing off while you watch? The sleep timer in Player stops playback after half an hour to two hours.', labels: ['Show me', 'Not now'] }],
      ['helper-after-remote', 'helpers', undefined, { title: 'Let your phone help', message: 'Allow your phone as a helper and it can change favourites, groups and channels from anywhere while Lablo is open. It asks from its page.', labels: ['Show me', 'Not now'] }],
    ]);
    // The `remote-used` mark has no card.
    expect(file.card('remote-used')).toBeNull();
  });

  it('gives "What\'s new"\'s card for the entry main passes (step 96i5): the version in its title, its lines as one paragraph, "Show me" only with a row', () => {
    const file = openTips();
    const card = file.whatsNew({ version: '9.9.9', lines: ['tips.follow.body', 'tips.kids.body'], show: 'follows' });
    expect(card.target).toBe('follows');
    expect(card.actions).toEqual(['show', 'ok']);
    // (Without the bidi marks around the version: isolateText's own tests pin those.)
    expect(card.text(appI18n('en-US', { isolate: false }))).toEqual({
      title: 'New in Lablo 9.9.9',
      message: 'Follow a team or a show in My teams: Lablo lists every programme to come that names it. Add a profile in Profiles and set it as kids: it shows only the groups you choose, and your PIN guards the rest.',
      labels: ['Show me', 'OK'],
    });
    const plain = file.whatsNew({ version: '9.9.9', lines: ['tips.sleep.body'] });
    expect(plain.target).toBeUndefined();
    expect(plain.actions).toEqual(['ok']);
    const ar = plain.text(appI18n('ar-SA', { isolate: false }));
    expect(ar).toEqual({ title: 'الجديد في لابلو 9.9.9', message: 'يغلبك النعاس أثناء المشاهدة؟ يوقف «مؤقّت النوم» في «المشغّل» التشغيل بعد نصف ساعة إلى ساعتين.', labels: ['حسنًا'] });
    // Not a tip id's card: `card` never answers for a version's mark.
    expect(file.card('new-9.9.9')).toBeNull();
  });
});
