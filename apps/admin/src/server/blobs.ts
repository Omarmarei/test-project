/**
 * The panel's way to the site's sync blobs (RELAY step 94b4): apps/web's blob store
 * (`blobStoreFrom`), made once per process from the panel's env. The R2 values are optional
 * (`R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`): on Vercel without
 * them the store is null, and only an erase answers `no-blobs`; the panel never answers 503 for
 * them. Off Vercel it is a memory store (development and tests).
 */
import type { BlobStore } from '@lablo/web/admin';
import { blobStoreFrom } from '@lablo/web/admin';

let kept: { readonly store: BlobStore | null } | undefined;

/** The process's blob store, or null when the env can't make one (its problem is logged once, by variable names only). */
export function panelBlobs(): BlobStore | null {
  if (kept === undefined) {
    try {
      kept = { store: blobStoreFrom(process.env) };
    } catch (error) {
      console.warn(`admin blobs: not set up (${error instanceof Error ? error.message : 'unknown'})`);
      kept = { store: null };
    }
  }
  return kept.store;
}

/** Forgets the process's blob store (tests). */
export function resetPanelBlobs(): void {
  kept = undefined;
}
