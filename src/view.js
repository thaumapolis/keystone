/*
 * Drawing the arch.
 *
 * Everything is metres in, pixels out, through one View. The picture is a
 * section, the way an engineer would draw it: ring, spandrel fill, deck, and the
 * two abutments, cut so you can see inside. Depth comes from painting the whole
 * structure once in a dark tone offset up and to the right, then again normally,
 * which is the cheapest way to make a flat drawing read as a solid object.
 */

export const PALETTE = {
  skyTop: '#0a1018',
  skyLow: '#243140',
  glow: 'rgba(226, 156, 74, 0.20)',
  void: '#05080c',
  water: '#0e2230',
  stoneLight: '#d8b581',
  stoneMid: '#b08e5d',
  stoneDark: '#6d5535',
  far: '#2b2118',
  fill: '#3a3227',
  fillLine: 'rgba(216, 181, 129, 0.10)',
  deck: '#cbb087',
  thrust: '#7ff0d6',
  warn: '#ffb27a',
  fail: '#ff7d6b',
  ink: '#f2ece2',
  inkDim: 'rgba(242, 236, 226, 0.55)',
};

/** Metres to pixels. y is up in metres, down on the canvas. */
export class View {
  /**
   * `box` is the part of the canvas that no panel covers, in CSS pixels. The
   * arch is fitted into that, which is what keeps the subject out from under the
   * readout on a phone and away from the edge of a wide window. Piers and water
   * are allowed to bleed past the box, because they are not what you are reading.
   */
  constructor(structure, w, h, box = null) {
    const free = box ?? { x0: 0, y0: 0, x1: w, y1: h };
    const top = structure.deckTop + LOAD_HEAD;        // incl. the weights standing on it
    // Pier and void get a share of the frame, not of the arch: the abutment's
    // handle has to stay inside the box, and on a phone on its side every metre
    // kept below the springing is a metre of arch not drawn.
    const handleRoom = 0.45 * structure.arch.rise + 0.4;
    const below = Math.min(top * 0.62, Math.max(handleRoom, top * 0.38));
    const boxW = free.x1 - free.x0, boxH = free.y1 - free.y0;
    const s = Math.min(boxW / structure.width, boxH / (top + below));
    this.s = s;
    this.box = free;
    // Centre the metres that matter. Note (left + right) / 2, not width / 2: the
    // structure straddles x = 0, and centring the width instead slid the whole
    // arch off one side of the frame.
    this.ox = (free.x0 + free.x1) / 2 - ((structure.left + structure.right) / 2) * s;
    // Vertical slack goes into easing the arch down rather than leaving the
    // frame half empty: the piers run on to the bottom of the window regardless.
    const slack = Math.max(0, boxH - (top + below) * s);
    this.oy = free.y0 + top * s + slack * 0.42;
  }
  x(m) { return this.ox + m * this.s; }
  y(m) { return this.oy - m * this.s; }
  len(m) { return m * this.s; }
}

/** Metres of clearance kept above the deck, so a weight's top is never cropped. */
export const LOAD_HEAD = 0.55;

