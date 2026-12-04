/**
 * A helper's Settings tab (RELAY step 79d2, ADR-017, `/h`'s connected card): the TV's six as its
 * last `prefs` answer gave them, in the TV's own words: the app's language, "Larger text", and the
 * subtitles' language, size, box and colour. Each is a row of buttons, the chosen one pressed (a
 * 48 px tap each, as the page's other buttons). A press sends that one value at once
 * (`remote.prefs({ one })`) and shows while it goes; every button waits while a read or a change is
 * on its way and while the link isn't up. Before the first answer the tab says only that it is
 * reading the TV. A refusal, or no answer, is said with Try again (a read).
 */
import type { ReactNode } from 'react';
import type { RelayPrefs, RelayPrefsSet } from '@lablo/protocol/relay-frames';
import { RELAY_APP_LANGS, RELAY_CAPTION_BACKGROUNDS, RELAY_CAPTION_COLORS, RELAY_SUBTITLE_LANGS, RELAY_SUBTITLE_SIZES } from '@lablo/protocol/relay-frames';
import type { MessageKey } from '../phone/catalog';
import type { RemotePrefs, RemotePrefsNote } from './state';

type T = (key: MessageKey, values?: Readonly<Record<string, string | number>>) => string;

/** A choice of a setting: its id in the page (the value; `off`/`on` for "Larger text", `off` for no subtitles), its words, and the change it sends. */
interface Choice {
  readonly id: string;
  readonly text: MessageKey;
  readonly set: RelayPrefsSet;
}

type GroupId = keyof RelayPrefs;

/** The six in the panel's order, each with its choices. */
const GROUPS: ReadonlyArray<{ readonly id: GroupId; readonly label: MessageKey; readonly choices: readonly Choice[] }> = [
  { id: 'lang', label: 'helper.prefs.lang', choices: RELAY_APP_LANGS.map((lang) => ({ id: lang, text: `helper.prefs.${lang}` as const, set: { lang } })) },
  {
    id: 'large',
    label: 'helper.prefs.large',
    choices: [
      { id: 'off', text: 'helper.prefs.largeOff', set: { large: false } },
      { id: 'on', text: 'helper.prefs.largeOn', set: { large: true } },
    ],
  },
  {
    id: 'subs',
    label: 'helper.prefs.subs',
    choices: [{ id: 'off', text: 'helper.prefs.subsOff', set: { subs: null } }, ...RELAY_SUBTITLE_LANGS.map((subs) => ({ id: subs, text: `helper.prefs.${subs}` as const, set: { subs } }))],
  },
  { id: 'size', label: 'helper.prefs.size', choices: RELAY_SUBTITLE_SIZES.map((size) => ({ id: size, text: `helper.prefs.size.${size}` as const, set: { size } })) },
  { id: 'bg', label: 'helper.prefs.bg', choices: RELAY_CAPTION_BACKGROUNDS.map((bg) => ({ id: bg, text: `helper.prefs.bg.${bg}` as const, set: { bg } })) },
  { id: 'color', label: 'helper.prefs.color', choices: RELAY_CAPTION_COLORS.map((color) => ({ id: color, text: `helper.prefs.color.${color}` as const, set: { color } })) },
];

const NOTE_TEXT: Readonly<Record<RemotePrefsNote, MessageKey>> = { refused: 'helper.prefs.refused', failed: 'helper.prefs.failed' };

/** The chosen choice's id in a group: the value, `off`/`on` for "Larger text", `off` for no subtitles. */
function chosen(shown: RelayPrefs, group: GroupId): string {
  const value = shown[group];
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  return value ?? 'off';
}

export function HelperPrefs({ t, prefs, live, send }: { readonly t: T; readonly prefs: RemotePrefs; readonly live: boolean; readonly send: (set?: RelayPrefsSet) => void }): ReactNode {
  // What a change on its way asks shows until the TV answers with the six.
  const shown: RelayPrefs | null = prefs.values === null ? null : { ...prefs.values, ...prefs.asked };
  const off = !live || prefs.busy;
  return (
    <div className="phone__panel" role="tabpanel" id="panel-settings" aria-labelledby="tab-settings" aria-busy={prefs.busy} data-testid="panel-settings">
      <p className="phone__muted">{t('helper.prefs.body')}</p>
      {prefs.note === null ? null : (
        <>
          <p role="alert" className="phone__error" data-testid="prefs-note" data-note={prefs.note}>
            {t(NOTE_TEXT[prefs.note])}
          </p>
          <button type="button" className="phone__act" disabled={!live} onClick={() => send()} data-testid="prefs-retry">
            {t('helper.tvs.again')}
          </button>
        </>
      )}
      {shown === null
        ? prefs.note === null && (
            <p role="status" className="phone__muted" data-testid="prefs-reading">
              {t('helper.prefs.reading')}
            </p>
          )
        : GROUPS.map((group) => (
            <fieldset key={group.id} className="phone__choices" aria-describedby={group.id === 'large' ? 'pref-large-hint' : undefined} data-testid={`prefs-${group.id}`}>
              <legend className="phone__label">{t(group.label)}</legend>
              <div className="phone__options">
                {group.choices.map((choice) => (
                  <button
                    key={choice.id}
                    type="button"
                    className="phone__option"
                    aria-pressed={chosen(shown, group.id) === choice.id}
                    disabled={off}
                    onClick={() => send(choice.set)}
                    data-testid={`pref-${group.id}-${choice.id}`}
                  >
                    {t(choice.text)}
                  </button>
                ))}
              </div>
              {group.id === 'large' ? (
                <p id="pref-large-hint" className="phone__hint" data-testid="pref-large-hint">
                  {t('helper.prefs.largeHint')}
                </p>
              ) : null}
            </fieldset>
          ))}
    </div>
  );
}
