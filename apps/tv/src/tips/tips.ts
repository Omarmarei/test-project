import type { TipId } from '@lablo/protocol/telemetry-buckets';
import type { AlertWords } from '../alerts/alert-host';
import type { AppI18n } from '../i18n';
import type { TipsKey } from '../i18n/en-tips';
import { EN_TIPS } from '../i18n/en-tips';
import { addEnglish } from '../i18n/loaded';
import type { PlayerSettingsRow } from '../settings/player-settings';
import type { SettingsItem } from '../settings/settings-items';
import { TipStrip } from './TipStrip';
import type { WhatsNewEntry } from './whats-new';

export type { StripProps } from './TipStrip';

/**
 * tips.js (RELAY steps 96i2, 96i3; docs/design/ux-pass.md L2): the one-time tips' cards and their
 * English words, a lazy file the build writes from this module (tools/build/src/lazy-files.ts's
 * `APP_LAZY`). Main keeps the start's budget (./tip-budget.ts) and the host that offers a tip,
 * loads this file quietly and shows the card (apps/tv/src/lazy/tips-file.ts).
 */

/** A tip card's "Show me": the Settings row whose page it opens (`Settings.openItem`). */
export type TipTarget = SettingsItem;
/** The row "Player"'s page opens on (`Settings.openItem`'s `row`). */
export type TipRow = PlayerSettingsRow;

/** A tip's card on the alert host: "Show me" and "Not now" (BACK answers "Not now"); "What's new"'s, "Show me" and OK, or OK alone. */
export interface TipCard {
  /** "Show me"'s page (none: the card has no "Show me"). */
  readonly target?: TipTarget;
  /** With `target` "player": the row its page opens on. */
  readonly row?: TipRow;
  /** Its words in the UI's language (the host's `AlertSpec.text`). */
  readonly text: (i18n: AppI18n) => AlertWords;
  /** Its buttons' ids (default main's `TIP_ACTIONS`, "Show me" and "Not now"); `show` opens `target`. */
  readonly actions?: readonly string[];
}

export interface TipsFile {
  /** Tip `id`'s card, or null for an id with none. */
  card(id: string): TipCard | null;
  /** "What's new"'s card for `entry` (step 96i5, ./whats-new.ts): main passes the entry, so its list stays in main. */
  whatsNew(entry: WhatsNewEntry): TipCard;
  /** The key strip (step 96i4): main's root paints it while main's host shows one (apps/tv/src/lazy/tip-strip.tsx). */
  readonly Strip: typeof TipStrip;
}

/** A card's words: its title and its line, then "Show me" and "Not now". */
const words =
  (title: TipsKey, body: TipsKey) =>
  (i18n: AppI18n): AlertWords => ({ title: i18n.t(title), message: i18n.t(body), labels: [i18n.t('tips.showMe'), i18n.t('tips.later')] });

/**
 * A card's id: the usage report's tip ids but "What's new"'s (step 96i6, `@lablo/protocol`'s
 * `TIP_IDS`), so a card the report can't name doesn't build, and neither does a listed id with no card.
 */
type CardId = Exclude<TipId, 'whats-new'>;

const CARDS: { readonly [id in CardId]: TipCard } = {
  // After the first reminder set: follow a team, and Lablo lists its programmes to come.
  'follow-after-reminder': { target: 'follows', text: words('tips.follow.title', 'tips.follow.body') },
  // The start's second opening of the TV's own keyboard (once it closed): type on the phone instead (step 96i3).
  'keyboard-phone': { target: 'remote', text: words('tips.keyboard.title', 'tips.keyboard.body') },
  // The TV's first PIN kept (once its pad closed): a kids profile (step 96i3).
  'kids-after-pin': { target: 'viewerList', text: words('tips.kids.title', 'tips.kids.body') },
  // The first "Still watching?" (once the player closed): the sleep timer, on its row (step 96i3).
  'sleep-after-still': { target: 'player', row: 'sleep', text: words('tips.sleep.title', 'tips.sleep.body') },
  // The first phone taken (once its screen closed): a phone can help from anywhere (step 96i3).
  'helper-after-remote': { target: 'helpers', text: words('tips.helper.title', 'tips.helper.body') },
};

/**
 * "What's new"'s card (step 96i5): "New in Lablo <version>", its lines as one paragraph (as the store
 * listing quotes them), then "Show me" and OK when it names a row, else OK alone.
 */
function whatsNewCard(entry: WhatsNewEntry): TipCard {
  const { show } = entry;
  const text = (i18n: AppI18n): AlertWords => ({
    title: i18n.t('whatsNew.title', { version: entry.version }),
    message: entry.lines.map((key) => i18n.t(key)).join(' '),
    labels: show === undefined ? [i18n.t('whatsNew.ok')] : [i18n.t('tips.showMe'), i18n.t('whatsNew.ok')],
  });
  return show === undefined ? { text, actions: ['ok'] } : { target: show, text, actions: ['show', 'ok'] };
}

/** tips.js's entry: its English words join the app's, its cards and the key strip. */
export function openTips(): TipsFile {
  addEnglish(EN_TIPS);
  return { card: (id) => (Object.prototype.hasOwnProperty.call(CARDS, id) ? CARDS[id as CardId] : null), whatsNew: whatsNewCard, Strip: TipStrip };
}