/** The metres the picture has to hold, given the arch. */
export function structureOf(arch, extra = 0.6) {
  const abut = Math.max(0.55, arch.span * 0.22);
  const fillCrown = Math.min(0.9, Math.max(0.22, arch.span * 0.075));
  const deckT = Math.max(0.15, arch.span * 0.028);
  const crown = arch.extrados(arch.span / 2);
  return {
    arch, abut, fillCrown, deckT,
    deckY: crown + fillCrown,
    deckTop: crown + fillCrown + deckT,
    left: -abut, right: arch.span + abut, width: arch.span + 2 * abut,
    extra,
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function sky(ctx, w, h, v, struct) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, PALETTE.skyTop);
  g.addColorStop(Math.max(0.05, Math.min(0.95, v.y(struct.deckTop) / h)), PALETTE.skyLow);
  g.addColorStop(1, PALETTE.void);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Low sun behind the arch: a warm glow whose only job is to say the stone is
  // lit from the left, before any stone is drawn.
  const cx = v.x(struct.arch.span / 2), cy = v.y(struct.deckY * 0.4);
  const rad = ctx.createRadialGradient(cx - v.len(struct.arch.span * 0.25), cy, 0, cx, cy, v.len(struct.arch.span * 1.1));
  rad.addColorStop(0, PALETTE.glow);
  rad.addColorStop(1, 'rgba(226,156,74,0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, w, h);
}

function voidBelow(ctx, w, h, v, struct) {
  // The opening under the arch, darkened, with a suggestion of still water at the
  // bottom of the frame so the pier bases have something to stand in.
  const top = v.y(struct.arch.intrados(struct.arch.span / 2));
  // The water level arrives at the bottom of the space you can actually see. Put
  // it at the frame's own bottom and it hides behind the dock, and the opening is
  // simply a hole.
  const floor = Math.min(h, (v.box ? v.box.y1 : h) + h * 0.05);
  const g = ctx.createLinearGradient(0, top, 0, floor);
  g.addColorStop(0, 'rgba(3,5,8,0.35)');
  g.addColorStop(0.55, PALETTE.void);
  g.addColorStop(1, PALETTE.water);
  ctx.save();
  // Clipped to the opening, not to a band across the frame: the rectangle drew a
  // hard horizontal edge outside the abutments, which on a short window landed
  // above the arch itself and read as a water level inside the stonework.
  openingPath(ctx, v, struct.arch, h);
  ctx.clip();
  ctx.fillStyle = g;
  ctx.fillRect(0, top, w, h - top);
  ctx.restore();
}

/** Under the soffit, between the springings, down to the bottom of the frame. */
function openingPath(ctx, v, a, h, n = 60) {
  ctx.beginPath();
  ctx.moveTo(v.x(0), h);
  for (let i = 0; i <= n; i++) {
    const x = (a.span * i) / n;
    ctx.lineTo(v.x(x), v.y(a.intrados(x)));
  }
  ctx.lineTo(v.x(a.span), h);
  ctx.closePath();
}

/** The path of the masonry: two abutment blocks, the ring, and the spandrel fill. */
function structurePath(ctx, v, s) {
  const a = s.arch, n = 90;
  ctx.beginPath();
  // left abutment, out to the frame edge so the piers read as part of the ground
  ctx.rect(-v.s * 40, v.y(s.deckY), v.x(0) + v.s * 40, v.s * 200);
  ctx.rect(v.x(a.span), v.y(s.deckY), v.s * 40, v.s * 200);
  // deck slab
  ctx.rect(v.x(s.left), v.y(s.deckTop), v.len(s.width), v.len(s.deckT));
  // spandrel fill between the ring's back and the deck
  ctx.moveTo(v.x(0), v.y(s.deckY));
  for (let i = 0; i <= n; i++) {
    const x = (a.span * i) / n;
    ctx.lineTo(v.x(x), v.y(a.extrados(x)));
  }
  ctx.lineTo(v.x(a.span), v.y(s.deckY));
  ctx.closePath();
}

function stoneShade(i, face) {
  // Deterministic per-block variation, so the ring reads as separate stones
  // without any texture image. `face` nudges blocks that lean toward the light.
  const h = Math.imul(i + 1, 2654435761) >>> 0;
  const jitter = ((h >>> 9) % 1000) / 1000 - 0.5;
  return 0.90 + 0.16 * jitter + (face === 'extrados' ? 0.05 : 0);
}

function ring(ctx, v, s, shade, lit) {
  const a = s.arch, n = a.blocks;
  for (let k = 0; k < n; k++) {
    const vo = a.voussoirs[k];
    const thA = vo.thA, thB = a.thLeft - a.dTheta * (k + 1);
    ctx.beginPath();
    const steps = 8;
    for (let i = 0; i <= steps; i++) {
      const th = thA + (thB - thA) * (i / steps);
      const [mx, my] = a.pointAt(th, a.R);
      i === 0 ? ctx.moveTo(v.x(mx), v.y(my)) : ctx.lineTo(v.x(mx), v.y(my));
    }
    for (let i = steps; i >= 0; i--) {
      const th = thA + (thB - thA) * (i / steps);
      const [mx, my] = a.pointAt(th, a.R + a.thickness);
      ctx.lineTo(v.x(mx), v.y(my));
    }
    ctx.closePath();
    if (!lit) {
      ctx.fillStyle = PALETTE.far;
      ctx.fill();
      continue;
    }
    const m = stoneShade(k, 'extrados') * shade;
    const [gx0, gy0] = a.pointAt(thA, a.R + a.thickness);
    const [gx1, gy1] = a.pointAt(thB, a.R);
    const g = ctx.createLinearGradient(v.x(gx0), v.y(gy0), v.x(gx1), v.y(gy1));
    g.addColorStop(0, shadeColor(PALETTE.stoneLight, m * 1.06));
    g.addColorStop(1, shadeColor(PALETTE.stoneDark, m * 0.92));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = Math.max(1, v.s * 0.012);
    ctx.strokeStyle = 'rgba(28,20,12,0.75)';
    ctx.stroke();
  }
}

function shadeColor(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * f)));
  const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * f)));
  const b = Math.max(0, Math.min(255, Math.round((n & 255) * f)));
  return `rgb(${r},${g},${b})`;
}

