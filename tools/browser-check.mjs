/*
 * Drive the built page in a real browser and assert what a visitor would notice.
 *
 * The checks come from the claims on screen, not from what is easy to assert: that
 * the canvas carries a drawing rather than a background; that the kilonewtons and
 * millimetres printed in the readout are the ones the arch was actually solved
 * for; that piling weight on the crown runs the margin down and repaints the
 * picture; that dragging the crown really flattens the stone; that a tap sets a
 * weight down and a second tap takes it away; that "let it fall" reaches the
 * collapse the theorem predicts; and that on a phone none of it hides behind a
 * panel.
 *
 * Mechanism is tested exactly in tests/statics.test.mjs. What is measured here is
 * gross on purpose: pixels changed, a colour flipped, rectangles overlapping or
 * not. Comparing exact pixel colours would only prove that one renderer agrees
 * with itself, and that is what the goldens are for.
 *
 * UPDATE_GOLDEN=1 records frames instead of comparing them; look at every one
 * before accepting it. BROWSER=firefox|chromium picks the engine, and the engine
 * is named in every failure, because a frame painted by one engine is not a valid
 * baseline for the other -- hinting and canvas antialiasing differ.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { comparePng, goldenDir, listGoldens, shouldUpdate, writeBaseline } from './golden.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.resolve(root, process.argv[2] ?? '.tmp/shots');
const pagePath = path.resolve(root, process.env.HTML_OUT ?? 'index.html');
const engineName = process.env.BROWSER ?? 'chromium';
mkdirSync(outDir, { recursive: true });

const failures = [];
function check(name, ok, detail = '') {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  ${detail}` : ''}`);
  if (!ok) failures.push(name);
}

const entry = process.env.PLAYWRIGHT_ENTRY;
const specifier = entry ? (entry.startsWith('/') ? pathToFileURL(entry).href : entry) : 'playwright';
const pkg = await import(specifier);
const engine = pkg[engineName] ?? pkg.default?.[engineName];
if (engine === undefined) throw new Error(`${specifier} exposes no ${engineName}`);
const browser = await engine.launch({
  executablePath: process.env.BROWSER_PATH || undefined,
  args: engineName === 'chromium' ? ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader'] : [],
});

// The three shapes a visitor really has: a window, a phone held up, and a phone
// turned on its side. The last one is the hard case -- 390 px of height in total,
// with the readout and the buttons wanting all of it.
const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800, goldens: ['firstlook', 'just', 'fall'] },
  { name: 'phone-portrait', width: 390, height: 844, isMobile: true, goldens: ['firstlook'] },
  { name: 'phone-landscape', width: 844, height: 390, isMobile: true, goldens: ['firstlook'] },
];

/** The states a golden records, in the exact numbers the page takes. */
const STATES = {
  firstlook: {},
  just: { thickness: 0.35 },          // 2 mm of margin left: "standing, but only just"
  fall: { thickness: 0.14 },          // no line of thrust fits at all
};

async function openPage(browser, viewport) {
  const ctx = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    isMobile: !!viewport.isMobile,
    hasTouch: !!viewport.isMobile,
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') problems.push(`console: ${msg.text()}`);
  });
  await page.goto(pathToFileURL(pagePath).href);
  await page.waitForTimeout(250);
  return { ctx, page, problems };
}

/** The canvas, the panels, and how the two are arranged. */
function measure() {
  const k = window.keystone;
  const canvas = document.getElementById('stage');
  const g = canvas.getContext('2d');
  const img = g.getImageData(0, 0, canvas.width, canvas.height).data;
  const sky = [img[0], img[1], img[2]];
  let painted = 0;
  for (let i = 0; i < img.length; i += 4) {
    if (Math.abs(img[i] - sky[0]) + Math.abs(img[i + 1] - sky[1]) + Math.abs(img[i + 2] - sky[2]) > 24) painted += 1;
  }
  const box = k.box();
  const v = k.view();
  const a = k.arch();
  const s = k.struct();
  return {
    paintedFraction: painted / (img.length / 4),
    box,
    drawnSpanPx: a.span * v.s,
    drawnStructure: { x0: v.x(s.left), x1: v.x(s.right), yTop: v.y(s.deckTop), yBottom: v.y(0) },
    plates: [...document.querySelectorAll('.plate')].map((el) => {
      const r = el.getBoundingClientRect();
      return { id: el.id, x0: r.left, y0: r.top, x1: r.right, y1: r.bottom };
    }),
    buttons: [...document.querySelectorAll('button')].map((b) => {
      const r = b.getBoundingClientRect();
      return { id: b.id, w: Math.round(r.width), h: Math.round(r.height) };
    }),
    overflow: {
      x: document.documentElement.scrollWidth - window.innerWidth,
      y: document.documentElement.scrollHeight - window.innerHeight,
    },
  };
}

