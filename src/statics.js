/*
 * Whether an arch stands, and exactly where it is at its limit.
 *
 * THE ONE IDEA
 * ------------
 * Stone carries no tension. So all the weight of an arch has to leave through
 * compression alone: a *line of thrust* -- a curve running through the masonry
 * across which every block pushes on the next. If such a curve fits inside the
 * stone everywhere, the arch can stand. If none can, no equilibrium exists and
 * the arch is a mechanism. That is Rankine's and Heyman's safe theorem, and it
 * is the whole of this file: a question of whether one curve fits inside a band.
 *
 * WHY THE THRUST IS DRAWN AS A BRAID AND NOT AS A LINE
 * ----------------------------------------------------
 * There is never exactly one thrust line. A hingeless arch is statically
 * indeterminate: a whole family of curves satisfies equilibrium, and which one
 * the stone takes depends on how it was built and how it settled. Textbook
 * answers pick one by assuming elasticity, which needs a Young's modulus nobody
 * measured. This shows the *set* of all statically admissible lines instead,
 * which needs no material property at all. Where the set is fat the arch is
 * comfortable; where it pinches to nothing the arch is at its limit. The pinch
 * is not a safety factor invented for the page -- it is the theorem.
 *
 * THE ALGEBRA, IN FULL
 * --------------------
 * Arch spanning x in [0, L], loads all vertical. Let S(x) be the cumulative
 * weight of everything left of x and M(x) = sum W_k (x - x_k) over the same
 * weights. Balancing moments about the point (x, y) where the thrust crosses,
 * against a left reaction of vertical V_A and horizontal H:
 *
 *     V_A x - M(x) - H (y(x) - y0) = 0
 *     =>  y(x) = a + c x - t M(x),     t = 1/H,   c = t V_A
 *
 * So every admissible line is an affine deformation of one fixed shape, three
 * unknowns (a, c, t), t > 0. The slope follows: y'(x) = c - t S(x).
 *
 * Every condition worth imposing is LINEAR in (a, c, t):
 *   staying in the stone   intrados(x) <= y(x) <= extrados(x)
 *   no sliding on a joint  the thrust must leave the joint inside its friction cone
 * A convex feasible set in three unknowns, non-empty exactly when the arch
 * stands. Convexity is worth more than tidiness: the projection onto t is a
 * single interval, so 1/t gives one range [Hmin, Hmax] in kilonewtons -- below
 * Hmin the line tries to fall inward, above Hmax it tries to spread the
 * abutments. Deciding feasibility at fixed t is a convex polygon clipped by
 * half-planes in the (a, c) plane: exact, deterministic, no solver settings.
 *
 * WHAT IS LEFT OUT, AND SAID OUT LOUD IN THE PAGE
 * -----------------------------------------------
 * - Crushing. Stone is here infinitely strong in compression, which is Heyman's
 *   own assumption and is reasonable: a stone arch of this size sees ~1 MPa
 *   against a crushing strength two orders above it.
 * - Elasticity and settlement. Abutment movement is something you drag, not
 *   something computed from a modulus.
 * - Three dimensions. This is a one-metre-wide slice of a vault or wall arch.
 */

export const G = 9.80665;                                     // m/s^2
export const DENSITY_STONE = 2400;                            // kg/m^3, a limestone
export const PHI_DEG = 30;                                    // dry stone joint
export const MU = Math.tan((PHI_DEG * Math.PI) / 180);

// How many thrusts across the admissible range keep their whole (a, c) polygon,
// for the shaded envelope the page draws. Log-spacing in t is what that range
// needs for the same reason the scan above does; below about 15 the envelope
// visibly facets.
const BAND_T_STEPS = 25;

/* ---------------------------------------------------------------- geometry */

/**
 * A circular arch of constant thickness: the band between two concentric arcs.
 * `span` is the clear distance between springings, `rise` the height of the
 * intrados at the crown, `thickness` the radial band width, all in metres.
 * Voussoirs are cut on radial planes, which is how a centred arch is cut.
 */
