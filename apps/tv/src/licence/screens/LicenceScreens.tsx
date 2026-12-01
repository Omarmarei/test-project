import type { Focus, FocusBinding } from '@lablo/ui';
import type { AppI18n } from '../../i18n';
import { CodeScreen } from './CodeScreen';
import { LICENCE_CODE_SCREEN } from './household';
import { LICENCE_SCREEN } from './licence-page';
import { LicenceScreen } from './LicencePage';
import type { LicenceFile } from './licence';
import { LockScreen } from './LockCard';

/** licence.js's screens as the live screen paints them (RELAY step 72c): the Licence page, the Lablo code (step 73a), or the lock card with its exit dialog. */
export function LicenceScreens({ file, i18n, binding, focus }: { file: Pick<LicenceFile, 'page' | 'lock'>; i18n: AppI18n; binding: FocusBinding; focus: Focus }) {
  if (focus.screen === LICENCE_SCREEN) return <LicenceScreen page={file.page} i18n={i18n} binding={binding} focus={focus} />;
  if (focus.screen === LICENCE_CODE_SCREEN) return <CodeScreen page={file.page} i18n={i18n} binding={binding} focus={focus} />;
  return <LockScreen lock={file.lock} i18n={i18n} binding={binding} focus={focus} />;
}
