import { useSignal } from '@preact/signals';
import { useEffect, useLayoutEffect, useMemo } from 'preact/hooks';
import type { Platform } from '@lablo/platform-api';
import type { Focus, ItemBinding } from '@lablo/ui';
import { Spinner, connectRemote, focusClass, useFocus, useZone } from '@lablo/ui';
import type { TvLocale } from '../backup/BackupStartApp';
import { startLocale } from '../backup/BackupStartApp';
import type { AppI18n } from '../i18n';
import { appI18n, loadLanguage } from '../i18n';
import { PinPadScreen } from '../parental/PinPad';
import { PIN_SCREEN } from '../parental/parental';
import type { Who } from './who';
import { WHO_ZONE } from './who';
import '../onboarding/onboarding.css';
import './who.css';

/** The circle's mark: a named viewer's first letter (a surrogate pair kept whole), else its place's number. */
export function viewerMark(name: string | null, place: string): string {
  if (name === null) return place;
  const first = name.charCodeAt(0);
  return (first >= 0xd800 && first <= 0xdbff ? name.substring(0, 2) : name.charAt(0)).toUpperCase();
}

/**
 * "Who's watching?" (RELAY step 81c2): the title and a tile per viewer in a row, each a circle in
 * its colour with its mark, its name (no name: "Viewer {n}" by its place) and "Kids" for a kids
 * viewer. The root carries the focus as onboarding's does (`data-screen`, `data-zone`,
 * `data-index`), for the e2e's remote driver.
 */
export function WhoView({ who, i18n, item, focus }: { who: Who; i18n: AppI18n; item: (index: number) => ItemBinding; focus: Pick<Focus, 'screen' | 'zone' | 'index'> }) {
  const { t } = i18n;
  const tiles = who.viewers.map((viewer, i) => {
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
          {viewerMark(viewer.name, place)}
        </span>
        {viewer.name === null ? (
          <span class="who__name">{t('viewers.defaultName', { n: i + 1 })}</span>
        ) : (
          <span class="who__name" dir="auto" translate={false}>
            {viewer.name}
          </span>
        )}
        {viewer.kind === 'kids' && <span class="who__kids">{t('viewers.kids')}</span>}
      </div>
    );
  });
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
          {t('viewers.pickTitle')}
        </h1>
        <div class="who__tiles">{tiles}</div>
      </div>
    </main>
  );
}

function WhoScreen({ who, i18n }: { who: Who; i18n: AppI18n }) {
  // Re-renders on each focus change (the tiles' state).
  const focus = useFocus(who.binding);
  if (focus.screen === PIN_SCREEN) return <PinPadScreen parental={who.parental} i18n={i18n} binding={who.binding} focus={focus} />;
  return <WhoTiles who={who} i18n={i18n} focus={focus} />;
}

function WhoTiles({ who, i18n, focus }: { who: Who; i18n: AppI18n; focus: Focus }) {
  const zone = useZone(who.binding, who.binding.nav.top, WHO_ZONE);
  return <WhoView who={who} i18n={i18n} item={(i) => zone.item(i)} focus={focus} />;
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
