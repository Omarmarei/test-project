import type { EditorBinding, FieldEditing, Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { Button, Spinner, TextField, useZone } from '@lablo/ui';
import type { AppI18n, MessageKey } from '../../i18n';
import type { CodeProblem } from '../../onboarding/code-text';
import type { AddTvAction, AddTvCover, AddTvNotice, AddTvPhase, AddTvScreen as AddTv } from './add-tv';
import { ADD_TV_FIELD, LINK_CODE_LENGTH, addTvActions } from './add-tv';
import './licence.css';

/**
 * Your TVs › "Add a TV" as drawn (RELAY step 73b2b2): the steps, the new TV's code (the user's own
 * text, left to right in both languages: the field's `dir="ltr"`), "Send"; then a spinner and how
 * far the code got, with "Close"; "TV added" with "Done". Every word comes from the catalogs.
 */

type Translate = AppI18n['t'];

/** What a field problem says. */
export function addTvProblemText(t: Translate, problem: CodeProblem | null): string | null {
  if (problem === 'required') return t('licence.addTvRequired');
  if (problem === 'length') return t('licence.addTvLength', { n: LINK_CODE_LENGTH });
  if (problem === 'invalid') return t('licence.addTvInvalid');
  return null;
}

/** What a notice says. */
export const ADD_TV_NOTICES: Readonly<Record<AddTvNotice, MessageKey>> = {
  unknown: 'licence.addTvUnknown',
  'new-code': 'licence.addTvNewCode',
  rate: 'licence.addTvRate',
  failed: 'licence.addTvFailed',
  full: 'licence.addTvFull',
  elsewhere: 'licence.addTvElsewhere',
  'join-failed': 'licence.addTvJoinFailed',
};

/** "TV added"'s line once it knows what covers the new TV (step 96m3, T7). */
export const ADD_TV_COVERS: Readonly<Record<AddTvCover, MessageKey>> = {
  home: 'licence.addTvHome',
  one: 'licence.addTvOne',
  upgrade: 'licence.addTvUpgrade',
};

const BUTTONS: Readonly<Record<AddTvAction, readonly [MessageKey, 'primary' | undefined]>> = {
  send: ['licence.send', 'primary'],
  close: ['action.close', undefined],
  done: ['licence.codeDone', 'primary'],
};

/** How far the code got while waiting (the e2e reads it). */
function progressOf(phase: AddTvPhase, received: boolean, trouble: boolean): string {
  if (phase !== 'waiting') return '';
  if (trouble) return 'trouble';
  return received ? 'received' : 'waiting';
}

/** The screen as drawn, hook-free. */
export function AddTvScreenView({
  i18n,
  phase,
  text,
  problem,
  notice,
  received,
  trouble,
  cover = null,
  field,
  button,
  edit,
  onValue,
}: {
  i18n: AppI18n;
  phase: AddTvPhase;
  text: string;
  problem: CodeProblem | null;
  notice: AddTvNotice | null;
  received: boolean;
  trouble: boolean;
  /** Once added: what covers the new TV (`null`: the plain "on your Lablo code"). */
  cover?: AddTvCover | null;
  field: ItemBinding;
  button: (index: number) => ItemBinding;
  edit: FieldEditing;
  onValue: (value: string) => void;
}) {
  const { t } = i18n;
  const buttons = (
    <div class="licence__buttons">
      {addTvActions(phase).map((action, i) => {
        const [words, variant] = BUTTONS[action];
        return <Button key={action} label={t(words)} variant={variant} {...button(i)} testId={'licence-add-tv-' + action} />;
      })}
    </div>
  );
  const attrs = { class: 'licence__page', 'data-testid': 'licence-add-tv', 'data-phase': phase, 'data-problem': problem ?? '', 'data-notice': notice ?? '', 'data-progress': progressOf(phase, received, trouble) };
  if (phase === 'typing') {
    return (
      <div {...attrs}>
        <header class="licence__header">
          <h1 class="licence__title" data-testid="licence-add-tv-title">
            {t('licence.addTv')}
          </h1>
        </header>
        <div class="licence__body">
          <p class="licence__p" data-testid="licence-add-tv-body">
            {t('licence.addTvBody')}
          </p>
          <div class="licence__field">
            <TextField id={ADD_TV_FIELD} label={t('licence.addTvField')} value={text} dir="ltr" hint={t('restore.fieldHint')} error={addTvProblemText(t, problem)} onValue={onValue} edit={edit} {...field} testId="licence-add-tv-field" />
          </div>
          {notice !== null && (
            <p class="licence__p licence__check licence__check--warn" role="alert" data-testid="licence-add-tv-notice" data-notice={notice}>
              {t(ADD_TV_NOTICES[notice])}
            </p>
          )}
        </div>
        {buttons}
      </div>
    );
  }
  const added = phase === 'added';
  const line = added ? t(cover === null ? 'licence.addTvJoined' : ADD_TV_COVERS[cover]) : phase === 'sending' ? t('licence.sending') : trouble ? t('pair.trouble') : received ? t('licence.addTvReceived') : t('licence.addTvWaiting');
  return (
    <div {...attrs}>
      <header class="licence__header">
        <h1 class="licence__title" data-testid="licence-add-tv-title">
          {added ? t('licence.addTvAdded') : t('licence.addTv')}
        </h1>
      </header>
      <div class="licence__body">
        <p class={trouble && !added ? 'licence__p licence__check licence__check--warn' : 'licence__p'} role="status" data-testid="licence-add-tv-state">
          {line}
        </p>
        {!added && (
          <div class="licence__spinner">
            <Spinner size="m" label={line} />
          </div>
        )}
      </div>
      {buttons}
    </div>
  );
}

/** "Add a TV" on the live navigator. */
export function AddTvScreen({ add, editor, i18n, binding, focus }: { add: AddTv; editor: EditorBinding; i18n: AppI18n; binding: FocusBinding; focus: Focus }) {
  const field = useZone(binding, binding.nav.top, 'field');
  const buttons = useZone(binding, binding.nav.top, 'actions');
  return (
    <main
      class="licence"
      data-testid="licence-add-tv-screen"
      data-editing={editor.editing.value ?? ''}
      data-ready="true"
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-pointer={String(focus.pointer)}
      data-dir={focus.dir}
    >
      <AddTvScreenView
        i18n={i18n}
        phase={add.phase.value}
        text={add.text.value}
        problem={add.problem.value}
        notice={add.notice.value}
        received={add.received.value}
        trouble={add.trouble.value}
        cover={add.cover.value}
        field={field.item(0)}
        button={(i) => buttons.item(i)}
        edit={editor.field(ADD_TV_FIELD)}
        onValue={(value) => add.setText(value)}
      />
    </main>
  );
}