const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

async function checkFrame(page, viewport) {
  const m = await page.evaluate(measure);
  const tag = viewport.name;
  check(`${tag}: the canvas is drawn on, not blank`, m.paintedFraction > 0.15,
    `${(m.paintedFraction * 100).toFixed(1)}% of pixels differ from the sky`);
  check(`${tag}: the arch is the subject of the frame`, m.drawnSpanPx > 0.25 * viewport.width,
    `${Math.round(m.drawnSpanPx)} px of span in ${viewport.width} px`);
  check(`${tag}: nothing overflows the viewport`, m.overflow.x <= 1 && m.overflow.y <= 1, JSON.stringify(m.overflow));
  const offscreen = m.plates.filter((p) => p.x0 < -1 || p.y0 < -1 || p.x1 > viewport.width + 1 || p.y1 > viewport.height + 1);
  check(`${tag}: every panel is on screen`, offscreen.length === 0, JSON.stringify(offscreen));
  const covering = m.plates.filter((p) => overlaps(p, m.box));
  check(`${tag}: no panel covers the space the arch is fitted into`, covering.length === 0, JSON.stringify(covering));
  const outside = m.plates.filter((p) => p.x0 < -1 || p.x1 > viewport.width + 1 || p.y1 > viewport.height + 1);
  check(`${tag}: no panel is clipped`, outside.length === 0, JSON.stringify(outside));
  const tooSmall = m.buttons.filter((b) => b.h < 38 || b.w < 38);
  check(`${tag}: every button is a touch target`, tooSmall.length === 0, JSON.stringify(m.buttons));
}

async function changedFraction(page, a, b) {
  return page.evaluate(async ([u, w]) => {
    const load = (data) => new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('could not decode a canvas snapshot'));
      img.src = data;
    });
    const [ia, ib] = await Promise.all([load(u), load(w)]);
    const grab = (img) => {
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      return g.getImageData(0, 0, img.width, img.height).data;
    };
    const da = grab(ia);
    const db = grab(ib);
    let differing = 0;
    for (let i = 0; i < da.length; i += 4) {
      if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 24) differing += 1;
    }
    return differing / (da.length / 4);
  }, [a, b]);
}

const snapshot = (page) => page.evaluate(() => document.getElementById('stage').toDataURL('image/png'));

