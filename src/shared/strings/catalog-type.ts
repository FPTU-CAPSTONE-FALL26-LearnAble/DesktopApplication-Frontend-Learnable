/**
 * The shape of a translation: the same keys as the English catalog, any wording in each slot.
 *
 * The same type as `Catalog` in the synced `src/renderer/shared/strings/catalog.ts`, kept here because
 * `src/shared/strings/` may only import domain and contract types (the main process reads it too).
 */
export type Catalog<T> = T extends string
  ? string
  : T extends (...args: infer A) => infer R
    ? (...args: A) => Catalog<R>
    : T extends object
      ? { readonly [K in keyof T]: Catalog<T[K]> }
      : T;
