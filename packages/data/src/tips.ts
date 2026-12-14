/**
 * The tips already shown on this TV (RELAY step 96i1, docs/design/ux-pass.md L2), in the profile's
 * optional field `tipsShown` (no field until the first tip, so no version bump). Main offers a
 * one-time hint when a feature helps (apps/tv/src/tips/tip-budget.ts) and writes its id here once
 * it showed, so each shows once; "What's new" after an update is the tip `new-<version>` (L8).
 *
 * - **One household list** at the profile's top level (Omar's question 7 unanswered, so "per TV",
 *   the spec's own pick): viewers share it, so a family sees each tip once.
 * - **The TV's own:** no sync section carries it (a tip is about this TV: its phone, its start),
 *   and a source's removal keeps it; the backup sends it inside the sealed profile, so a restore
 *   on a new TV doesn't teach again.
 * - **Ids:** 1 to 40 of lowercase ASCII letters, digits, `-` and `.` (`new-1.2.0`), read with
 *   `charCodeAt` (no regex polyfill on the TV). **Oldest first**, the latest `MAX_TIPS`.
 *
 * Main reads it through `@lablo/data/client`, so this module imports nothing at run time, and
 * stays main-safe: no `JSON.stringify`.
 */

/** Tips shown that the profile keeps: a new one past this drops the one shown longest ago. */
export const MAX_TIPS = 64;

/** Whether `id` is a tip's id (see the module's comment). */
export function isTipId(id: unknown): id is string {
  if (typeof id !== 'string' || id.length === 0 || id.length > 40) return false;
  for (let i = 0; i < id.length; i++) {
    const c = id.charCodeAt(i);
    if (!((c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 45 || c === 46)) return false;
  }
  return true;
}

/** The tips a profile document of any version has shown, oldest first: ids only, each once. */
export function tipsShownOf(doc: unknown): string[] {
  if (typeof doc !== 'object' || doc === null || !Object.prototype.hasOwnProperty.call(doc, 'tipsShown')) return [];
  const list = (doc as { tipsShown?: unknown }).tipsShown;
  const out: string[] = [];
  if (!Array.isArray(list)) return out;
  for (let i = 0; i < list.length; i++) {
    const id: unknown = list[i];
    if (isTipId(id) && out.indexOf(id) === -1) out.push(id);
  }
  return out;
}

/**
 * What the profile's edit stores once tip `id` showed: the list with `id` last (the latest
 * `MAX_TIPS`), or `undefined` for no write (not a tip's id, or shown already).
 */
export function applyTip(doc: unknown, id: unknown): string[] | undefined {
  if (!isTipId(id)) return undefined;
  const shown = tipsShownOf(doc);
  if (shown.indexOf(id) !== -1) return undefined;
  const next = shown.slice(Math.max(0, shown.length - MAX_TIPS + 1));
  next.push(id);
  return next;
}
