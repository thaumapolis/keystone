/*
 * The statics, against things that exist independently of it.
 *
 * A limit-analysis solver can be self-consistent and wrong, and the way it goes
 * wrong is quietly: it reports a comfortable arch that would in fact fall. So
 * every check below leans on something outside the solver -- an equilibrium
 * identity recomputed from the voussoir list, a closed-form area integrated a
 * second way, the classical minimum thickness of a semicircular arch, and the
 * four-hinge mechanism Rankine described.
 *
 * Two of these caught real bugs, and both are worth keeping as comments because
 * they are the reason the code looks the way it does:
 *  - Voussoir weights must be clipped to the span. Radial joints mean the end
 *    block's sector swings past the springing line (x = -0.22 m for a 3 m
 *    semicircle with a 0.45 m ring), so unclipped weights invent stone and lever
 *    it from outside the span. Fixing that moved the computed minimum thickness
 *    of a semicircular arch from t/R = 0.0611 to 0.0538, against the 0.0542 in
 *    the literature. The whole discrepancy was this.
 *  - The moment datum is M(x) - M(0), not M(x). Asserting M(0) == 0 looked like
 *    a solver error for a while and was an error in this file.
 */
import assert from 'node:assert/strict';
import { analyse, bandPoints, certify, contactZones, linePoints, makeArch } from '../src/statics.js';

const checks = [];
function check(name, fn) {
  try {
    fn();
    checks.push(`ok   ${name}`);
  } catch (err) {
    checks.push(`FAIL ${name}: ${err.message}`);
  }
}
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));

// Independent load sums, touching none of the solver's bookkeeping.
function exactSums(arch, loads, x) {
  let S = 0, M = 0;
  for (const v of arch.voussoirs) if (v.x <= x) { S += v.weight; M += v.weight * (x - v.x); }
  for (const p of loads) if (p.x <= x) { S += p.W; M += p.W * (x - p.x); }
  return { S, M };
}

const loaded = makeArch({ span: 6, rise: 3, thickness: 0.45, blocks: 21 });
const loads = [{ x: 2.1, W: 24 }];
const solved = analyse(loaded, loads);

// --- the arithmetic ---------------------------------------------------------

check('load sums are exact between the samples the solver clips against', () => {
  let worst = 0;
  for (let i = 0; i < 500; i++) {
    const x = Math.random() * loaded.span;
    const e = exactSums(loaded, loads, x);
    worst = Math.max(worst, Math.abs(e.S - solved.prep.sumS(x)), Math.abs(e.M - solved.prep.sumM(x)));
  }
  assert.ok(worst < 1e-12, worst);
});

check('the thrust line is in equilibrium', () => {
  const { a, c, t } = solved.best;
  const H = 1 / t, VA = c / t;
  const y = (x) => a + c * x - t * solved.prep.sumM(x);
  const M0 = exactSums(loaded, loads, 0).M;
  let worst = 0;
  for (let i = 0; i <= 300; i++) {
    const x = (loaded.span * i) / 300;
    const imbalance = H * (y(x) - y(0)) - (VA * x - (exactSums(loaded, loads, x).M - M0));
    worst = Math.max(worst, Math.abs(imbalance));
  }
  assert.ok(worst < 1e-9, worst);
});

check('the margin the page quotes is one it measured, to better than 0.1 mm', () => {
  const coarse = certify(solved.prep, solved.best, 1000);
  const fine = certify(solved.prep, solved.best, 20000);
  assert.ok(Math.abs(coarse.clearance - fine.clearance) < 1e-5, [coarse.clearance, fine.clearance]);
  assert.ok(Math.abs(solved.margin - fine.clearance) < 1e-4, [solved.margin, fine.clearance]);
});

check('no thrust line claims more clearance than half the stone', () => {
  assert.ok(solved.margin <= loaded.thickness / 2 + 1e-9, [solved.margin, loaded.thickness]);
});

// --- the stone is the stone -------------------------------------------------

check('voussoir areas sum to the stone between the springings', () => {
  const arch = makeArch({ span: 6, rise: 1.5, thickness: 0.4, blocks: 24 });
  let numeric = 0;
  const n = 200000;
  for (let i = 0; i < n; i++) {
    const x = (arch.span * (i + 0.5)) / n;
    numeric += (arch.extrados(x) - arch.intrados(x)) * (arch.span / n);
  }
  const sum = arch.voussoirs.reduce((s, v) => s + v.area, 0);
  assert.ok(rel(sum, numeric) < 1e-4, [sum, numeric]);
});

