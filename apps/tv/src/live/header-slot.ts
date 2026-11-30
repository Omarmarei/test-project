/**
 * What the live header's meta slot shows (RELAY step 72b). It holds one thing: Arabic with Larger
 * text has room for one between the title and the clock. First that applies:
 * - Ramadan's Iftar or Suhoor countdown (step 69f1): minutes, a feature the viewer turned on;
 * - the licence's countdown (step 72b): a trial's days, a pass's last 30;
 * - the Hijri date (step 69f2): it comes back when the chip goes (the info bar shows it meanwhile);
 * - the meta line: the group, its source and its count, which the rail's chip repeats.
 */
export type HeaderSlot = 'countdown' | 'licence' | 'hijri' | 'meta';

export function headerSlot(countdown: boolean, licence: boolean, hijri: boolean): HeaderSlot {
  if (countdown) return 'countdown';
  if (licence) return 'licence';
  return hijri ? 'hijri' : 'meta';
}
