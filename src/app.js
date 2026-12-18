/*
 * Interaction: four things to do with a finger, each one a decision an arch has
 * to survive.
 *
 *   crown         drag up or down to make the arch taller or flatter
 *   keystone back drag the back of the ring to make the ring thicker or thinner
 *   deck          tap to set a weight down, drag it along, tap it again to lift it
 *   abutment      drag an abutment outward. The arch gets wider and flatter and the
 *                 thrust range moves; what it cannot do is lose its footing, because
 *                 there is no soil here -- see the note in the README.
 *
 * Every one of them re-solves the arch, which costs about ten milliseconds, so
 * the line of thrust answers while the finger is still moving. Nothing here
 * fakes a result: the verdict, the thrust range and the clearance all come out
 * of the same solve.
 */
import { analyse, bandPoints, contactZones, linePoints, makeArch } from './statics.js';
import * as view from './view.js';

// The cast is the seam: `getElementById` answers `HTMLElement`, and `getContext`,
// `width` and `height` are canvas members. A renamed id stays a runtime failure;
// a misspelled member stops being one.
const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('stage'));
const ctx = canvas.getContext('2d');
const panel = {
  verdict: document.getElementById('verdict'),
  hRange: document.getElementById('hRange'),
  margin: document.getElementById('margin'),
  weight: document.getElementById('weight'),
  hinges: document.getElementById('hinges'),
};

const state = {
  span: 6.0,
  rise: 2.4,
  thickness: 0.45,
  blocks: 17,
  loads: [{ x: 2.0, W: 26 }],
  ramp: 0,          // extra central load while "weigh it down" is held
  showHandles: true,
  drag: null,
};

let arch = null, solved = null, struct = null, cssW = 0, cssH = 0, dpr = 1, v = null;
let box = null;
let zones = [];

function rebuild() {
  // One invariant, kept here rather than in each gesture: the crown stays below the
  // springing line. Past a semicircle the arc's feet lift off the footings -- for a
  // 6 m span at rise 4 m the soffit starts 2.9 m above the springing -- and the
  // thing being solved is no longer a bridge on two piers. The abutment drag is what
  // makes this a rebuild-time rule rather than a drag-time one: dragging a pier
  // inward shrinks the span out from under a tall rise.
  state.rise = Math.min(state.rise, state.span / 2);
  arch = makeArch({
    span: state.span, rise: state.rise, thickness: state.thickness, blocks: state.blocks,
  });
  struct = view.structureOf(arch);
  const loads = state.loads.map((l) => ({ x: l.x, W: l.W }));
  if (state.ramp > 0) loads.push({ x: arch.span / 2, W: state.ramp });
  solved = analyse(arch, loads);
  // Once per solve rather than once per paint: the readout counts the same hinges
  // the drawing marks, and measuring twice lets the two disagree mid-drag.
  zones = solved.stands ? contactZones(solved.prep, solved.best, 0.04) : [];
  draw();
  readout();
}

function linesForDrawing() {
  if (!solved.best) return { best: null };
  return { best: linePoints(solved.prep, solved.best, 220) };
}

/** The shaded envelope of every admissible line, in metres. */
function bandForDrawing() {
  return solved.stands && solved.admissible.length > 0
    ? bandPoints(solved.prep, solved.admissible, 140)
    : null;
}

/**
 * Drag affordances, in metres. Each one is drawn as a ring on the stone and
 * named by what it changes, so `apply` below is the only place a gesture becomes
 * a number.
 */
function handles() {
  if (!state.showHandles || !arch) return [];
  const mid = arch.span / 2;
  // The ring-thickness handle sits on the shoulder, not at the crown: at the
  // crown it lands within a few pixels of the crown handle on a phone, and two
  // handles you cannot tell apart are two handles that do not exist.
  const shoulder = arch.span * 0.30;
  return [
    // The crown's name goes under its ring, inside the opening: above it lands on
    // the deck, which is where the weights print their own kilonewtons.
    // Each ring prints the number it sets, in the units the claim is made in. A
    // handle named only "ring" can be dragged; a handle reading "ring 323 mm" can be
    // put somewhere on purpose, which is what checking the page's own claims asks of
    // a visitor (see the README: a semicircular arch changes verdict at 0.054 R).
    { kind: 'crown', mx: mid, my: arch.intrados(mid), label: `crown ${state.rise.toFixed(2)} m`, side: 'below', dir: 'y' },
    { kind: 'back', mx: shoulder, my: arch.extrados(shoulder), label: `ring ${Math.round(state.thickness * 1000)} mm`, side: 'above', dir: 'y' },
    { kind: 'abutR', mx: arch.span + struct.abut * 0.5, my: -0.45 * state.rise, label: `span ${state.span.toFixed(2)} m`, side: 'below', dir: 'x' },
  ];
}

