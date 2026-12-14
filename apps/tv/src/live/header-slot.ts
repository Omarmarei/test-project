/**
 * What the live header's meta slot shows (RELAY step 72b). It holds one thing: Arabic with Larger
 * text has room for one between the title and the clock. First that applies:
 * - the licence's countdown in its last week (`'urgent'`, step 96h1, ux-pass T1): the lock is days
 *   away, so it beats Ramadan's countdown (the info bar still shows that one);
 * - Ramadan's Iftar or Suhoor countdown (step 69f1): minutes, a feature the viewer turned on;
 * - the licence's countdown (step 72b): a trial's days, a pass's last 30;
 * - the Hijri date (step 69f2): it comes back when the chip goes (the info bar shows it meanwhile);
 * - the meta line: the group, its source and its count, which the rail's chip repeats.
 */
export type HeaderSlot = 'countdown' | 'licence' | 'hijri' | 'meta';

/** The licence's chip: none, one, or one in its last week (`LicenceChip.urgent`). */
export type HeaderLicence = 'none' | 'chip' | 'urgent';

export function headerSlot(countdown: boolean, licence: HeaderLicence, hijri: boolean): HeaderSlot {
  if (licence === 'urgent') return 'licence';
  if (countdown) return 'countdown';
  if (licence === 'chip') return 'licence';
  return hijri ? 'hijri' : 'meta';
}