export function makeArch({ span, rise, thickness, blocks, density = DENSITY_STONE }) {
  if (!(span > 0 && rise > 0 && thickness > 0)) throw new Error('span, rise, thickness must be > 0');
  if (!Number.isInteger(blocks) || blocks < 3) throw new Error('blocks must be an integer >= 3');
  if (rise > span) throw new Error('rise above the span is not an arch');
  const half = span / 2;
  const yc = (rise * rise - half * half) / (2 * rise);   // centre of both circles
  const R = rise - yc;
  const intrados = (x) => yc + Math.sqrt(Math.max(0, R * R - (x - half) ** 2));
  const extrados = (x) => yc + Math.sqrt(Math.max(0, (R + thickness) ** 2 - (x - half) ** 2));
  // Angles of the springings at the centre of the circles. atan2 returns -pi for
  // (0-, -x), which for a semicircular arch (yc = 0 exactly) would order the two
  // springings backwards and hand back a negative sweep, a negative block area
  // and therefore negative weights. Normalising the sweep to be positive is what
  // makes a semicircle, a segmental arch and a horseshoe arch all come out right:
  // a horseshoe needs the long way round the crown, and this keeps that too.
  let thLeft = Math.atan2(-yc, -half);
  const thRight = Math.atan2(-yc, half);
  if (thLeft <= thRight) thLeft += 2 * Math.PI;

  // Annular-sector voussoirs, with exact area and exact centroid:
  //   area = (R2^2 - R1^2) dtheta / 2
  //   rbar = (2/3) (R2^3 - R1^3) / (R2^2 - R1^2) * sinc(dtheta/2) along the bisector
  // so each block's weight is placed where it genuinely acts, not at a midpoint.
  const dTheta = (thLeft - thRight) / blocks;
  const voussoirs = [];
  for (let k = 0; k < blocks; k++) {
    const thA = thLeft - dTheta * k;
    const { area, cx, cy } = blockArea(yc, half, R, thickness, thA, thA - dTheta, span);
    voussoirs.push({
      theta: thA - dTheta / 2, thA, area,
      x: cx, y: cy,
      weight: (area * density * G) / 1000,        // kN, per metre width of arch
      jointTheta: thA,                             // radial plane at the block's left face
    });
  }
  const pointAt = (th, r) => [half + r * Math.cos(th), yc + r * Math.sin(th)];
  return { span, rise, thickness, blocks, density, yc, R, intrados, extrados, thLeft, thRight, dTheta, voussoirs, pointAt };
}

/**
 * Area and centroid of one voussoir, clipped to the strip 0 <= x <= span.
 *
 * The clip matters and is easy to skip. Voussoirs are cut on radial planes, so
 * on a semicircular arch the end block's sector swings past the springing line:
 * with R = 3 m and a 0.45 m ring its centroid lands at x = -0.22 m, outside the
 * span the page draws and outside the abutment. Weighing that block as a full
 * sector both invents stone the arch does not have and levers it from a point
 * the arch does not reach. Measured on a semicircular arch, the two end blocks
 * carry ~0.35 m^2 of phantom stone between them, in the region that decides
 * whether the arch stands.
 *
 * The polygon is the region between the two arcs over the block's own angular
 * range, so it is exact up to how finely each arc is drawn.
 */
function blockArea(yc, half, R, t, thA, thB, span, arc = 16) {
  const poly = [];
  for (let i = 0; i <= arc; i++) {
    const th = thA + (thB - thA) * (i / arc);
    poly.push([half + R * Math.cos(th), yc + R * Math.sin(th)]);
  }
  for (let i = arc; i >= 0; i--) {
    const th = thA + (thB - thA) * (i / arc);
    poly.push([half + (R + t) * Math.cos(th), yc + (R + t) * Math.sin(th)]);
  }
  const clipped = clipTo(poly, -1, 0, 0, 1, 0, span);
  return { area: Math.abs(polyAreaOf(clipped)), ...polygonCentroid(clipped) };
}

/** Sutherland-Hodgman against two half-planes A*x + B*y <= D, in one pass each. */
function clipTo(poly, a1, b1, d1, a2, b2, d2) {
  return clipHalf(clipHalf(poly, a1, b1, d1), a2, b2, d2);
}
function clipHalf(poly, A, B, D) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const fp = A * p[0] + B * p[1] - D;
    const fq = A * q[0] + B * q[1] - D;
    if (fp <= 0) out.push(p);
    if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) {
      const f = fp / (fp - fq);
      out.push([p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1])]);
    }
  }
  return out;
}

