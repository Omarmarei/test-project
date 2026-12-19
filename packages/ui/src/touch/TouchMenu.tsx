import { Sheet } from './Sheet';
import './TouchMenu.css';

export interface TouchMenuItem {
  readonly id: string;
  /** From the catalogs. */
  readonly label: string;
}

export interface TouchMenuProps {
  readonly open: boolean;
  /** What the menu is about (a channel's name). */
  readonly title: string;
  readonly closeLabel: string;
  readonly items: readonly TouchMenuItem[];
  /** An item tapped: the menu closes first (`onClose`), then this. */
  readonly onPick: (id: string) => void;
  readonly onClose: () => void;
  readonly testId?: string;
}

/**
 * The long-press menu (RELAY step 102e2): a sheet of actions on one thing, each a full-width
 * button of 48 px or more. A tap on one closes the menu and picks it.
 */
export function TouchMenu({ open, title, closeLabel, items, onPick, onClose, testId }: TouchMenuProps) {
  return (
    <Sheet open={open} title={title} closeLabel={closeLabel} onClose={onClose} testId={testId}>
      <div class="tk-menu" role="list">
        {items.map((item) => (
          <div key={item.id} role="listitem">
            <button
              type="button"
              class="tk-menu__item"
              data-item={item.id}
              onClick={() => {
                onClose();
                onPick(item.id);
              }}
            >
              {item.label}
            </button>
          </div>
        ))}
      </div>
    </Sheet>
  );
}
