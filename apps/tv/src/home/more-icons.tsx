import type { ComponentChildren } from 'preact';
import type { MoreTile } from './home-more';

/** An icon of "Get more from Lablo" (step 96q1): ours, filled with the text's colour, beside words that say the same. */
const icon = (d: string): ComponentChildren => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path fill-rule="evenodd" d={d} />
  </svg>
);

/** Each tile's icon: a star, a crescent, a phone, two people, a cross. */
export const MORE_ICONS: Readonly<Record<MoreTile, ComponentChildren>> = {
  follow: icon('M12 2.2 14.9 8.6 21.8 9.4 16.7 14.1 18.1 21 12 17.5 5.9 21 7.3 14.1 2.2 9.4 9.1 8.6z'),
  prayer: icon('M14.5 2.6a9.5 9.5 0 1 0 6.9 13.2 7.6 7.6 0 1 1-6.9-13.2z'),
  phone: icon('M8 1.5h8a2 2 0 0 1 2 2v17a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-17a2 2 0 0 1 2-2zM8 5v12.5h8V5zM12 18.7a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 1 0 0-2.4z'),
  viewers: icon('M9 4a4 4 0 1 0 0 8 4 4 0 1 0 0-8zM1.5 20.5c0-4.2 3.3-6.8 7.5-6.8s7.5 2.6 7.5 6.8zM16.5 5.5a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 1 0 0-6.4zM18.2 20.5h4.3c0-3.7-2.4-6-5.6-6.3a8.6 8.6 0 0 1 1.3 6.3z'),
  hide: icon('M6.2 4 12 9.8 17.8 4 20 6.2 14.2 12 20 17.8 17.8 20 12 14.2 6.2 20 4 17.8 9.8 12 4 6.2z'),
};