function polyAreaOf(poly) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    s += p[0] * q[1] - q[0] * p[1];
  }
  return s / 2;
}

function polygonCentroid(poly) {
  const a = polyAreaOf(poly);
  if (Math.abs(a) < 1e-15) return { cx: 0, cy: 0 };
  let x = 0, y = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const cr = p[0] * q[1] - q[0] * p[1];
    x += (p[0] + q[0]) * cr;
    y += (p[1] + q[1]) * cr;
  }
  return { cx: x / (6 * a), cy: y / (6 * a) };
}

/**
 * Loads sampled on a fixed x grid, so the inner loop is array reads.
 * `loads` are vertical point loads in kN at horizontal positions x.
 */
export function prepare(arch, loads, samples = 160) {
  const xs = new Float64Array(samples + 1);
  const intr = new Float64Array(samples + 1);
  const extr = new Float64Array(samples + 1);
  const S = new Float64Array(samples + 1);
  const M = new Float64Array(samples + 1);
  // Block weights are analytic; sort them by x so the running sums are one pass.
  const pts = arch.voussoirs.map((v) => [v.x, v.weight])
    .concat(loads.map((p) => [p.x, p.W]))
    .sort((p, q) => p[0] - q[0]);
  let s = 0, w = 0, wi = 0;
  for (let i = 0; i <= samples; i++) {
    const x = (arch.span * i) / samples;
    while (wi < pts.length && pts[wi][0] <= x) { s += pts[wi][1]; w += pts[wi][1] * pts[wi][0]; wi++; }
    xs[i] = x; intr[i] = arch.intrados(x); extr[i] = arch.extrados(x);
    S[i] = s; M[i] = s * x - w;
  }
  // Prefix sums over every weight, so S(x) and M(x) can be evaluated exactly at
  // any x instead of only on the grid the solver clips against. The solver's
  // constraints live on the grid; the certificate below does not, which is what
  // lets the page quote a clearance it has actually measured.
  const px = Float64Array.from(pts, (q) => q[0]);
  const pS = new Float64Array(pts.length + 1);
  const pW = new Float64Array(pts.length + 1);
  for (let i = 0; i < pts.length; i++) { pS[i + 1] = pS[i] + pts[i][1]; pW[i + 1] = pW[i] + pts[i][1] * pts[i][0]; }
  // Joint-wise data for friction: slope of the mid-band picks which side of the
  // joint the thrust arrives from, which is what keeps the cone convex (below).
  const joints = arch.voussoirs.slice(1).map((v) => {
    const th = v.jointTheta;
    const rm = arch.R + arch.thickness / 2;
    const xm = arch.span / 2 + rm * Math.cos(th);
    const d = Math.sqrt(Math.max(1e-12, rm * rm - (xm - arch.span / 2) ** 2));
    const slopeMid = -(xm - arch.span / 2) / d;
    const cf = Math.cos(th), sf = Math.sin(th);
    const branch = -sf + slopeMid * cf >= 0 ? 1 : -1;
    let cum = 0;
    for (const p of pts) if (p[0] <= xm) cum += p[1];
    return { theta: th, cf, sf, branch, S: cum, x: xm };
  });
  const upper = (x) => {           // number of weights at or left of x
    let lo = 0, hi = px.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (px[m] <= x) lo = m + 1; else hi = m; }
    return lo;
  };
  const sumS = (x) => pS[upper(x)];
  const sumM = (x) => { const n = upper(x); return pS[n] * x - pW[n]; };
  return {
    xs, intr, extr, S, M, samples, joints, totalWeight: S[samples], span: arch.span,
    arch, sumS, sumM,
  };
  // `joints` are the stone-on-stone planes between voussoirs. The two end faces
  // of the ring are the cuts into the abutment and are deliberately not among
  // them: on a semicircular arch the radial plane at the springing is horizontal,
  // and calling that a joint would impose a sliding check the real skewback does
  // not have. How an abutment reacts is the abutment's problem -- the page treats
  // spread as something you drag, not something computed.
}

/* ------------------------------------------------------- polygon in (a, c) */

const clip = clipHalf;