/** A double-headed arrow through a handle, along the axis that handle drags. */
function dragArrow(px, py, axis) {
  const reach = 19, head = 5;
  const seg = (x0, y0, x1, y1) => {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  };
  if (axis === 'x') {
    seg(px - reach, py, px + reach, py);
    for (const s of [1, -1]) {
      seg(px + s * reach, py, px + s * (reach - head), py - head);
      seg(px + s * reach, py, px + s * (reach - head), py + head);
    }
  } else {
    seg(px, py - reach, px, py + reach);
    for (const s of [1, -1]) {
      seg(px, py + s * reach, px - head, py + s * (reach - head));
      seg(px, py + s * reach, px + head, py + s * (reach - head));
    }
  }
}

function drawLoad(l) {
  const w = Math.max(0.30, 0.060 * Math.sqrt(l.W));
  const hgt = w * 0.72;
  const px = v.x(l.x), py = v.y(struct.deckTop);
  const pw = v.len(w), ph = v.len(hgt);
  ctx.save();
  ctx.fillStyle = view.PALETTE.far;
  ctx.fillRect(px - pw / 2 + 3, py - ph + 3, pw, ph);
  const g = ctx.createLinearGradient(px - pw / 2, py - ph, px + pw / 2, py);
  g.addColorStop(0, '#e6cda4');
  g.addColorStop(1, '#8d6f47');
  ctx.fillStyle = g;
  ctx.fillRect(px - pw / 2, py - ph, pw, ph);
  ctx.strokeStyle = 'rgba(20,14,8,0.7)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(px - pw / 2, py - ph, pw, ph);
  // The number sits above the block, not inside it: on a phone on its side the
  // block is ten pixels tall, and text inside it spills over the stone it labels.
  const label = `${Math.round(l.W)} kN`;
  ctx.font = '600 12px "DejaVu Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(8,10,14,0.85)';
  ctx.strokeText(label, px, py - ph - 3);
  ctx.fillStyle = 'rgba(242,236,226,0.92)';
  ctx.fillText(label, px, py - ph - 3);
  ctx.restore();
}

function drawHandle(h) {
  const px = v.x(h.mx), py = v.y(h.my);
  ctx.save();
  // A ring says "grab me"; the arrow says which way grabbing me moves the stone.
  ctx.strokeStyle = 'rgba(190,252,232,0.5)';
  dragArrow(px, py, h.dir);
  ctx.beginPath();
  ctx.arc(px, py, 9, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(127,240,214,0.18)';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(190,252,232,0.9)';
  ctx.stroke();
  // Named, because a ring that could be anything is a ring nobody drags. Fixed
  // 12px rather than scaled with the arch -- and pulled back inside the canvas,
  // since on a phone the abutment handle sits near the frame edge.
  ctx.font = '600 12px "DejaVu Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const half = ctx.measureText(h.label).width / 2;
  const lx = clamp(px, half + 6, Math.max(half + 6, cssW - half - 6));
  const ly = clamp(py + (h.side === 'below' ? 24 : -20), 12, Math.max(12, cssH - 12));
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(8,10,14,0.85)';
  ctx.strokeText(h.label, lx, ly);
  ctx.fillStyle = 'rgba(190,252,232,0.92)';
  ctx.fillText(h.label, lx, ly);
  ctx.restore();
}

function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  v = new view.View(struct, cssW, cssH, box);
  view.sky(ctx, cssW, cssH, v, struct);
  view.voidBelow(ctx, cssW, cssH, v, struct);

  // Depth: the structure once in a dark tone, offset up and right, then again
  // normally. The copy shows only where the front does not cover it, which is
  // what makes a flat drawing read as a solid block of stone.
  ctx.save();
  ctx.translate(Math.max(4, v.s * 0.035), -Math.max(4, v.s * 0.035));
  view.structure(ctx, v, struct, false);
  ctx.restore();
  view.structure(ctx, v, struct, true);

  const failed = !solved.stands || solved.margin <= 1e-9;
  view.thrust(ctx, v, linesForDrawing(), {
    fail: failed,
    band: bandForDrawing(),
    arch,
    zones,
  });

  for (const l of state.loads) drawLoad(l);
  if (state.showHandles) for (const h of handles()) drawHandle(h);
}