/** What a finger does, measured against what the page then says. */
async function checkInteractions(page) {
  const solved = await page.evaluate(() => window.keystone.set({}));
  const readout = await page.evaluate(() => ({
    verdict: document.getElementById('verdict').textContent,
    hRange: document.getElementById('hRange').textContent,
    margin: document.getElementById('margin').textContent,
    verdictColour: getComputedStyle(document.getElementById('verdict')).color,
  }));
  check('the verdict line is the solve\'s own word', readout.verdict === solved.verdict,
    `${readout.verdict} vs ${solved.verdict}`);
  const expectedRange = `${Math.round(solved.hMin)}\u2013${Math.round(solved.hMax)} kN`;
  check('the thrust range is the range the solver returned', readout.hRange === expectedRange,
    `${readout.hRange} vs ${solved.hMin.toFixed(1)}-${solved.hMax.toFixed(1)} kN`);
  const expectedMargin = `${(solved.margin * 1000).toFixed(0)} mm`;
  check('the clearance is the clearance the solver measured', readout.margin === expectedMargin,
    `${readout.margin} vs ${expectedMargin}`);

  // The hinge count is the one number on screen a visitor cannot check against
  // anything they can see, so it has to be the solver's own and not a caption.
  const comfortable = await page.evaluate(() => ({
    printed: document.getElementById('hinges').textContent,
    zones: window.keystone.zones().length,
  }));
  check('a comfortable arch reports no hinges', comfortable.printed === 'none' && comfortable.zones === 0,
    `printed "${comfortable.printed}" from ${comfortable.zones} zones`);

  const before = await snapshot(page);
  const loaded = await page.evaluate(() => window.keystone.set({ loads: [{ x: 2, W: 26 }, { x: 3, W: 90 }] }));
  const after = await snapshot(page);
  const changed = await changedFraction(page, before, after);
  check('weight on the crown runs the margin down', loaded.margin < solved.margin - 0.02,
    `${(loaded.margin * 1000).toFixed(0)} mm against ${(solved.margin * 1000).toFixed(0)} mm`);
  check('weight on the crown redraws the thrust', changed > 0.003, `${(changed * 100).toFixed(2)}% of pixels changed`);

  // The exact pose the `just` golden records, stated here rather than inherited: the
  // block above leaves 90 kN on the crown, and that ring at 0.35 m is already a
  // mechanism, which is a true verdict and a useless test of the hinge count.
  const atLimit = await page.evaluate(() => window.keystone.set({ thickness: 0.35, loads: [{ x: 2, W: 26 }] }));
  const turning = await page.evaluate(() => ({
    printed: document.getElementById('hinges').textContent,
    zones: window.keystone.zones(),
  }));
  check('an arch at its limit names the joints it would turn on',
    turning.zones.length >= 3 && turning.printed.startsWith(String(turning.zones.length)),
    `printed "${turning.printed}" from ${turning.zones.length} joints, margin ${(atLimit.margin * 1000).toFixed(0)} mm`);
  await page.evaluate(() => window.keystone.set({ thickness: 0.45 }));

  const crown = await page.evaluate(() => {
    const k = window.keystone;
    const a = k.arch();
    return { x: k.view().x(a.span / 2), y: k.view().y(a.intrados(a.span / 2)), rise: k.state.rise };
  });
  await page.mouse.move(crown.x, crown.y);
  await page.mouse.down();
  await page.mouse.move(crown.x, crown.y + 60, { steps: 6 });
  await page.mouse.up();
  const flattened = await page.evaluate(() => window.keystone.state.rise);
  check('dragging the crown flattens the arch', flattened < crown.rise - 0.1,
    `rise ${crown.rise} to ${flattened.toFixed(2)}`);

  // The other way, and hard, off the top of the frame. The crown clamp used to allow
  // a rise greater than the span, which the geometry refuses: the throw landed in
  // pointermove, so a tall drag stopped the picture answering and left the last
  // frame on screen looking like a deliberate verdict.
  await page.mouse.move(crown.x, crown.y);
  await page.mouse.down();
  await page.mouse.move(crown.x, -240, { steps: 8 });
  await page.mouse.up();
  const tall = await page.evaluate(() => ({ rise: window.keystone.state.rise, span: window.keystone.arch().span }));
  check('the crown cannot be dragged past a semicircle', tall.rise <= tall.span / 2 + 1e-9,
    `rise ${tall.rise.toFixed(2)} m on a ${tall.span.toFixed(2)} m span`);
  // Back to a known arch, weights included: `set` changes what it is handed and
  // nothing else, and the deck test below counts weights.
  await page.evaluate(() => window.keystone.set({ rise: 2.4, loads: [{ x: 2, W: 26 }] }));

  const deck = await page.evaluate(() => {
    const k = window.keystone;
    return { x: k.view().x(k.struct().arch.span * 0.72), y: k.view().y(k.struct().deckTop) - 8 };
  });
  const before2 = await page.evaluate(() => window.keystone.loads().length);
  await page.mouse.click(deck.x, deck.y);
  const placed = await page.evaluate(() => window.keystone.loads().length);
  check('tapping the deck sets a weight down', placed === before2 + 1, `${before2} to ${placed}`);
  await page.mouse.click(deck.x, deck.y);
  const lifted = await page.evaluate(() => window.keystone.loads().length);
  check('tapping the same weight again lifts it off', lifted === placed - 1, `${placed} to ${lifted}`);

  const coarse = await page.evaluate(() => window.keystone.state.blocks);
  await page.click('#cut');
  const finer = await page.evaluate(() => window.keystone.state.blocks);
  check('"cut finer" cuts the ring into more stones', finer > coarse, `${coarse} to ${finer}`);

  const shown = await page.evaluate(() => window.keystone.state.showHandles);
  await page.click('#shape');
  const hidden = await page.evaluate(() => window.keystone.state.showHandles);
  check('"shape" puts the drag rings away', shown === true && hidden === false);
  await page.click('#shape');

  // The ramp is the page claiming its arch has a collapse load. It has to reach
  // one, and then stop by itself rather than load a fallen arch for ever.
  await page.click('#fall');
  let fell = null;
  for (let i = 0; i < 90 && fell === null; i++) {
    await page.waitForTimeout(100);
    const v = await page.evaluate(() => ({
      verdict: document.getElementById('verdict').textContent,
      stillRamping: document.getElementById('fall').classList.contains('on'),
      colour: getComputedStyle(document.getElementById('verdict')).color,
    }));
    if (v.verdict.includes('must fall')) fell = v;
  }
  check('"let it fall" reaches a load no line of thrust can carry', fell !== null, fell ? '' : 'still standing after 9 s');
  check('the ramp stops on its own once the arch has fallen', fell !== null && fell.stillRamping === false);
  check('the verdict turns from teal to red', fell !== null && fell.colour !== readout.verdictColour,
    `${readout.verdictColour} -> ${fell ? fell.colour : 'never'}`);
}

