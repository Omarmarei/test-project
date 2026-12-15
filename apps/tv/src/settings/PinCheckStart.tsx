import type { Navigator, Focus, FocusBinding } from '@lablo/ui';
import type { AppI18n } from '../i18n';
import type { Pairing } from '../pairing/pair-state';
import { PAIR_SCREEN } from '../pairing/pair-state';
import { PairPage } from '../pairing/PairPage';
import { PinCheckPages } from './ParentalPage';
import type { PinCheck, PinCheckOptions } from './pin-check';
import { CHECK_SCREEN, PIN_CHECK_SCREENS, createPinCheck } from './pin-check';
import { LoginDialog } from './SettingsScreen';

/**
 * The PIN's login check at the start (RELAY step 96u3): "Who's watching?"'s "Forgot your PIN?".
 * Settings › "Parental control" is an adult's, and every adult's start asks the PIN, so someone
 * who forgot it has no other way to a new one. The same check (`createPinCheck`: one source's
 * login typed again, or sent from the phone, or the phone's file again) on the picker's navigator,
 * with the screens drawn here: the live screen, which paints Settings', isn't up yet.
 *
 * Where nothing can be checked the dialog says the way out (`pinCheck.noneStart`): an adult
 * profile opens without the PIN while nothing on the TV can play (`QueryService.setViewer`), and
 * the app installed again brings a TV there.
 */
export interface StartPinCheckOptions extends Omit<PinCheckOptions, 'phone'> {
  /** The pairing screen on the same navigator ("Use your phone", "Send the file from your phone"). */
  readonly pairing: (nav: Navigator) => Pairing;
}

export interface StartPinCheck {
  readonly check: PinCheck;
  readonly pairing: Pairing;
  /** The screens `Screen` paints. */
  readonly screens: readonly string[];
  readonly Screen: typeof StartCheckScreen;
  dispose(): void;
}

export function StartCheckScreen({ opened, i18n, binding, focus }: { opened: StartPinCheck; i18n: AppI18n; binding: FocusBinding; focus: Focus }) {
  const { check, pairing } = opened;
  const typing = check.form.source.value;
  return (
    <main
      class="settings"
      data-testid="pin-check-screen"
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-pending={check.pending.value}
      data-editing={check.form.editor.editing.value ?? ''}
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-pointer={String(focus.pointer)}
      data-dir={focus.dir}
    >
      {focus.screen === PAIR_SCREEN ? <PairPage pairing={pairing} binding={binding} i18n={i18n} /> : <PinCheckPages i18n={i18n} binding={binding} focus={focus} check={check} under={null} start />}
      {focus.screen === CHECK_SCREEN && typing !== null && <LoginDialog i18n={i18n} binding={binding} form={check.form} source={typing} />}
    </main>
  );
}

export function openPinCheck(options: StartPinCheckOptions): StartPinCheck {
  const pairing = options.pairing(options.nav);
  const check = createPinCheck({ ...options, phone: (matches, matched) => pairing.check(matches, matched) });
  return {
    check,
    pairing,
    screens: PIN_CHECK_SCREENS.concat(PAIR_SCREEN),
    Screen: StartCheckScreen,
    dispose(): void {
      check.dispose();
      pairing.dispose();
    },
  };
}
