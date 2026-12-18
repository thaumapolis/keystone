/*
 * types.d.ts -- the one name this page adds to `window`, typed from the object
 * that adds it.
 *
 * `window` is not `app.js`'s to extend, so the alternative to this file is a
 * cast at the assignment or an `any`. `typeof import(...)` keeps the single
 * source of truth in `app.js#harness`: change a method there and this follows,
 * and a browser test that calls something the page does not build is a compile
 * finding rather than a `TypeError` at the far end of a golden run.
 *
 * No runtime code lives here, and none can: a declaration file is erased, and
 * esbuild bundles from `src/app.js`, which never imports this path.
 */

interface Window {
  keystone: typeof import("./app.js").harness;
}
