import { useSignal } from '@preact/signals';
import { useEffect, useLayoutEffect, useMemo } from 'preact/hooks';
import type { Platform } from '@lablo/platform-api';
import type { Focus, ItemBinding } from '@lablo/ui';
import { Button, Spinner, connectRemote, focusClass, useFocus, useZone } from '@lablo/ui';
import { MAX_VIEWERS } from '@lablo/data/viewers';
import type { TvLocale } from '../backup/BackupStartApp';
import { startLocale } from '../backup/BackupStartApp';
import type { AppI18n } from '../i18n';
import { appI18n, loadLanguage } from '../i18n';
import { LoadingScreen } from '../lazy/LoadingScreen';
import { PinPadScreen } from '../parental/PinPad';
import { PIN_SCREEN } from '../parental/parental';
import { viewerFace } from './avatars';
import { VIEWER_NAME } from './name-form';
import { NameDialog, viewerName } from './ViewersPage';
import type { Who } from './who';
import { WHO_FORGOT, WHO_START, WHO_ZONE } from './who';
import '../onboarding/onboarding.css';
import './who.css';

/**
 * "Who's watching?" (RELAY step 81c2): the title and a tile per viewer in a row, each a circle in
 * its colour with its picture or its mark (step 96w), its name (no name: "Me" for the main one, "Viewer {n}" by its place) and "Kids" for a kids
 * viewer; "+ Add" last while there is room (step 96v); under them "Forgot your PIN?" where the PIN
 * may be asked (step 96u3, `forgot`), that the PIN changed once a new one was kept, and that a new
 * viewer wasn't added. The one viewer's intro as setup ends (step 96w, `start`): its own title, a
 * line on what a profile is, and "Start watching" under the tiles. The root carries the focus as onboarding's does (`data-screen`, `data-zone`,
 * `data-index`), for the e2e's remote driver.
 */
export function WhoView({ who, i18n, item, forgot, start, focus }: { who: Who; i18n: AppI18n; item: (index: number) => ItemBinding; forgot?: ItemBinding; start?: ItemBinding; focus: Pick<Focus, 'screen' | 'zone' | 'index'> }) {
  const { t } = i18n;
  const viewers = who.viewers.value;
  const tiles = viewers.map((viewer, i) => {
    const place = i18n.number(i + 1);
    const bound = item(i);
    return (
      <div
        key={viewer.id}
        class={focusClass(`who__tile who__tile--c${viewer.colour}`, bound.state)}
        role="button"
        data-testid={`who-${i}`}
        data-viewer={viewer.id}
        data-kind={viewer.kind}
        data-state={bound.state}
        onMouseMove={bound.onHover}
        onClick={bound.onPress}
      >
        <span class="who__circle" aria-hidden="true">
          {viewerFace(viewer, place)}
        </span>
        {viewer.name === null ? (
          <span class="who__name">{viewerName(i18n, viewer, i)}</span>
        ) : (
          <span class="who__name" dir="auto" translate={false}>
            {viewer.name}
          </span>
        )}
        {viewer.kind === 'kids' && <span class="who__kids">{t('viewers.kids')}</span>}
      </div>
    );
  });
  if (viewers.length < MAX_VIEWERS) {
    const bound = item(viewers.length);
    tiles.push(
      <div key="add" class={focusClass('who__tile', bound.state)} role="button" data-testid="who-add" data-state={bound.state} onMouseMove={bound.onHover} onClick={bound.onPress}>
        <span class="who__circle who__circle--add" aria-hidden="true">
          +
        </span>
        <span class="who__name">{t('viewers.addTile')}</span>
      </div>,
    );
  }
  return (
    <main
      class="onboarding who"
      data-testid="who"
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-stored={who.stored.value}
      data-busy={String(who.busy.value)}
    >
      <div class="who__panel">
        <h1 class="onboarding__title who__title" data-testid="who-title">
          {start === undefined ? t('viewers.pickTitle') : t('viewers.introTitle')}
        </h1>
        {start !== undefined && (
          <p class="who__line" data-testid="who-line">
            {t('viewers.intro')}
          </p>
        )}
        <div class="who__tiles">{tiles}</div>
        {start !== undefined && (
          <div class="who__under">
            <Button label={t('viewers.introStart')} variant="primary" {...start} testId="who-start" />
          </div>
        )}
        {forgot !== undefined && (
          <div class="who__under">
            <Button label={t('parental.forgot')} {...forgot} testId="who-forgot" />
          </div>
        )}
        {who.changedPin.value && (
          <p class="who__changed" role="status" data-testid="who-pin-changed">
            {t('parental.changed')}
          </p>
        )}
        {who.failed.value && (
          <p class="who__changed" role="alert" data-testid="who-failed">
            {t('viewers.failed')}
          </p>
        )}
      </div>
    </main>
  );
}