/**
 * The (a, c) region that keeps the line y = a + c x - t M(x) inside the stone
 * with margin s, and inside every joint's friction cone. Empty means impossible.
 *
 * The friction cone is written as two half-planes, which is only legitimate
 * because the *branch* is fixed per joint: `branch` records which side of the
 * joint the mid-band arrives from, so `branch * (T . normal)` is positive by
 * construction and the absolute value can be dropped. Without that the
 * condition would describe two disjoint regions and the clip would be wrong --
 * the arch would look safer than it is near the springing, where joints turn
 * over and sliding is a real failure mode.
 */
function regionAt(prep, t, s, mu) {
  let poly = [[-20 * prep.span, -20], [20 * prep.span, -20], [20 * prep.span, 20], [-20 * prep.span, 20]];
  for (let i = 0; i <= prep.samples; i++) {
    const x = prep.xs[i], k = t * prep.M[i];
    poly = clip(poly, 1, x, prep.extr[i] - s + k);
    if (poly.length === 0) return poly;
    poly = clip(poly, -1, -x, -(prep.intr[i] + s + k));
    if (poly.length === 0) return poly;
  }
  if (!(mu > 0)) return poly;
  for (const j of prep.joints) {
    const k = -t * j.S;                          // y' = c + k
    const b = j.branch;
    // Compression across the joint: branch * (-sf + cf y') >= 0
    poly = clip(poly, 0, -b * j.cf, b * (j.cf * k - j.sf));
    if (poly.length === 0) return poly;
    for (const sign of [1, -1]) {
      // sign*(cf + sf y') - mu*branch*(-sf + cf y') <= 0
      const B = sign * j.sf - mu * b * j.cf;
      const K = sign * j.cf + mu * b * j.sf;
      poly = clip(poly, 0, B, -K - k * B);
      if (poly.length === 0) return poly;
    }
  }
  return poly;
}

const polyCentroid = (poly) => {
  let a = 0, b = 0, s = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const cr = p[0] * q[1] - q[0] * p[1];
    s += cr; a += (p[0] + q[0]) * cr; b += (p[1] + q[1]) * cr;
  }
  if (Math.abs(s) < 1e-12) {
    let mx = 0, my = 0;
    for (const p of poly) { mx += p[0]; my += p[1]; }
    return [mx / poly.length, my / poly.length];
  }
  return [a / (3 * s), b / (3 * s)];
};

/** Largest margin that still admits a line at this t, by bisection (monotone). */
function bestMargin(prep, t, mu, iters = 18) {
  let poly = regionAt(prep, t, 0, mu);
  if (poly.length === 0) return { s: 0, poly };
  let sLo = 0, sHi = Math.max(...prep.extr);
  for (let i = 0; i < iters; i++) {
    const mid = (sLo + sHi) / 2;
    const p = regionAt(prep, t, mid, mu);
    if (p.length === 0) sHi = mid; else { sLo = mid; poly = p; }
  }
  return { s: sLo, poly };
}

/**
 * Solve the arch. Returns whether it stands, the thrust range in kN, the best
 * (most centred) line, the vertices that bound every admissible line, and where
 * the stone is working hardest.
 */