check('every voussoir weighs inside the span the page draws', () => {
  for (const rise of [1.5, 3, 4.5]) {
    const arch = makeArch({ span: 6, rise, thickness: 0.4, blocks: 25 });
    for (const v of arch.voussoirs) {
      assert.ok(v.x >= -1e-9 && v.x <= arch.span + 1e-9, [rise, v.x]);
    }
  }
});

// --- the physics ------------------------------------------------------------

check('more stone is never less safe', () => {
  let previous = 0;
  for (let th = 0.05; th <= 1.2; th += 0.05) {
    const arch = makeArch({ span: 6, rise: 3, thickness: th, blocks: 21 });
    const q = analyse(arch, []);
    const m = q.stands ? q.margin : 0;
    assert.ok(m >= previous - 1e-9, [th, m, previous]);
    previous = m;
  }
});

// Classical result, with the caveat that the literature quotes this number
// several ways: 0.0542 is the figure usually cited, while at least one paper
// calls 0.1075 "the correct value" for a semicircular arch, depending on how
// thickness and embrace are defined. Agreement to 1% is therefore evidence
// worth having but not a wall to hang the build on.
check('a semicircular arch needs about 5.4% of its radius as thickness', () => {
  const R = 4;
  let lo = 0.002, hi = 0.5;
  for (let i = 0; i < 42; i++) {
    const mid = (lo + hi) / 2;
    const arch = makeArch({ span: 2 * R, rise: R, thickness: mid, blocks: 61 });
    if (analyse(arch, []).margin > 1e-7) hi = mid; else lo = mid;
  }
  assert.ok(Math.abs(hi / R - 0.0542) < 0.002, hi / R);
});

check('the threshold does not move when the arch is cut into more blocks', () => {
  const one = (() => {
    const R = 3;
    let lo = 0.01, hi = 0.6;
    for (let i = 0; i < 34; i++) {
      const mid = (lo + hi) / 2;
      if (analyse(makeArch({ span: 6, rise: R, thickness: mid, blocks: 41 }), []).margin > 1e-7) hi = mid; else lo = mid;
    }
    return hi;
  })();
  const many = (() => {
    const R = 3;
    let lo = 0.01, hi = 0.6;
    for (let i = 0; i < 34; i++) {
      const mid = (lo + hi) / 2;
      if (analyse(makeArch({ span: 6, rise: R, thickness: mid, blocks: 97 }), []).margin > 1e-7) hi = mid; else lo = mid;
    }
    return hi;
  })();
  assert.ok(rel(one, many) < 0.03, [one, many]);
});

check('an eccentric load runs the margin down to nothing, continuously', () => {
  const arch = makeArch({ span: 6, rise: 2.4, thickness: 0.4, blocks: 21 });
  let previous = Infinity;
  let failed = false;
  for (const W of [0, 20, 30, 40, 60, 120, 480]) {
    const q = analyse(arch, W > 0 ? [{ x: 1.5, W }] : []);
    const m = q.stands ? q.margin : 0;
    assert.ok(m <= previous + 1e-9, [W, m, previous]);
    previous = m;
    if (m === 0) failed = true;
  }
  assert.ok(failed, 'no load ever broke it');
});

check('the limit is Rankine’s four-hinge mechanism, symmetric', () => {
  const R = 3;
  let lo = 0.01, hi = 0.6;
  for (let i = 0; i < 34; i++) {
    const mid = (lo + hi) / 2;
    const arch = makeArch({ span: 2 * R, rise: R, thickness: mid, blocks: 41 });
    if (analyse(arch, []).margin > 1e-7) hi = mid; else lo = mid;
  }
  const arch = makeArch({ span: 2 * R, rise: R, thickness: hi, blocks: 41 });
  const q = analyse(arch, []);
  const zones = [];
  for (const [x, y] of linePoints(q.prep, q.best, 4000)) {
    const di = y - arch.intrados(x), de = arch.extrados(x) - y;
    const face = di < de ? 'intrados' : 'extrados';
    if (Math.min(di, de) >= 0.01 * arch.thickness) continue;
    const last = zones[zones.length - 1];
    if (last && last.face === face && x - last.end < 0.15) last.end = x;
    else zones.push({ face, start: x, end: x });
  }
  assert.equal(zones.filter((z) => z.face === 'extrados').length, 2, JSON.stringify(zones));
  assert.equal(zones.filter((z) => z.face === 'intrados').length, 2, JSON.stringify(zones));
});

// --- the envelope the page shades -------------------------------------------

// The shaded band is the page's whole claim made visible, so it is measured
// against the stone rather than admired: it may never leave the masonry, it has
// to close up when the load is the wrong shape, and it has to vanish when the
// arch falls. Pixels cannot say any of that; these three can.

