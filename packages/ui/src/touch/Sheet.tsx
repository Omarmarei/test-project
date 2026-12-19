import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { TouchButton } from './TouchButton';
import './Sheet.css';

/**
 * The keys that mean Back on a touch device: Android's Back reaches the WebView as `GoBack`
 * (the shell, step 101c), a desktop or a tablet's keyboard sends `Escape`, a browser `BrowserBack`.
 */
export const BACK_KEYS: readonly string[] = ['GoBack', 'Escape', 'BrowserBack'];

/** The close button's cross: drawn the same on both sides. */
const CLOSE_ICON = (
  <svg viewBox="0 0 24 24">
    <path d="M6.4 5L5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6z" />
  </svg>
);

export interface SheetProps {
  /** Shown or not: a closed sheet draws nothing. */
  readonly open: boolean;
  /** From the catalogs: its heading, and the dialog's name for screen readers. */
  readonly title: string;
  /** The close button's name (from the catalogs). */
  readonly closeLabel: string;
  /** Back, a tap outside it, or its close button. */
  readonly onClose: () => void;
  readonly children?: ComponentChildren;
  readonly testId?: string;
}

/**
 * A panel up from the bottom of the screen (RELAY step 102e2), over a scrim: a modal dialog
 * with a heading and a close button. Back (`BACK_KEYS`), a tap on the scrim or the close button
 * call `onClose`; Back taken here goes no further (the app's own Back would also leave a screen).
 * Taller content scrolls inside it, up to 85% of the screen.
 */
export function Sheet({ open, title, closeLabel, onClose, children, testId }: SheetProps) {
  const downOnScrim = useRef(false);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (BACK_KEYS.indexOf(event.key) < 0) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    // In the capture phase, before the app's key handling.
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div class="tk-sheet" data-testid={testId}>
      <div
        class="tk-sheet__scrim"
        data-part="scrim"
        aria-hidden="true"
        onPointerDown={() => {
          downOnScrim.current = true;
        }}
        onClick={() => {
          // Only a press that began here: the lift of the long press that opened a menu lands on
          // the scrim too, and must leave it open.
          if (downOnScrim.current) onClose();
          downOnScrim.current = false;
        }}
      />
      <div class="tk-sheet__panel" role="dialog" aria-modal="true" aria-label={title}>
        <div class="tk-sheet__head">
          <h2 class="tk-sheet__title">{title}</h2>
          <TouchButton label={closeLabel} icon={CLOSE_ICON} iconOnly onPress={onClose} testId={testId === undefined ? undefined : `${testId}-close`} />
        </div>
        <div class="tk-sheet__body">{children}</div>
      </div>
    </div>
  );
}
