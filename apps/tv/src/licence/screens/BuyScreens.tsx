import { LEGAL_CONTACT } from '@lablo/protocol/legal-common';
import type { RefundLine, WarrantyLine } from '@lablo/protocol/refunds';
import { refundLine, warrantyLine } from '@lablo/protocol/refunds';
import type { ComponentChildren } from 'preact';
import type { StoreProduct, StoreShelf } from '@lablo/platform-api';
import type { EditorBinding, FieldEditing, Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { Badge, Button, ListRow, Spinner, TextField, useZone } from '@lablo/ui';
import type { AppI18n, MessageKey } from '../../i18n';
import { QrCode } from '../../pairing/PairPage';
import type { BuyAction, BuyChoice, BuyNotice, BuyPhase, BuyScreen } from './buy';
import { buyActions } from './buy';
import { elsewhereText } from './LicencePage';
import type { PhoneAction, PhoneCode, PhonePhase, PhoneScreen } from './phone';
import { phoneActions } from './phone';
import type { VoucherNotice, VoucherPhase, VoucherProblem, VoucherScreen } from './voucher';
import { VOUCHER_FIELD, VOUCHER_LENGTH, voucherActions } from './voucher';
import './licence.css';

/**
 * The Buy screen and "I have a voucher" as drawn (RELAY step 74a3). Every word comes from the
 * catalogs but the store's price text, which is the store's own (never translated); the voucher is
 * the user's own text, left to right in both languages (the field's `dir="ltr"`).
 */

type Translate = AppI18n['t'];

/** Each product's name and its line (decision 20, RELAY step 90b3: the pricing study's words; the upgrade's, step 90c2, the website's). */
const PRODUCTS: Readonly<Record<StoreProduct, readonly [MessageKey, MessageKey]>> = {
  one: ['licence.one', 'licence.buyOneLine'],
  home: ['licence.home', 'licence.buyHomeLine'],
  upgrade: ['licence.upgrade', 'licence.buyUpgradeLine'],
};

const BUY_BUTTONS: Readonly<Record<BuyAction, readonly [MessageKey, string, 'primary' | undefined]>> = {
  phone: ['licence.phone', 'licence-buy-phone', undefined],
  see: ['licence.seeTvs', 'licence-buy-see', undefined],
  voucher: ['licence.voucher', 'licence-buy-voucher', undefined],
  retry: ['loading.retry', 'licence-buy-retry', 'primary'],
  again: ['licence.checkAgain', 'licence-buy-again', 'primary'],
  close: ['action.close', 'licence-buy-close', undefined],
  // The box's (Task 10): the pay button's words name the price (`payWords`).
  pay: ['licence.agreePhone', 'licence-buy-pay', 'primary'],
  back: ['action.cancel', 'licence-buy-back', undefined],
};

/** The box's button (Task 10): "I agree and pay {price}", on the phone, or Samsung's prices to see. */
function payWords(t: Translate, chosen: BuyChoice | null): string {
  if (chosen === 'terms') return t('licence.agreeSee');
  return chosen === null || chosen === 'phone' ? t('licence.agreePhone') : t('licence.agreePay', { price: chosen.price });
}

/** What a buyer is paid back, by the buyer's country (the website's words: test/buy-words.test.ts). */
const REFUNDS: Readonly<Record<RefundLine, MessageKey>> = {
  EG: 'licence.refundEgypt',
  QA: 'licence.refundQatar',
  SA: 'licence.refundSaudiArabia',
  none: 'licence.refundNone',
  unknown: 'licence.refundUnknown',
};

/** The warranty the law gives where the buyer is, told in the box (`warrantyLine`). */
const WARRANTIES: Readonly<Record<WarrantyLine, MessageKey>> = {
  SA: 'licence.boxWarrantySA',
};

const BUY_NOTICES: Readonly<Record<BuyNotice, MessageKey>> = {
  failed: 'licence.buyFailed',
  // A create refused (step 96k1, T10): "You haven't paid anything", then the cause.
  full: 'licence.buyFull',
  replaced: 'licence.replaced',
  elsewhere: 'licence.buyElsewhere',
  changed: 'licence.upgradeChanged',
  // The payment start didn't get its yes: nothing was paid.
  'no-answer': 'licence.buyNoAnswer',
  'not-offered': 'licence.buyNotOffered',
  // The server wants newer terms than this app showed (Task 10).
  agree: 'licence.buyAgree',
  // The box for Samsung's prices was left (Task 10): no prices until the terms are agreed.
  terms: 'licence.buyTerms',
};

/**
 * The line under the refund: loading, nothing for sale, buying, or not confirmed; the store's own
 * screens open, the payment being confirmed, or not come yet (step 75a2). `null`: the offers.
 */
function buyLine(t: Translate, phase: BuyPhase, shelf: StoreShelf | null, notice: BuyNotice | null): string | null {
  if (phase === 'loading') return t('licence.buyLoading');
  if (phase === 'buying') return t('licence.buying');
  if (phase === 'paying') return t('licence.paying');
  if (phase === 'confirming') return t('licence.confirming');
  if (phase === 'late') return t('licence.late');
  if (phase === 'unconfirmed') return t('licence.buyUnconfirmed');
  // (No shelf for the terms, in their box or after it: the box or the notice says why, not "doesn't sell Lablo here".)
  return phase === 'ready' && shelf === null && notice !== 'terms' && notice !== 'agree' ? t('licence.buyNone') : null;
}

/** A spinner under the line while something runs. */
const BUSY: readonly BuyPhase[] = ['loading', 'buying', 'paying', 'confirming'];

/** The Buy screen as drawn, hook-free. */
export function BuyScreenView({
  i18n,
  phase,
  shelf,
  notice,
  country = null,
  english = false,
  web = false,
  elsewhere = null,
  oneOwned = false,
  chosen = null,
  row,
  button,
}: {
  i18n: AppI18n;
  phase: BuyPhase;
  shelf: StoreShelf | null;
  notice: BuyNotice | null;
  /** The country the refund's line is for (`BuyScreen.country`; `null`: not known). */
  country?: string | null;
  /** That the Lablo code's Ones cover other TVs (step 90b3: `elsewhereText`), or null. */
  elsewhere?: string | null;
  /** The store account holds a One for the household already, so the shelf has none (step 90b3b). */
  oneOwned?: boolean;
  /** What the box is open for (`BuyScreen.chosen`, Task 10). */
  chosen?: BuyChoice | null;
  /** The store's own screens are in English only (Paymentwall's, step 75a2): said in Arabic. */
  english?: boolean;
  /** "Buy on your phone" is offered (step 78w4b2a). */
  web?: boolean;
  row: (index: number) => ItemBinding;
  button: (index: number) => ItemBinding;
}) {
  const { t } = i18n;
  const line = buyLine(t, phase, shelf, notice);
  const offers = phase === 'ready' && shelf !== null ? shelf.offers : [];
  const busy = BUSY.indexOf(phase) >= 0;
  const box = phase === 'agree';
  // (In the box only, before its button.)
  const warranty = box ? warrantyLine(country, Date.now()) : null;
  return (
    <div class="licence__page" data-testid="licence-buy" data-phase={phase} data-notice={notice ?? ''} data-count={offers.length}>
      <header class="licence__header">
        <h1 class="licence__title" data-testid="licence-buy-title">
          {t('licence.buyTitle')}
        </h1>
      </header>
      <div class="licence__body">
        {/* The box beside the pay button (Task 10): what the button below agrees to, then the promise and the refund as on the offers. */}
        {box && (
          <h2 class="licence__heading" data-testid="licence-buy-box">
            {t('licence.boxTitle')}
          </h2>
        )}
        {box && chosen !== 'terms' && (
          <p class="licence__p" data-testid="licence-buy-choice">
            {chosen === null || chosen === 'phone' ? t('licence.phone') : t(PRODUCTS[chosen.product][0]) + (i18n.locale.language === 'ar' ? '، ' : ', ') + chosen.price}
          </p>
        )}
        {box && (
          <p class="licence__p" data-testid="licence-buy-licence">
            {t('licence.boxLicence')}
          </p>
        )}
        {!box && elsewhere !== null && (
          <p class="licence__p" data-testid="licence-buy-elsewhere">
            {elsewhere}
          </p>
        )}
        {!box && oneOwned && (
          <p class="licence__p" data-testid="licence-buy-owned">
            {t('licence.oneOwned')}
          </p>
        )}
        <p class="licence__p" data-testid="licence-buy-promise">
          {t('licence.buyPromise')}
        </p>
        {box && (
          <p class="licence__p" data-testid="licence-buy-tax">
            {t('licence.boxTax')}
          </p>
        )}
        <p class="licence__p" data-testid="licence-buy-refund">
          {t(REFUNDS[refundLine(country, Date.now())])}
        </p>
        {warranty !== null && (
          <p class="licence__p" data-testid="licence-buy-warranty">
            {t(WARRANTIES[warranty])}
          </p>
        )}
        {box && (
          <p class="licence__p" data-testid="licence-buy-terms">
            {t(chosen === 'terms' ? 'licence.boxTermsSee' : 'licence.boxTerms')}
          </p>
        )}
        {line !== null && (
          <p class={phase === 'unconfirmed' ? 'licence__p licence__check licence__check--warn' : 'licence__p'} role="status" data-testid="licence-buy-line">
            {line}
          </p>
        )}
        {busy && (
          <div class="licence__spinner">
            <Spinner size="m" label={line ?? ''} />
          </div>
        )}
        {offers.length > 0 && (
          <div class="licence__rows" role="listbox" aria-label={t('licence.buyTitle')}>
            {offers.map((offer, i) => {
              const [name, about] = PRODUCTS[offer.product];
              return (
                <ListRow
                  key={offer.product}
                  name={t(name)}
                  badges={<Badge label={offer.price} tone="accent" data testId="licence-buy-price" />}
                  placeholder={t(about)}
                  {...row(i)}
                  testId={'licence-buy-offer-' + i}
                />
              );
            })}
          </div>
        )}
        {/* How to pay, under the offers (step 96k1, T9). */}
        {offers.length > 0 && (
          <p class="licence__p" data-testid="licence-buy-how">
            {t('licence.buyHow')}
          </p>
        )}
        {english && offers.length > 0 && i18n.locale.language !== 'en' && (
          <p class="licence__p licence__check" data-testid="licence-buy-english">
            {t('licence.paymentEnglish')}
          </p>
        )}
        {notice !== null && (
          <p class="licence__p licence__check licence__check--warn" role="alert" data-testid="licence-buy-notice" data-notice={notice}>
            {t(BUY_NOTICES[notice])}
          </p>
        )}
      </div>
      <div class="licence__buttons">
        {buyActions(phase, web, notice).map((action, i) => {
          const [words, testId, variant] = BUY_BUTTONS[action];
          return <Button key={action} label={action === 'pay' ? payWords(t, chosen) : t(words)} variant={variant} {...button(i)} testId={testId} />;
        })}
      </div>
    </div>
  );
}

/** What a voucher's field problem says. */
export function voucherProblemText(t: Translate, problem: VoucherProblem | null): string | null {
  if (problem === 'required') return t('licence.voucherRequired');
  if (problem === 'length') return t('licence.voucherLength', { n: VOUCHER_LENGTH });
  if (problem === 'invalid') return t('licence.voucherInvalid');
  return null;
}

const VOUCHER_NOTICES: Readonly<Record<VoucherNotice, MessageKey>> = {
  unknown: 'licence.voucherUnknown',
  used: 'licence.voucherUsed',
  stopped: 'licence.voucherStopped',
  country: 'licence.voucherCountry',
  expired: 'licence.voucherExpired',
  blocked: 'licence.blocked',
  failed: 'licence.voucherFailed',
};

/** "I have a voucher" as drawn, hook-free. */
export function VoucherScreenView({
  i18n,
  phase,
  text,
  problem,
  notice,
  field,
  button,
  edit,
  onValue,
}: {
  i18n: AppI18n;
  phase: VoucherPhase;
  text: string;
  problem: VoucherProblem | null;
  notice: VoucherNotice | null;
  field: ItemBinding;
  button: (index: number) => ItemBinding;
  edit: FieldEditing;
  onValue: (value: string) => void;
}) {
  const { t } = i18n;
  const attrs = { class: 'licence__page', 'data-testid': 'licence-voucher', 'data-phase': phase, 'data-problem': problem ?? '', 'data-notice': notice ?? '' };
  if (phase === 'redeeming') {
    const title = t('licence.redeeming');
    return (
      <div {...attrs}>
        <header class="licence__header">
          <h1 class="licence__title" data-testid="licence-voucher-title">
            {title}
          </h1>
        </header>
        <div class="licence__body">
          <div class="licence__spinner">
            <Spinner size="m" label={title} />
          </div>
        </div>
        <div class="licence__buttons">
          <Button label={t('action.close')} {...button(0)} testId="licence-voucher-close" />
        </div>
      </div>
    );
  }
  return (
    <div {...attrs}>
      <header class="licence__header">
        <h1 class="licence__title" data-testid="licence-voucher-title">
          {t('licence.voucherTitle')}
        </h1>
      </header>
      <div class="licence__body">
        <p class="licence__p" data-testid="licence-voucher-body">
          {t('licence.voucherBody', { n: VOUCHER_LENGTH })}
        </p>
        <div class="licence__field">
          <TextField id={VOUCHER_FIELD} label={t('licence.voucherField')} value={text} dir="ltr" hint={t('restore.fieldHint')} error={voucherProblemText(t, problem)} onValue={onValue} edit={edit} {...field} testId="licence-voucher-field" />
        </div>
        {notice !== null && (
          <p class="licence__p licence__check licence__check--warn" role="alert" data-testid="licence-voucher-notice" data-notice={notice}>
            {t(VOUCHER_NOTICES[notice], { email: LEGAL_CONTACT })}
          </p>
        )}
      </div>
      <div class="licence__buttons">
        {voucherActions(phase).map((action, i) =>
          action === 'redeem' ? <Button key={action} label={t('licence.redeem')} variant="primary" {...button(i)} testId="licence-voucher-confirm" /> : <Button key={action} label={t('action.close')} {...button(i)} testId="licence-voucher-close" />,
        )}
      </div>
    </div>
  );
}

function shell(i18n: AppI18n, focus: Focus, testId: string, children: ComponentChildren, editing = '') {
  return (
    <main
      class="licence"
      data-testid={testId}
      data-editing={editing}
      data-ready="true"
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-pointer={String(focus.pointer)}
      data-dir={focus.dir}
    >
      {children}
    </main>
  );
}

/** The Buy screen on the live navigator. */
export function BuyScreenOn({ buy, i18n, binding, focus }: { buy: BuyScreen; i18n: AppI18n; binding: FocusBinding; focus: Focus }) {
  const rows = useZone(binding, binding.nav.top, 'offers');
  const buttons = useZone(binding, binding.nav.top, 'actions');
  return shell(
    i18n,
    focus,
    'licence-buy-screen',
    <BuyScreenView i18n={i18n} phase={buy.phase.value} shelf={buy.shelf.value} notice={buy.notice.value} country={buy.country.value} english={buy.english} web={buy.web.value} elsewhere={elsewhereText(i18n, buy.view.value)} oneOwned={buy.oneOwned.value} chosen={buy.chosen.value} row={(i) => rows.item(i)} button={(i) => buttons.item(i)} />,
  );
}

/** A technical name inside a sentence: never translated (an argument, so it is isolated in Arabic). */
const QR_NAME = 'QR';

const PHONE_BUTTONS: Readonly<Record<PhoneAction, readonly [MessageKey, 'primary' | undefined]>> = {
  again: ['licence.checkAgain', 'primary'],
  close: ['action.close', undefined],
};

/**
 * "Buy on your phone" as drawn, hook-free (step 78w4b2a): the link screen's layout (pair.css). The
 * address and the QR code are data, left to right in both languages (`dir="ltr"`,
 * `translate=false`); the QR code is never mirrored.
 */
export function PhoneScreenView({ i18n, phase, code, button }: { i18n: AppI18n; phase: PhonePhase; code: PhoneCode; button: (index: number) => ItemBinding }) {
  const { t } = i18n;
  const late = phase === 'late';
  return (
    <div class="pair" data-testid="licence-phone" data-phase={phase} data-link={code.link}>
      <h1 class="pair__title" data-testid="licence-phone-title">
        {t('licence.phone')}
      </h1>
      <div class="pair__body">
        <div class="pair__steps">
          <p class="pair__text">{t('pair.scan', { qr: QR_NAME })}</p>
          <p class="pair__text" data-testid="licence-phone-body">
            {t('licence.phoneBody')}
          </p>
          <p class="pair__text">{t('licence.phoneTyped')}</p>
          <p class="pair__address" dir="ltr" translate={false} data-testid="licence-phone-address">
            {code.typed}
          </p>
          <p class={late ? 'pair__state pair__state--trouble' : 'pair__state'} role="status" data-testid="licence-phone-state">
            {late ? t('licence.late') : t('licence.phoneWaiting')}
          </p>
        </div>
        <div class="pair__side">
          <QrCode code={code} />
        </div>
      </div>
      <div class="pair__actions">
        {phoneActions(phase).map((action, i) => {
          const [words, variant] = PHONE_BUTTONS[action];
          return <Button key={action} label={t(words)} variant={variant} {...button(i)} testId={'licence-phone-' + action} />;
        })}
      </div>
    </div>
  );
}

/** "Buy on your phone" on the live navigator (nothing before its first showing). */
export function PhoneScreenOn({ phone, i18n, binding, focus }: { phone: PhoneScreen; i18n: AppI18n; binding: FocusBinding; focus: Focus }) {
  const buttons = useZone(binding, binding.nav.top, 'actions');
  const code = phone.code.value;
  if (code === null) return null;
  return shell(i18n, focus, 'licence-phone-screen', <PhoneScreenView i18n={i18n} phase={phone.phase.value} code={code} button={(i) => buttons.item(i)} />);
}

/** "I have a voucher" on the live navigator. */
export function VoucherScreenOn({ voucher, editor, i18n, binding, focus }: { voucher: VoucherScreen; editor: EditorBinding; i18n: AppI18n; binding: FocusBinding; focus: Focus }) {
  const field = useZone(binding, binding.nav.top, 'field');
  const buttons = useZone(binding, binding.nav.top, 'actions');
  return shell(
    i18n,
    focus,
    'licence-voucher-screen',
    <VoucherScreenView
      i18n={i18n}
      phase={voucher.phase.value}
      text={voucher.text.value}
      problem={voucher.problem.value}
      notice={voucher.notice.value}
      field={field.item(0)}
      button={(i) => buttons.item(i)}
      edit={editor.field(VOUCHER_FIELD)}
      onValue={(value) => voucher.setText(value)}
    />,
    editor.editing.value ?? '',
  );
}
