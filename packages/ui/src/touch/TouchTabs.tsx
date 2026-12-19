import type { ComponentChildren } from 'preact';
import './TouchTabs.css';

export interface TouchTab {
  readonly id: string;
  /** From the catalogs: shown under the icon, and the tab's name. */
  readonly label: string;
  /** An inline SVG. */
  readonly icon: ComponentChildren;
}

/** Where the tabs sit: along the bottom (phones), or a rail down the start side (tablets, wide screens). */
export type TabsPlacement = 'bottom' | 'side';

/** The width from which the tabs become a side rail (look A, step 100d: a tablet, or a phone on its side). */
export const SIDE_RAIL_FROM = 800;

/** The tabs' placement on a screen `width` CSS px wide. */
export function tabsPlacement(width: number): TabsPlacement {
  return width >= SIDE_RAIL_FROM ? 'side' : 'bottom';
}

export interface TouchTabsProps {
  readonly tabs: readonly TouchTab[];
  /** The tab shown. */
  readonly current: string;
  readonly onPick: (id: string) => void;
  readonly placement: TabsPlacement;
  /** The tab bar's name for screen readers, when the screen has more than one. */
  readonly label?: string;
  readonly testId?: string;
}

/**
 * The app's tabs for the finger (RELAY step 102e1, look A): a tab list of real buttons, each
 * 48 px or more, along the bottom or as a rail down the start side (right to left: the right).
 */
export function TouchTabs({ tabs, current, onPick, placement, label, testId }: TouchTabsProps) {
  return (
    <nav class={`tk-tabs tk-tabs--${placement}`} aria-label={label} data-testid={testId} data-placement={placement}>
      <div class="tk-tabs__list" role="tablist" aria-orientation={placement === 'side' ? 'vertical' : 'horizontal'}>
        {tabs.map((tab) => {
          const on = tab.id === current;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={on ? 'true' : 'false'}
              class={`tk-tabs__tab${on ? ' is-current' : ''}`}
              data-tab={tab.id}
              onClick={() => {
                onPick(tab.id);
              }}
            >
              <span class="tk-tabs__icon" aria-hidden="true">
                {tab.icon}
              </span>
              <span class="tk-tabs__label">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