export function analyse(arch, loads, { mu = MU, tSteps = 64 } = {}) {
  const prep = prepare(arch, loads);
  const W = prep.totalWeight;
  if (!(W > 0)) throw new Error('the arch carries no weight at all');
  // The thrust that can matter lives between a fraction of the total load and
  // a large multiple of it; log-spacing covers that without a magic constant.
  // Four decades is not decoration. A semicircular arch wants a thrust near 0.3 W
  // and a flat arch wants 20 W or more, so a range that only reaches down to W/4
  // reports a heavily loaded round arch as impossible when its true thrust is
  // simply outside the scan -- which is exactly what it did at first.
  const tHi = 20 / W;             // H = W/20, a slack, low-thrust line
  const tLo = 1 / (500 * W);      // H = 500 W, effectively a straight line
  const grid = [];
  for (let i = 0; i < tSteps; i++) {
    const f = i / (tSteps - 1);
    grid.push(Math.exp(Math.log(tLo) + (Math.log(tHi) - Math.log(tLo)) * f));
  }
  const at = grid.map((t) => ({ t, ...bestMargin(prep, t, mu) }));
  const ok = at.filter((r) => r.poly.length > 0);
  if (ok.length === 0) {
    return {
      stands: false, prep, margin: 0, W,
      hMin: null, hMax: null, hRangeOpen: { low: false, high: false },
      best: null, admissible: [], weakest: null,
    };
  }
  let best = at[0];
  for (const r of at) if (r.poly.length > 0 && r.s > best.s) best = r;
  // Refine t around the best grid point on the feasible run containing it.
  const idx = at.indexOf(best);
  let lo = at[idx].t, hi = at[idx].t;
  for (let i = idx; i-- > 0;) { if (at[i].poly.length === 0) break; lo = at[i].t; }
  for (let i = idx; i + 1 < at.length; i++) { if (at[i + 1].poly.length === 0) break; hi = at[i + 1].t; }
  for (let i = 0; i < 14; i++) {
    const m1 = lo + (hi - lo) * 0.382, m2 = lo + (hi - lo) * 0.618;
    if (bestMargin(prep, m1, mu).s >= bestMargin(prep, m2, mu).s) hi = m2; else lo = m1;
  }
  const refined = bestMargin(prep, (lo + hi) / 2, mu);
  if (refined.poly.length > 0 && refined.s > best.s) best = { t: (lo + hi) / 2, ...refined };

  // The feasible t interval, by bisecting each side against emptiness. t is 1/H,
  // so the small-t end of the interval is the LARGE thrust and vice versa; that
  // inversion is worth naming out loud because getting it the other way round
  // reports a minimum thrust above the maximum.
  const feasibleAt = (t) => regionAt(prep, t, 0, mu).length > 0;
  let tSmall = best.t, tBig = best.t;
  for (let i = idx; i-- > 0;) if (at[i].poly.length === 0) {
    let a = at[i].t, b = at[i + 1].t;                       // a infeasible, b feasible
    for (let n = 0; n < 24; n++) { const m = (a + b) / 2; if (feasibleAt(m)) b = m; else a = m; }
    tSmall = b; break;
  }
  for (let i = idx; i + 1 < at.length; i++) if (at[i + 1].poly.length === 0) {
    let a = at[i].t, b = at[i + 1].t;                       // a feasible, b infeasible
    for (let n = 0; n < 24; n++) { const m = (a + b) / 2; if (feasibleAt(m)) a = m; else b = m; }
    tBig = a; break;
  }
  // Reaching the end of the scanned range means the real bound is further out
  // than the page is willing to claim, so it is reported as open rather than as a
  // number the reader would take as measured.
  const hRangeOpen = { low: idx === at.length - 1, high: idx === 0 };
  if (hRangeOpen.high) tSmall = tLo;
  if (hRangeOpen.low) tBig = tHi;

  // Every line the stone can carry, not a sample of them. At a given thrust the
  // admissible (a, c) region is a polygon, and a linear function of (a, c) is
  // extremised at a vertex, so these vertices across the whole thrust range are
  // exactly the envelope the page shades -- see `bandPoints`.
  const admissible = [];
  for (let i = 0; i < BAND_T_STEPS; i++) {
    const f = i / (BAND_T_STEPS - 1);
    const t = Math.exp(Math.log(tSmall) + (Math.log(tBig) - Math.log(tSmall)) * f);
    const poly = regionAt(prep, t, 0, mu);
    if (poly.length > 0) admissible.push({ t, verts: poly });
  }

  const [aB, cB] = polyCentroid(best.poly);
  const bestLine = { a: aB, c: cB, t: best.t, s: best.s, H: 1 / best.t };

  // The solver clips against the stone sampled `samples` times, so `best.s` is a
  // grid margin. Measuring the winning line off-grid is what the page quotes; if
  // the measurement disagrees, the measurement wins and the arch is reported as
  // it measured rather than as the grid hoped.
  const cert = certify(prep, bestLine);
  const margin = Math.min(best.s, cert.clearance);
  return {
    stands: ok.length > 0 && cert.clearance > -1e-6,
    // Clearance of the most centred line available, in metres. Zero means a
    // thrust line exists only by touching the surface: the theorem says the
    // arch is on the point of forming hinges, not that it is comfortably safe.
    comfortable: margin > 1e-3,
    prep, margin, gridMargin: best.s, certificate: cert, W,
    hMin: 1 / tBig, hMax: 1 / tSmall, hRangeOpen,
    best: bestLine, admissible,
    // Where the most centred available line comes closest to a face: the hinge
    // that opens first if the load grows.
    weakest: cert,
  };
}

