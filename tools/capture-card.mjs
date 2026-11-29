/*
 * tools/capture-card.mjs -- paint the pictures this repo publishes.
 *
 *   nix develop --command node tools/capture-card.mjs                 # docs/thumb.png
 *   nix develop --command node tools/capture-card.mjs semicircle       # docs/shot-semicircle.png
 *
 * Every state is set through the app's own hook, in the numbers the checks use, so a
 * picture is a fact about the code rather than about when somebody pressed a button.
 * The engine follows the rest of the repo: BROWSER=firefox works where Chromium
 * cannot start, and the app's own fit means the composition does not depend on which
 * one drew it.
 *
 * `card` is the organisation front page's image, nominated by the `Front page image`
 * line in README.md. The front page shows it at 2:1. The page fits the bridge to the
 * shorter axis, so a 2:1 *viewport* is width-bound: the arch comes out the same height
 * and the spare 600 px is sky and void, which is why the first card looked like a dark
 * frame with a strip of bridge in it. Capture 2000x1250 and clip 1000 rows, choosing
 * the rows by asking the page where it actually drew the bridge -- deck top to water
 * line, plus room for the weight labels -- so the bridge is never sliced and what gets
 * cropped away is void. 2000 px is above the ~1162 device px the front page displays,
 * so the card downsamples from real detail.
 *
 * What the card shows: a 0.38 m ring carrying 26 kN off-centre and 60 kN at the crown.
 * That pose measures out to a band 294 mm wide at its fattest and 40 mm where the load
 * presses it shut, with two amber joints on top. Both ends of the story in one frame,
 * which is what the shaded envelope exists to show. The `just` pose used first is more
 * dramatic -- 2 mm of clearance, three hinges -- but at card scale the band is one
 * bright line and the picture says nothing an arch could not say. The dock and the drag
 * rings go away: text is mush at card scale, and rings are affordances for a hand
 * rather than information about the stone.
 *
 * `semicircle` is a README figure, so it keeps the dock and the rings -- the claim it
 * illustrates is "this ring is 170 mm on a 3 m radius and stands by 14 mm", and that is
 * only checkable if the numbers are in the picture.
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const POSES = {
  card: {
    out: 'docs/thumb.png',
    viewport: { width: 2000, height: 1250 },
    clip: { fromBridge: true, sky: 120 },
    bare: true,
    state: { thickness: 0.38, loads: [{ x: 2, W: 26 }, { x: 3, W: 60 }] },
  },
  semicircle: {
    out: 'docs/shot-semicircle.png',
    viewport: { width: 1280, height: 800 },
    clip: null,
    bare: false,
    state: { rise: 3.0, thickness: 0.17, loads: [] },
  },
};

// The clip height the front page's 2:1 card needs out of a taller capture.
const CARD_H = 1000;

const name = process.argv[2] ?? 'card';
const pose = POSES[name];
if (pose === undefined) {
  process.stderr.write(`unknown pose "${name}"; known: ${Object.keys(POSES).join(', ')}\n`);
  process.exit(1);
}

const entry = process.env.PLAYWRIGHT_ENTRY;
if (!entry) {
  process.stderr.write('PLAYWRIGHT_ENTRY is not set. Run it inside `nix develop`.\n');
  process.exit(1);
}
const engineName = process.env.BROWSER ?? 'chromium';
const pkg = await import(entry.startsWith('/') ? pathToFileURL(entry).href : entry);
const engine = pkg[engineName] ?? pkg.default?.[engineName];
if (engine === undefined) throw new Error(`${entry} exposes no ${engineName}`);

const browser = await engine.launch({
  executablePath: process.env.BROWSER_PATH || undefined,
  args: engineName === 'chromium' ? ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader'] : [],
});
const { width, height } = pose.viewport;
const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
await page.goto(pathToFileURL(path.resolve(root, 'index.html')).href);

const solved = await page.evaluate(({ state, bare }) => {
  const k = window.keystone;
  const result = k.set(state);
  if (!bare) return result;
  k.state.showHandles = false;
  for (const el of document.querySelectorAll('.plate')) el.style.display = 'none';
  // The app measures its own panels to decide how much canvas the bridge gets, so
  // hiding them has to be announced or the drawing keeps the smaller box it was given.
  window.dispatchEvent(new Event('resize'));
  return result;
}, { state: pose.state, bare: pose.bare });
await page.waitForTimeout(150);

let clip = null;
if (pose.clip?.fromBridge) {
  // Where the drawing put the bridge, in CSS pixels: `view()` is the transform the last
  // solve used, so this cannot disagree with the frame on screen.
  const bridge = await page.evaluate(() => {
    const k = window.keystone, v = k.view(), s = k.struct();
    return { yTop: v.y(s.deckTop), yBottom: v.y(0) };
  });
  const y = Math.max(0, Math.min(height - CARD_H, Math.round(bridge.yTop - pose.clip.sky)));
  if (bridge.yBottom - y < CARD_H * 0.6) {
    throw new Error(`the bridge leaves too little to frame: top ${bridge.yTop}, bottom ${bridge.yBottom}, clip ${y}`);
  }
  clip = { x: 0, y, width, height: CARD_H };
}

const out = path.join(root, pose.out);
mkdirSync(path.dirname(out), { recursive: true });
await page.screenshot(clip === null ? { path: out } : { path: out, clip });
await browser.close();
if (problems.length > 0) throw new Error(`the page did not run clean: ${problems.join(' | ')}`);
console.log(`wrote ${pose.out} ${(clip?.width ?? width)}x${(clip?.height ?? height)}`
  + `${clip === null ? '' : ` from ${width}x${height}, clip y=${clip.y}`}`
  + ` on ${engineName}: ${solved.verdict}, clears by ${(solved.margin * 1000).toFixed(0)} mm, `
  + `thrust ${Math.round(solved.hMin)}-${Math.round(solved.hMax)} kN`);
