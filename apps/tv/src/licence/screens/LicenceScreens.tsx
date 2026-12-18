import type { Focus, FocusBinding } from '@lablo/ui';
import type { AppI18n } from '../../i18n';
import { LICENCE_ADD_TV_SCREEN } from './add-tv';
import { AddTvScreen } from './AddTvScreen';
import { LICENCE_ALLOW_SCREEN } from './allow';
import { AllowScreenOn } from './AllowScreen';
import { LICENCE_BUY_SCREEN } from './buy';
import { BuyScreenOn, PhoneScreenOn, VoucherScreenOn } from './BuyScreens';
import { CodeScreen } from './CodeScreen';
import { CopyScreen } from './CopyScreen';
import { LICENCE_CODE_SCREEN } from './household';
import { LICENCE_COPY_SCREEN, LICENCE_SCREEN } from './licence-page';
import { LicenceScreen } from './LicencePage';
import type { LicenceFile } from './licence';
import { LICENCE_LINK_SCREEN } from './link';
import { LinkScreen } from './LinkScreen';
import { LockScreen } from './LockCard';
import { LICENCE_PHONE_SCREEN } from './phone';
import { LICENCE_JOIN_SCREEN, LICENCE_REMOVE_SCREEN, LICENCE_TVS_SCREEN } from './seats';
import { JoinScreen, TvsScreen } from './SeatsScreens';
import { LICENCE_SHARE_SCREEN } from './share';
import { ShareScreen } from './ShareScreen';
import { LICENCE_SURE_SCREEN } from './sure';
import { SureScreenOn } from './SureScreen';
import { LICENCE_VOUCHER_SCREEN } from './voucher';

/**
 * licence.js's screens as the live screen paints them (RELAY step 72c): the Licence page, the
 * Lablo code (step 73a), the link screen (step 73b2a), "Type a Lablo code" and Your TVs with its
 * dialog (step 73b1), Your TVs › "Add a TV" (step 73b2b2), the Buy screen and "I have a voucher"
 * (step 74a3), "Buy on your phone" (step 78w4b2a), "Allow this TV's ID" (step 96y), "Share with the
 * TVs on this code?" (share.ts), "Are you sure?" (sure.ts), or the lock card with its exit dialog.
 */
export function LicenceScreens({ file, i18n, binding, focus }: { file: Pick<LicenceFile, 'page' | 'lock' | 'allow' | 'editor'>; i18n: AppI18n; binding: FocusBinding; focus: Focus }) {
  const seats = file.page.seats;
  if (focus.screen === LICENCE_SCREEN) return <LicenceScreen page={file.page} i18n={i18n} binding={binding} focus={focus} />;
  if (focus.screen === LICENCE_CODE_SCREEN) return <CodeScreen page={file.page} i18n={i18n} binding={binding} focus={focus} />;
  if (focus.screen === LICENCE_COPY_SCREEN) return <CopyScreen page={file.page} i18n={i18n} binding={binding} focus={focus} />;
  if (file.page.link !== null && focus.screen === LICENCE_LINK_SCREEN) return <LinkScreen link={file.page.link} i18n={i18n} binding={binding} focus={focus} />;
  if (seats !== null && focus.screen === LICENCE_JOIN_SCREEN) return <JoinScreen seats={seats} editor={file.editor} i18n={i18n} binding={binding} focus={focus} />;
  if (seats !== null && (focus.screen === LICENCE_TVS_SCREEN || focus.screen === LICENCE_REMOVE_SCREEN)) return <TvsScreen seats={seats} i18n={i18n} binding={binding} focus={focus} />;
  if (seats !== null && seats.add !== null && focus.screen === LICENCE_ADD_TV_SCREEN) return <AddTvScreen add={seats.add} editor={file.editor} i18n={i18n} binding={binding} focus={focus} />;
  const buy = file.page.buy;
  if (buy !== null && focus.screen === LICENCE_BUY_SCREEN) return <BuyScreenOn buy={buy} i18n={i18n} binding={binding} focus={focus} />;
  if (buy !== null && focus.screen === LICENCE_VOUCHER_SCREEN) return <VoucherScreenOn voucher={buy.voucher} editor={file.editor} i18n={i18n} binding={binding} focus={focus} />;
  if (buy !== null && focus.screen === LICENCE_PHONE_SCREEN) return <PhoneScreenOn phone={buy.phone} i18n={i18n} binding={binding} focus={focus} />;
  if (focus.screen === LICENCE_ALLOW_SCREEN) return <AllowScreenOn allow={file.allow} i18n={i18n} binding={binding} focus={focus} />;
  if (focus.screen === LICENCE_SHARE_SCREEN) return <ShareScreen i18n={i18n} binding={binding} focus={focus} />;
  if (file.page.sure !== null && focus.screen === LICENCE_SURE_SCREEN) return <SureScreenOn sure={file.page.sure} view={file.page.view.value} i18n={i18n} binding={binding} focus={focus} />;
  return <LockScreen lock={file.lock} i18n={i18n} binding={binding} focus={focus} />;
}