/** The fit is recomputed on resize; a window dragged narrow must not break it. */
async function checkResize(ctx, page, viewport) {
  await page.setViewportSize({ width: Math.min(520, viewport.width), height: Math.max(560, viewport.height) });
  await page.waitForTimeout(200);
  await page.setViewportSize({ width: viewport.width, height: viewport.height });
  await page.waitForTimeout(200);
  const m = await page.evaluate(measure);
  check(`${viewport.name}: a resize leaves a usable frame`,
    m.box.x1 - m.box.x0 > 60 && m.box.y1 - m.box.y0 > 60 && m.drawnSpanPx > 40,
    `box ${Math.round(m.box.x1 - m.box.x0)}x${Math.round(m.box.y1 - m.box.y0)}, span ${Math.round(m.drawnSpanPx)} px`);
}

// One fresh page load per golden. Sharing a page would make each frame depend on
// the gestures before it: the first baseline recorded here was named `firstlook`
// and showed the arch after "let it fall" had finished, because the interaction
// checks ran first on the same page.
async function captureGolden(page, viewport, name) {
  await page.evaluate((s) => window.keystone.set(s), STATES[name]);
  const file = `${viewport.name}-${name}.png`;
  const shot = path.join(outDir, file);
  await page.screenshot({ path: shot });
  const dir = goldenDir(root);
  if (shouldUpdate()) {
    writeBaseline(dir, file, readFileSync(shot));
    console.log(`  recorded ${file}`);
    return;
  }
  if (!listGoldens(dir).includes(file)) {
    check(`golden ${file}`, false, `no baseline committed in ${path.relative(root, dir)}`);
    return;
  }
  const diff = await comparePng(page, shot, path.join(dir, file));
  check(`golden ${file}`, diff === null, diff === null ? `matches on ${engineName}` : `${diff} (on ${engineName})`);
}

for (const viewport of VIEWPORTS) {
  for (const name of viewport.goldens) {
    const { ctx, page, problems } = await openPage(browser, viewport);
    await captureGolden(page, viewport, name);
    check(`${viewport.name}-${name}: painted without console trouble`, problems.length === 0, problems.join(' | '));
    await ctx.close();
  }

  const { ctx, page, problems } = await openPage(browser, viewport);
  check(`${viewport.name}: the page runs clean`, problems.length === 0, problems.join(' | '));
  await checkFrame(page, viewport);
  await checkResize(ctx, page, viewport);
  if (viewport.name === 'desktop') await checkInteractions(page);
  // Checked again, because the first pass only proves the page arrived intact. A
  // gesture that throws is the failure a visitor feels and an assertion here can see.
  check(`${viewport.name}: every gesture left the page able to draw`, problems.length === 0,
    problems.join(' | '));
  await ctx.close();
}

await browser.close();

if (failures.length > 0) {
  console.log(`\n${failures.length} browser check(s) FAILED on ${engineName}`);
  process.exit(1);
}
console.log(`\nall browser checks passed on ${engineName}`);