check('the envelope stays inside the stone wherever it is drawn', () => {
  const arch = makeArch({ span: 6, rise: 2.4, thickness: 0.45, blocks: 17 });
  const solved = analyse(arch, [{ x: 2, W: 26 }]);
  assert.ok(solved.stands, 'this case must stand, or the envelope is empty by construction');
  const band = bandPoints(solved.prep, solved.admissible, 240);
  assert.equal(band.length, 241, 'the envelope is sampled across the whole span');
  for (const [x, lo, hi] of band) {
    assert.ok(lo >= arch.intrados(x) - 1e-9, `envelope dips below the intrados at x=${x.toFixed(3)}`);
    assert.ok(hi <= arch.extrados(x) + 1e-9, `envelope rises above the extrados at x=${x.toFixed(3)}`);
    assert.ok(lo <= hi + 1e-12, `envelope inverts at x=${x.toFixed(3)}`);
  }
});

check('weight on the crown pinches the envelope to a third of what it was', () => {
  const arch = makeArch({ span: 6, rise: 2.4, thickness: 0.45, blocks: 17 });
  const crownWidth = (loads) => {
    const solved = analyse(arch, loads);
    const band = bandPoints(solved.prep, solved.admissible, 200);
    const [x, lo, hi] = band[100];
    assert.equal(x, arch.span / 2, 'sample 100 of 200 is the crown');
    return hi - lo;
  };
  const free = crownWidth([{ x: 2, W: 26 }]);
  const loaded = crownWidth([{ x: 2, W: 26 }, { x: 3, W: 90 }]);
  assert.ok(free > 0.2, `unloaded, the crown should have room: ${(free * 1000).toFixed(0)} mm`);
  assert.ok(loaded < free / 3, `${(loaded * 1000).toFixed(0)} mm against ${(free * 1000).toFixed(0)} mm`);
});

check('an arch that cannot stand has no envelope at all', () => {
  const arch = makeArch({ span: 6, rise: 2.4, thickness: 0.14, blocks: 17 });
  const solved = analyse(arch, [{ x: 2, W: 26 }]);
  assert.equal(solved.stands, false, 'this is the thin ring the page draws as fallen');
  assert.equal(solved.admissible.length, 0,
    `${solved.admissible.length} admissible cross-sections for an arch that cannot stand`);
});

check('the hinges it reports are joints the drawn line really touches', () => {
  const arch = makeArch({ span: 6, rise: 2.4, thickness: 0.35, blocks: 17 });
  const s = analyse(arch, [{ x: 2, W: 26 }]);
  assert.ok(s.stands, 'this is the ring the page calls "standing, but only just"');
  const zones = contactZones(s.prep, s.best, 0.04);
  assert.ok(zones.length >= 3, `${zones.length} near-touches; three make the mechanism`);
  for (const z of zones) {
    const y = s.best.a + s.best.c * z.x - s.best.t * s.prep.sumM(z.x);
    const face = z.face === 'intrados' ? arch.intrados(z.x) : arch.extrados(z.x);
    assert.equal(z.y, face, 'a marker must be drawn on the face it names');
    assert.ok(Math.abs(y - face) <= 0.04 * arch.thickness,
      `the drawn line is ${(Math.abs(y - face) * 1000).toFixed(1)} mm off the face at x=${z.x.toFixed(2)}`);
  }
  // The point load is what drives the line against the stone, so one of the joints
  // has to be under it. Evaluating the line against a prep built without the
  // weights -- which is what this function used to do internally -- put every
  // marker elsewhere, and on the default arch it invented a touch that is not there.
  assert.ok(zones.some((z) => z.face === 'extrados' && Math.abs(z.x - 2) < 0.15),
    `no hinge under the 26 kN load at x=2: ${JSON.stringify(zones.map((z) => [z.face, z.x]))}`);
});

// --- cost -------------------------------------------------------------------

check('one solve keeps up with a dragging finger', () => {
  const arch = makeArch({ span: 8, rise: 4, thickness: 0.9, blocks: 31 });
  assert.ok(analyse(arch, [{ x: 3, W: 30 }]).stands, 'timing case must stand, or this measures the early exit');
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 20; i++) analyse(arch, [{ x: 3, W: 30 }]);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 20;
  assert.ok(ms < 40, `${ms} ms`);
});


const failed = checks.filter((c) => c.startsWith('FAIL'));
for (const line of checks) console.log(line);
if (failed.length > 0) {
  console.log(`\n${failed.length}/${checks.length} FAILED`);
  process.exit(1);
}
console.log(`all ${checks.length} statics checks pass`);