function readout() {
  const failing = !solved.stands || solved.margin <= 1e-9;
  if (failing) {
    panel.verdict.textContent = 'no line of thrust fits \u2014 it must fall';
    panel.verdict.style.color = view.PALETTE.fail;
  } else if (solved.margin < 0.004) {
    panel.verdict.textContent = 'standing, but only just';
    panel.verdict.style.color = view.PALETTE.warn;
  } else {
    panel.verdict.textContent = 'standing';
    panel.verdict.style.color = view.PALETTE.thrust;
  }
  panel.hRange.textContent = solved.hMin === null ? 'none'
    : `${Math.round(solved.hMin)}\u2013${solved.hMax === null ? '\u221e' : Math.round(solved.hMax)} kN`;
  panel.margin.textContent = solved.margin > 0 ? `${(solved.margin * 1000).toFixed(0)} mm` : '0 mm';
  panel.weight.textContent = `${solved.W.toFixed(0)} kN per m`;
  // Rankine's count, in his idiom: three hinges and the ring is a mechanism.
  panel.hinges.textContent = failing ? 'already turning'
    : zones.length === 0 ? 'none'
      : zones.length < 3 ? `${zones.length} forming`
        : `${zones.length} \u2014 it would turn`;
}

// --- input ------------------------------------------------------------------

function at(ev) {
  const r = canvas.getBoundingClientRect();
  const px = ev.clientX - r.left, py = ev.clientY - r.top;
  return { px, py, mx: (px - v.ox) / v.s, my: (v.oy - py) / v.s };
}

/** What is under the finger: a handle, an existing weight, or the deck. */
function target(p) {
  for (const h of handles()) {
    if (Math.hypot(p.px - v.x(h.mx), p.py - v.y(h.my)) < 30) return { kind: h.kind };
  }
  for (let i = 0; i < state.loads.length; i++) {
    if (Math.abs(p.px - v.x(state.loads[i].x)) < 34 && p.py > v.y(struct.deckTop) - v.len(0.9) && p.py < v.y(struct.deckTop) + 8) {
      return { kind: 'load', index: i };
    }
  }
  if (p.my > struct.deckY - 0.2 && p.my < struct.deckTop + 1.4 && p.mx > 0.1 && p.mx < state.span - 0.1) {
    return { kind: 'place', mx: p.mx };
  }
  return null;
}

canvas.addEventListener('pointerdown', (ev) => {
  const p = at(ev);
  const t = target(p);
  if (!t) return;
  if (t.kind === 'place') {
    state.loads.push({ x: clamp(t.mx, 0.2, state.span - 0.2), W: 26 });
    // A weight that has just been set down is not a weight the finger picked up.
    // Calling it the same thing made the placing gesture's own pointerup read as
    // "lifted without moving", so tapping the deck appeared to do nothing at all.
    state.drag = { kind: 'newLoad', index: state.loads.length - 1, moved: false, at: p.px };
  } else {
    state.drag = { ...t, moved: false, at: p.px };
  }
  canvas.setPointerCapture(ev.pointerId);
});

canvas.addEventListener('pointermove', (ev) => {
  const p = at(ev);
  if (!state.drag) return;
  const d = state.drag;
  if (Math.abs(p.px - d.at) > 6) d.moved = true;
  if (d.kind === 'crown') state.rise = clamp(p.my, 0.10 * state.span, state.span);
  else if (d.kind === 'back') {
    state.thickness = clamp(p.my - arch.intrados(state.span / 2), 0.022 * state.span, 0.30 * state.span);
  } else if (d.kind === 'load' || d.kind === 'newLoad') {
    state.loads[d.index].x = clamp(p.mx, 0.15, state.span - 0.15);
  } else if (d.kind === 'abutR') state.span = clamp(p.mx - struct.abut * 0.5, 3.0, 11.0);
  else return;
  rebuild();
});

canvas.addEventListener('pointerup', (ev) => {
  const d = state.drag;
  state.drag = null;
  if (canvas.hasPointerCapture?.(ev.pointerId)) canvas.releasePointerCapture(ev.pointerId);
  // A weight tapped without being dragged is a weight picked back up.
  if (d && d.kind === 'load' && !d.moved) {
    state.loads.splice(d.index, 1);
    rebuild();
  }
});