/**
 * The clearance a thrust line really keeps, measured off the solver's grid
 * against the exact load sums. Returns the worst gap to either face and where it
 * happens. A negative number means the line is outside the stone somewhere, so
 * the grid said yes and the geometry says no.
 */
export function certify(prep, line, n = 800) {
  let worst = { clearance: Infinity, x: 0, face: 'intrados' };
  for (let i = 0; i <= n; i++) {
    const x = (prep.span * i) / n;
    const y = line.a + line.c * x - line.t * prep.sumM(x);
    const di = y - prep.arch.intrados(x);
    const de = prep.arch.extrados(x) - y;
    if (di < worst.clearance) worst = { clearance: di, x, face: 'intrados' };
    if (de < worst.clearance) worst = { clearance: de, x, face: 'extrados' };
  }
  return worst;
}

/** Sample a thrust line for drawing, with the exact load sums at each x. */
export function linePoints(prep, line, n = 160) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const x = (prep.span * i) / n;
    pts.push([x, line.a + line.c * x - line.t * prep.sumM(x)]);
  }
  return pts;
}

/**
 * The envelope of every admissible line: at each x, the lowest and highest y
 * that any admissible line reaches. Fat where the arch is comfortable, pinched
 * to nothing where it is at its limit -- which is the claim the page makes,
 * drawn instead of asserted.
 */
export function bandPoints(prep, admissible, n = 120) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const x = (prep.span * i) / n;
    const m = prep.sumM(x);
    let lo = Infinity;
    let hi = -Infinity;
    for (const { t, verts } of admissible) {
      for (const [a, c] of verts) {
        const y = a + c * x - t * m;
        if (y < lo) lo = y;
        if (y > hi) hi = y;
      }
    }
    // Clipped back to the stone. The solver enforces containment at 160 stations,
    // so its admissible set is an outer approximation: across one station
    // interval a line can corner outside a face by about |dS| / H * dx / 4, which
    // measured 5.7 mm just off a 26 kN load at x = 2. No real line of thrust is
    // outside the masonry, so this removes discretisation slop and no freedom.
    out.push([x, Math.max(lo, prep.arch.intrados(x)), Math.min(hi, prep.arch.extrados(x))]);
  }
  return out;
}

/**
 * Where a thrust line nearly touches a face. Each zone is a hinge waiting to
 * happen: at the collapse load these are exactly the points the ring turns about,
 * and the count is the mechanism Rankine counted.
 *
 * `within` is a fraction of the ring thickness rather than an absolute distance,
 * so a thin arch and a thick one report their own near-misses.
 *
 * It takes the `prep` the line was solved against, which is what the signature is
 * for: `prep` carries the load sums, so re-deriving one without the weights
 * evaluates the line's own coefficients against a different arch. The markers then
 * land where an unloaded ring would touch -- for the default arch with 26 kN
 * standing on it, nowhere near the line the page actually draws.
 */
export function contactZones(prep, line, within = 0.03) {
  const arch = prep.arch;
  const zones = [];
  for (let i = 0; i <= prep.samples; i++) {
    const x = prep.xs[i];
    const y = line.a + line.c * x - line.t * prep.sumM(x);
    const di = y - prep.intr[i], de = prep.extr[i] - y;
    const face = di < de ? 'intrados' : 'extrados';
    const gap = Math.min(di, de);
    if (gap > within * arch.thickness) continue;
    const last = zones[zones.length - 1];
    if (last && last.face === face && x - last.x < 0.06 * arch.span) {
      // Keep the tightest station in the run, not its mean: the marker claims to
      // be where the line touches the face, and averaging over a run put it 5 mm
      // off the face it names.
      if (gap < last.gap) { last.gap = gap; last.x = x; }
    } else {
      zones.push({ face, x, gap });
    }
  }
  return zones.map(({ face, x }) => ({ face, x, y: face === 'intrados' ? arch.intrados(x) : arch.extrados(x) }));
}