function spandrel(ctx, v, s, lit) {
  const a = s.arch, n = 90;
  ctx.beginPath();
  ctx.moveTo(v.x(0), v.y(s.deckY));
  for (let i = 0; i <= n; i++) {
    const x = (a.span * i) / n;
    ctx.lineTo(v.x(x), v.y(a.extrados(x)));
  }
  ctx.lineTo(v.x(a.span), v.y(s.deckY));
  ctx.closePath();
  ctx.fillStyle = lit ? PALETTE.fill : PALETTE.far;
  ctx.fill();
  if (!lit) return;
  // Engineering hatching, kept faint: it says "fill", so the reader does not
  // mistake the spandrel for more arch.
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = PALETTE.fillLine;
  ctx.lineWidth = 1;
  const top = v.y(s.deckTop), bot = v.y(0);
  for (let p = -v.len(s.width); p < v.len(s.width) * 2; p += Math.max(6, v.s * 0.09)) {
    ctx.beginPath();
    ctx.moveTo(v.x(0) + p, top);
    ctx.lineTo(v.x(0) + p - (bot - top), bot);
    ctx.stroke();
  }
  ctx.restore();
}

function abutments(ctx, v, s, lit) {
  const paint = (x0, x1, yTop) => {
    const px = v.x(x0), py = v.y(yTop), pw = v.len(x1 - x0), ph = v.s * 200;
    const outline = () => {
      ctx.beginPath();
      ctx.rect(px, py, pw, ph);
    };
    outline();
    ctx.fillStyle = lit ? PALETTE.stoneDark : PALETTE.far;
    ctx.fill();
    if (!lit) return;
    const g = ctx.createLinearGradient(px, 0, px + pw, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.42)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.10)');
    g.addColorStop(1, 'rgba(255,226,180,0.07)');
    ctx.fillStyle = g;
    ctx.fill();
    // Coursing. The abutment is laid stone as much as the ring is, and an
    // unbroken face reads as poured concrete: rows the height of a half-block,
    // with the upright joints staggered course on course the way a mason sets them.
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = 'rgba(18,12,6,0.34)';
    ctx.lineWidth = 1;
    const course = Math.max(0.2, s.arch.thickness * 0.66);
    // Only as deep as the frame can show: below the space the panels leave, the
    // pier is behind the dock whatever the loop drew there.
    const depth = Math.max(course, ((v.box ? v.box.y1 : py + ph) - py) / v.s);
    for (let row = 0, y = yTop - course; y > yTop - depth - course; y -= course, row++) {
      const yy = v.y(y);
      ctx.beginPath();
      ctx.moveTo(px, yy);
      ctx.lineTo(px + pw, yy);
      ctx.stroke();
      const bays = row % 2 === 0 ? 2 : 3;
      const offset = row % 2 === 0 ? 0.5 : 0.28;
      for (let bay = 1; bay <= bays; bay++) {
        const jx = px + pw * ((bay - offset) / (bays + 1));
        ctx.beginPath();
        ctx.moveTo(jx, yy);
        ctx.lineTo(jx, yy + v.len(course));
        ctx.stroke();
      }
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(20,14,8,0.6)';
    ctx.lineWidth = 1.5;
    outline();
    ctx.stroke();
  };
  paint(s.left, 0, s.deckY);
  paint(s.arch.span, s.right, s.deckY);
}

function deck(ctx, v, s, lit) {
  ctx.beginPath();
  ctx.rect(v.x(s.left), v.y(s.deckTop), v.len(s.width), v.len(s.deckT));
  ctx.fillStyle = lit ? PALETTE.deck : PALETTE.far;
  ctx.fill();
  if (!lit) return;
  ctx.strokeStyle = 'rgba(24,17,10,0.55)';
  ctx.lineWidth = Math.max(1, v.s * 0.01);
  ctx.stroke();
  const g = ctx.createLinearGradient(0, v.y(s.deckTop), 0, v.y(s.deckY));
  g.addColorStop(0, 'rgba(255,240,210,0.20)');
  g.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = g;
  ctx.fill();
}

export function structure(ctx, v, s, lit) {
  abutments(ctx, v, s, lit);
  spandrel(ctx, v, s, lit);
  ring(ctx, v, s, 1, lit);
  deck(ctx, v, s, lit);
}