function clamp(x, lo, hi) { return x < lo ? lo : x > hi ? hi : x; }

// --- controls ---------------------------------------------------------------

document.getElementById('cut').addEventListener('click', () => {
  state.blocks = state.blocks >= 33 ? 9 : state.blocks + 4;
  rebuild();
});

const shapeButton = document.getElementById('shape');
shapeButton.addEventListener('click', () => {
  state.showHandles = !state.showHandles;
  shapeButton.classList.toggle('on', state.showHandles);
  draw();
});

const fallButton = document.getElementById('fall');
let rampTimer = null;
fallButton.addEventListener('click', () => {
  if (rampTimer !== null) { clearInterval(rampTimer); rampTimer = null; state.ramp = 0; rebuild(); return; }
  fallButton.classList.add('on');
  rampTimer = setInterval(() => {
    state.ramp += Math.max(4, solved.W * 0.04);
    rebuild();
    if (!solved.stands || solved.margin <= 1e-9) {
      clearInterval(rampTimer); rampTimer = null;
      fallButton.classList.remove('on');
    }
  }, 90);
});

// --- sizing -----------------------------------------------------------------

/**
 * What the browser tests drive: set the arch, paint synchronously, read back
 * what the solve decided. No timers and no randomness, so a golden frame is a
 * fact about the code rather than about when it was taken.
 */
export const harness = {
  state,
  set(next = {}) {
    Object.assign(state, next);
    rebuild();
    return {
      stands: solved.stands,
      margin: solved.margin,
      hMin: solved.hMin,
      hMax: solved.hMax,
      W: solved.W,
      verdict: panel.verdict.textContent,
    };
  },
  solved: () => ({ stands: solved.stands, margin: solved.margin, W: solved.W }),
  // The solver's answer is one thing; what the page decided to draw with it is
  // another, and the tests need both to tell whether a number on screen is the
  // number the arch was solved for.
  arch: () => arch,
  view: () => v,
  box: () => box,
  struct: () => struct,
  loads: () => state.loads.map((l) => ({ ...l })),
  zones: () => zones.map((z) => ({ ...z })),
};
window.keystone = harness;

/**
 * The largest rectangle of canvas no panel covers, in CSS pixels.
 *
 * The arch is fitted into this. Guessing an inset instead is what put the
 * soffit behind the title plate on a phone: the panels know their own size, and
 * on a 390px-wide screen there is nothing to guess from. Candidate edges come
 * from the panels themselves, so the answer is always flush against something.
 */
function freeRect() {
  const gap = 8;
  const panels = [...document.querySelectorAll('.plate')]
    .filter((el) => getComputedStyle(el).display !== 'none')
    .map((el) => {
      const r = el.getBoundingClientRect();
      return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom };
    });
  const xs = [0, cssW, ...panels.flatMap((p) => [p.x0, p.x1])];
  const ys = [0, cssH, ...panels.flatMap((p) => [p.y0, p.y1])];
  let best = { x0: 0, y0: 0, x1: cssW, y1: cssH };
  let bestArea = 0;
  for (const x0 of xs) {
    for (const x1 of xs) {
      if (!(x1 > x0)) continue;
      for (const y0 of ys) {
        for (const y1 of ys) {
          if (!(y1 > y0)) continue;
          const covered = panels.some((p) =>
            p.x0 < x1 - gap && x0 + gap < p.x1 && p.y0 < y1 - gap && y0 + gap < p.y1);
          if (covered) continue;
          const area = (x1 - x0) * (y1 - y0);
          if (area > bestArea) { bestArea = area; best = { x0, y0, x1, y1 }; }
        }
      }
    }
  }
  return best;
}

function resize() {
  dpr = Math.min(2.5, window.devicePixelRatio || 1);
  cssW = window.innerWidth; cssH = window.innerHeight;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  // Measured here rather than in draw(): the readout's text changes width as you
  // drag, and a box that follows it would make the picture shiver.
  box = fitBox();
  rebuild();
}

/** The free rectangle, breathed in from its edges so nothing sits flush on the frame. */
function fitBox() {
  const r = freeRect();
  const n = Math.max(0, Math.min(12, (r.x1 - r.x0) / 4, (r.y1 - r.y0) / 4));
  return { x0: r.x0 + n, y0: r.y0 + n, x1: r.x1 - n, y1: r.y1 - n };
}
window.addEventListener('resize', resize);
resize();
