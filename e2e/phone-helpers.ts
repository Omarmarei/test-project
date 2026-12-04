import type { Page } from '@playwright/test';

/**
 * The TVs a phone page kept as their helper (RELAY step 79a3): its IndexedDB `lablo-helper`, store
 * `tvs`, as step 79c's page reads them. None before the page made the database: opening it here
 * first would make it without its store.
 */
export function keptTvs(page: Page): Promise<unknown[]> {
  return page.evaluate(async () => {
    if (!(await indexedDB.databases()).some((db) => db.name === 'lablo-helper')) return [];
    return new Promise<unknown[]>((resolve, reject) => {
      const open = indexedDB.open('lablo-helper');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const all = db.transaction('tvs', 'readonly').objectStore('tvs').getAll();
        all.onsuccess = () => {
          db.close();
          resolve(all.result as unknown[]);
        };
        all.onerror = () => reject(all.error);
      };
    });
  });
}