function WhoScreen({ who, i18n }: { who: Who; i18n: AppI18n }) {
  // Re-renders on each focus change (the tiles' state).
  let focus = useFocus(who.binding);
  if (focus.screen === PIN_SCREEN) return <PinPadScreen parental={who.parental} i18n={i18n} binding={who.binding} focus={focus} />;
  // "Forgot your PIN?" (step 96u3): settings.js' login check once it is in; its loading screen first (the tiles stay for its first moments).
  const check = who.check;
  if (check !== null) {
    const opened = check.loaded.value;
    if (opened !== null && opened.screens.indexOf(focus.screen) !== -1) return <opened.Screen opened={opened} i18n={i18n} binding={who.binding} focus={focus} />;
    if (focus.screen === check.id) {
      const phase = check.phase.value;
      if (phase !== 'quiet') return <LoadingScreen phase={phase} i18n={i18n} binding={who.binding} focus={focus} />;
      focus = check.under.value ?? focus;
    }
  }
  const under = who.intro.value ? <WhoTilesStart who={who} i18n={i18n} focus={focus} /> : check === null ? <WhoTiles who={who} i18n={i18n} focus={focus} /> : <WhoTilesForgot who={who} i18n={i18n} focus={focus} />;
  if (focus.screen !== VIEWER_NAME) return under;
  return (
    <>
      {under}
      {who.renaming.value ? (
        <NameDialog i18n={i18n} binding={who.binding} title={i18n.t('viewers.rename')} form={who.form} place={1} />
      ) : (
        <NameDialog i18n={i18n} binding={who.binding} title={i18n.t('viewers.add')} form={who.form} place={who.viewers.value.length + 1} />
      )}
    </>
  );
}

function WhoTiles({ who, i18n, focus }: { who: Who; i18n: AppI18n; focus: Focus }) {
  const zone = useZone(who.binding, who.home, WHO_ZONE);
  return <WhoView who={who} i18n={i18n} item={(i) => zone.item(i)} focus={focus} />;
}

/** The intro: the tile with "Start watching" under it (step 96w). */
function WhoTilesStart({ who, i18n, focus }: { who: Who; i18n: AppI18n; focus: Focus }) {
  const zone = useZone(who.binding, who.home, WHO_ZONE);
  const start = useZone(who.binding, who.home, WHO_START);
  return <WhoView who={who} i18n={i18n} item={(i) => zone.item(i)} start={start.item(0)} focus={focus} />;
}

/** The tiles with "Forgot your PIN?" under them (step 96u3). */
function WhoTilesForgot({ who, i18n, focus }: { who: Who; i18n: AppI18n; focus: Focus }) {
  const zone = useZone(who.binding, who.home, WHO_ZONE);
  const forgot = useZone(who.binding, who.home, WHO_FORGOT);
  return <WhoView who={who} i18n={i18n} item={(i) => zone.item(i)} forgot={forgot.item(0)} focus={focus} />;
}

/**
 * The picker's root (RELAY step 81c2): in the profile's language in the TV's region, as "Welcome
 * back" (`startLocale`), setting `<html lang dir>` and the remote's LEFT/RIGHT before it is
 * painted; the spinner until the language is in and the viewer stored is known. Larger text is
 * already on `<html>` (main applied the profile's appearance before the picker).
 */
export function WhoApp({ platform, who }: { platform: Platform; who: Who }) {
  const tv = useSignal<TvLocale | null>(null);
  useEffect(() => {
    let closed = false;
    const keep = (locale: TvLocale): void => {
      if (!closed) tv.value = locale;
    };
    platform.info().then(
      (info) => void loadLanguage(startLocale({ tag: info.locale, country: info.country }, who.language).language).then(() => keep({ tag: info.locale, country: info.country })),
      () => void loadLanguage(startLocale({ tag: 'en-US', country: null }, who.language).language).then(() => keep({ tag: 'en-US', country: null })),
    );
    return () => {
      closed = true;
    };
  }, [platform, who]);
  const known = tv.value;
  const i18n = useMemo(() => (known === null ? null : appI18n(startLocale(known, who.language))), [known, who]);
  useLayoutEffect(() => {
    if (i18n === null) return;
    who.nav.setDir(i18n.locale.dir);
    document.documentElement.lang = i18n.locale.tag;
    document.documentElement.dir = i18n.locale.dir;
  }, [who, i18n]);
  useEffect(() => connectRemote({ platform, nav: who.nav, target: window }), [platform, who]);

  if (i18n === null || !who.ready.value) {
    return (
      <main class="onboarding" data-testid="onboarding" data-ready="false">
        <Spinner size="l" />
      </main>
    );
  }
  return <WhoScreen who={who} i18n={i18n} />;
}
