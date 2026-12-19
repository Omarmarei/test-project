import type { ComponentChildren } from 'preact';
import './TouchButton.css';

/** The smallest a touch target may be, in CSS px each way (Android's accessibility guideline). */
export const TOUCH_TARGET = 48;

export interface TouchButtonProps {
  /** From the catalogs. An icon-only button doesn't show it: it is the button's name (`aria-label`). */
  readonly label: string;
  readonly variant?: 'primary' | 'secondary' | 'danger';
  readonly disabled?: boolean;
  /** An inline SVG before the label. */
  readonly icon?: ComponentChildren;
  /** The icon alone: a round button of `TOUCH_TARGET` px, the label its name. Needs `icon`. */
  readonly iconOnly?: boolean;
  /** The label's language when it isn't the screen's (a language's own name). */
  readonly lang?: string;
  readonly onPress?: () => void;
  readonly testId?: string;
}

/**
 * A button for the finger (RELAY step 102e1): a real `<button>`, never smaller than
 * `TOUCH_TARGET` px either way, with its name for TalkBack. It takes no focus state: on a touch
 * screen a press is the whole interaction.
 */
export function TouchButton({ label, variant = 'secondary', disabled = false, icon, iconOnly = false, lang, onPress, testId }: TouchButtonProps) {
  const bare = iconOnly && icon !== undefined;
  return (
    <button
      type="button"
      class={`tk-button tk-button--${variant}${bare ? ' tk-button--icon' : ''}`}
      aria-label={bare ? label : undefined}
      disabled={disabled}
      data-testid={testId}
      onClick={disabled ? undefined : onPress}
    >
      {icon !== undefined && (
        <span class="tk-button__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      {!bare && (
        <span class="tk-button__label" lang={lang} translate={lang === undefined ? undefined : false}>
          {label}
        </span>
      )}
    </button>
  );
}