/**
 * The braid: every line of thrust that would do, and the most centred one
 * brightest. Lines arrive already sampled, so this file draws and decides
 * nothing about the statics.
 */
export function thrust(ctx, v, lines, opts = {}) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (opts.fail && opts.arch) {
    // A cast over the stone itself. A fallen arch otherwise looks exactly like a
    // standing one with the overlay switched off, and the verdict plate is easy to
    // miss on a phone: this says "that ring is condemned" before any reading.
    ringPath(ctx, v, opts.arch);
    ctx.fillStyle = 'rgba(255,125,107,0.16)';
    ctx.fill();
  }
  if (!lines.best) {
    ctx.restore();
    return;
  }
  if (opts.band) {
    // Clipped to the masonry. The envelope is only defined over the span, and
    // drawn unclipped its end at the springing is a flat vertical cut that reads
    // as a thrust line escaping through the soffit -- which it is not.
    ctx.save();
    ringPath(ctx, v, opts.arch);
    ctx.clip();
    band(ctx, v, opts.band, opts.fail);
    ctx.restore();
  }
  for (const [alpha, wdt] of [[0.10, 0.055], [0.18, 0.026], [opts.fail ? 1 : 0.95, 0.011]]) {
    poly(ctx, v, lines.best);
    ctx.strokeStyle = opts.fail ? `rgba(255,125,107,${alpha})` : `rgba(190, 252, 232, ${alpha})`;
    ctx.lineWidth = Math.max(1.2, v.s * wdt);
    ctx.stroke();
  }
  if (opts.zones) {
    // The joint plane itself, not a dot on the face. A hinge is a particular
    // radial joint opening at one edge, and a small blob on stone reads as dirt:
    // drawing the joint says "this bed turns", which is the thing that is about to
    // happen. The ray through the contact point is exact because both faces are
    // concentric arcs about (span/2, yc).
    const A = opts.arch;
    for (const z of opts.zones) {
      const th = Math.atan2(z.y - A.yc, z.x - A.span / 2);
      const [jx0, jy0] = A.pointAt(th, A.R);
      const [jx1, jy1] = A.pointAt(th, A.R + A.thickness);
      ctx.beginPath();
      ctx.moveTo(v.x(jx0), v.y(jy0));
      ctx.lineTo(v.x(jx1), v.y(jy1));
      ctx.strokeStyle = opts.fail ? 'rgba(255,125,107,0.85)' : 'rgba(255,196,140,0.85)';
      ctx.lineWidth = Math.max(1.5, v.s * 0.007);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(v.x(z.x), v.y(z.y), Math.max(3, v.s * 0.013), 0, Math.PI * 2);
      ctx.fillStyle = opts.fail ? 'rgba(255,125,107,0.95)' : 'rgba(255,222,180,0.95)';
      ctx.fill();
    }
  }
  ctx.restore();
}

function poly(ctx, v, pts) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    i === 0 ? ctx.moveTo(v.x(pts[i][0]), v.y(pts[i][1])) : ctx.lineTo(v.x(pts[i][0]), v.y(pts[i][1]));
  }
}

/** The masonry itself: the region between the intrados and the extrados. */
function ringPath(ctx, v, a, n = 90) {
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const x = (a.span * i) / n;
    i === 0 ? ctx.moveTo(v.x(x), v.y(a.intrados(x))) : ctx.lineTo(v.x(x), v.y(a.intrados(x)));
  }
  for (let i = n; i >= 0; i--) {
    const x = (a.span * i) / n;
    ctx.lineTo(v.x(x), v.y(a.extrados(x)));
  }
  ctx.closePath();
}

/**
 * The admissible envelope, shaded: every line inside it is a way the weight
 * could travel, so a thick band means the arch has room and a band closing to a
 * hair means it has none. Drawn under the best line, which sits in its middle.
 */
function band(ctx, v, pts, fail) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const [x, , hi] = pts[i];
    i === 0 ? ctx.moveTo(v.x(x), v.y(hi)) : ctx.lineTo(v.x(x), v.y(hi));
  }
  for (let i = pts.length - 1; i >= 0; i--) {
    const [x, lo] = pts[i];
    ctx.lineTo(v.x(x), v.y(lo));
  }
  ctx.closePath();
  ctx.fillStyle = fail ? 'rgba(255,125,107,0.14)' : 'rgba(127,240,214,0.17)';
  ctx.fill();
  ctx.strokeStyle = fail ? 'rgba(255,125,107,0.32)' : 'rgba(127,240,214,0.36)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

export { sky, voidBelow, structurePath };
