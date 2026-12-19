import './TouchField.css';

/** What a field holds: it picks the system keyboard and how the text runs. */
export type TouchFieldKind = 'text' | 'url' | 'password' | 'number';

let fields = 0;

/** A new id for a field's parts (label, hint), unique on the page. */
export function fieldId(): string {
  fields += 1;
  return `tk-field-${fields}`;
}

export interface TouchFieldProps {
  /** From the catalogs: shown above the box, and the field's name. */
  readonly label: string;
  readonly value: string;
  readonly onInput: (value: string) => void;
  readonly kind?: TouchFieldKind;
  /** A line under the box (from the catalogs), read with the field. */
  readonly hint?: string;
  /** What is wrong with the value (from the catalogs): shown instead of the hint, and the field is marked invalid. */
  readonly error?: string;
  /** The keyboard's Enter key: `next` between fields, `done` on the last. */
  readonly enterKey?: 'next' | 'done' | 'go' | 'search';
  /** The ids of the field's input and its line: a component that keeps them (`fieldId()`) across draws. */
  readonly id: string;
  readonly testId?: string;
}

/**
 * A form field for the system keyboard (RELAY step 102e2): a real `<input>` with its label (a
 * `<label for>`, so TalkBack reads it and a tap on the label focuses the box), at least 48 px
 * tall. Addresses and passwords run left to right in every language and are never corrected or
 * capitalised; other text takes its own direction (`dir="auto"`).
 */
export function TouchField({ label, value, onInput, kind = 'text', hint, error, enterKey, id, testId }: TouchFieldProps) {
  const line = error ?? hint;
  const plain = kind === 'text';
  return (
    <div class={`tk-field${error === undefined ? '' : ' is-invalid'}`} data-testid={testId}>
      <label class="tk-field__label" for={id}>
        {label}
      </label>
      <input
        id={id}
        class="tk-field__input"
        type={kind === 'number' ? 'text' : kind}
        inputMode={kind === 'number' ? 'numeric' : kind === 'url' ? 'url' : 'text'}
        dir={plain ? 'auto' : 'ltr'}
        value={value}
        autoComplete="off"
        autoCapitalize={plain ? 'sentences' : 'off'}
        autoCorrect={plain ? 'on' : 'off'}
        spellcheck={plain}
        enterKeyHint={enterKey}
        aria-invalid={error === undefined ? undefined : 'true'}
        aria-describedby={line === undefined ? undefined : `${id}-line`}
        onInput={(event) => {
          onInput((event.currentTarget as HTMLInputElement).value);
        }}
      />
      {line !== undefined && (
        <p class="tk-field__line" id={`${id}-line`} role={error === undefined ? undefined : 'alert'}>
          {line}
        </p>
      )}
    </div>
  );
}
