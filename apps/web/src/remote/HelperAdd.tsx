/**
 * A helper's "Add a source" tab (RELAY step 79d3, ADR-017, `/h`'s connected card): the pairing
 * page's form for an Xtream login or an M3U playlist link, with one guide link and a name, in its
 * words and through its checks (the controller's `add`). No file: a file goes up through the
 * pairing, whose code shows on the TV. The kind is a row of buttons, the chosen one pressed (a 48 px
 * tap each, as the Settings tab's). "Add to TV" waits while an add is on its way and while the link
 * isn't up; the TV asks whoever is there first and answers once its load ends, so the tab says both
 * meanwhile, then how it ended: nobody said yes, or the source in (and, when locked groups came in with no PIN set, where the PIN is set), the
 * pairing's words for a failure, or why no answer came.
 */
import type { FormEvent, ReactNode } from 'react';
import type { MessageKey } from '../phone/catalog';
import { statusKey } from '../phone/catalog';
import type { FieldKey, FieldProblem } from '../phone/form';
import type { RemoteAdd, RemoteAddEnd, RemoteAddField, RemoteAddType } from './state';

type T = (key: MessageKey, values?: Readonly<Record<string, string | number>>) => string;

/** What the tab asks for: the form's kind, a field typed in, the send (the controller's `add` with the form). */
export interface HelperAddActs {
  readonly type: (type: RemoteAddType) => void;
  readonly input: (key: RemoteAddField, value: string) => void;
  readonly send: () => void;
}

const TYPES: ReadonlyArray<{ readonly id: RemoteAddType; readonly text: MessageKey; readonly params: Readonly<Record<string, string>> }> = [
  { id: 'xtream', text: 'type.xtream', params: { name: 'Xtream' } },
  { id: 'm3u', text: 'type.m3u', params: { format: 'M3U' } },
];

/** A link's or a text's problem in the pairing page's words (a file's never come: the form has none). */
const PROBLEM_TEXT: Readonly<Partial<Record<FieldProblem, MessageKey>>> = { required: 'field.required', url: 'field.url', spaces: 'field.spaces', long: 'field.long' };
const LINK_PARAMS = { http: 'http://', https: 'https://' };

/** The words for how an add ended (`pin` says the source is in, then where the PIN is set). */
function endText(end: RemoteAddEnd, type: RemoteAddType): MessageKey {
  if (end === 'ok' || end === 'pin') return 'helper.add.ok';
  if (end === 'auth_failed' || end === 'expired' || end === 'unreachable' || end === 'blocked' || end === 'declined') return statusKey(end, type);
  return `helper.add.${end}`;
}

export function HelperAdd({ t, add, live, acts }: { readonly t: T; readonly add: RemoteAdd; readonly live: boolean; readonly acts: HelperAddActs }): ReactNode {
  const { busy, values, problems, end, type } = add;
  const field = (key: RemoteAddField, label: MessageKey, options: { readonly hint?: string; readonly kind?: string; readonly dir?: 'ltr' | 'auto'; readonly maxLength: number }): ReactNode => {
    const id = `add-${key}`;
    const problem = problems[(key === 'epg' ? 'epg0' : key) as FieldKey];
    const text = problem === undefined ? null : t(PROBLEM_TEXT[problem] ?? 'field.required', LINK_PARAMS);
    const described = [options.hint === undefined ? null : `${id}-hint`, text === null ? null : `${id}-problem`].filter((x) => x !== null).join(' ');
    return (
      <div className="phone__field" data-field={key}>
        <label className="phone__label" htmlFor={id}>
          {t(label)}
        </label>
        <input
          id={id}
          data-testid={id}
          className="phone__input"
          type={options.kind ?? 'text'}
          dir={options.dir ?? 'ltr'}
          value={key === 'epg' ? (values.epg[0] ?? '') : values[key]}
          onChange={(event) => acts.input(key, event.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={options.maxLength}
          readOnly={busy}
          aria-invalid={text === null ? undefined : true}
          aria-describedby={described === '' ? undefined : described}
        />
        {options.hint === undefined ? null : (
          <p id={`${id}-hint`} className="phone__hint">
            {options.hint}
          </p>
        )}
        {text === null ? null : (
          <p id={`${id}-problem`} className="phone__problem">
            {text}
          </p>
        )}
      </div>
    );
  };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (!busy && live) acts.send();
  };
  return (
    <div className="phone__panel" role="tabpanel" id="panel-add" aria-labelledby="tab-add" data-testid="panel-add">
      <p className="phone__muted">{t('helper.add.body')}</p>
      <form noValidate onSubmit={submit} data-testid="add-form">
        <div className="phone__field" role="group" aria-labelledby="add-type">
          <p id="add-type" className="phone__label">
            {t('form.type')}
          </p>
          <div className="phone__options" data-testid="add-type">
            {TYPES.map((choice) => (
              <button key={choice.id} type="button" className="phone__option" aria-pressed={type === choice.id} disabled={busy} onClick={() => acts.type(choice.id)} data-testid={`add-type-${choice.id}`}>
                {t(choice.text, choice.params)}
              </button>
            ))}
          </div>
        </div>
        {type === 'xtream' ? (
          <>
            {field('server', 'field.server', { hint: t('field.serverHint', { scheme: 'http://' }), kind: 'url', maxLength: 2048 })}
            {field('username', 'field.username', { dir: 'auto', maxLength: 256 })}
            {field('password', 'field.password', { kind: 'password', dir: 'auto', maxLength: 256 })}
          </>
        ) : (
          field('playlist', 'field.playlist', { hint: t('field.linkHint', LINK_PARAMS), kind: 'url', maxLength: 2048 })
        )}
        {field('epg', 'field.epg', { hint: t('field.epgHint', { format: 'XMLTV' }), kind: 'url', maxLength: 2048 })}
        {field('name', 'field.name', { hint: t('field.nameHint'), dir: 'auto', maxLength: 80 })}
        <p className="phone__private">{t('form.private')}</p>
        {Object.keys(problems).length > 0 ? (
          <p role="alert" className="phone__error" data-error="problems">
            {t('form.check')}
          </p>
        ) : null}
        <p role="status" aria-live="polite" className={end === 'ok' || end === 'pin' ? 'phone__result' : 'phone__muted'} data-testid="add-status" data-end={busy ? 'adding' : (end ?? '')}>
          {busy ? t('helper.add.adding') : end === null ? null : t(endText(end, type))}
          {end === 'pin' && !busy ? ' ' + t('helper.add.pin') : null}
        </p>
        <button type="submit" className="phone__button" disabled={busy || !live} data-testid="add-send">
          {t('helper.add.send')}
        </button>
      </form>
    </div>
  );
}
