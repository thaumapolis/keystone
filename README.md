# Keystone

<!-- Front page image: docs/thumb.png -->

An arch you cut out of stone with your fingers, and a solver that answers one blunt question: is there *any* way its weight can reach the abutments in compression alone? The shaded band through the ring is every answer that works. Watch it close to a hair.

**▶ [Open it](https://thaumapolis.github.io/keystone/)** — no install, no network, nothing to build.

*About that link: it is served by GitHub Pages from this repository — the same deploy that builds the [org front page](https://thaumapolis.github.io/) copies the committed `index.html` verbatim, so the link and the artifact are one file. That deploy runs on every push to the front page  plus a best-effort scheduled run, so the copy on the wall can lag this repository, usually by hours and occasionally longer. It needs the network to load; once loaded the page asks for nothing else. Opening [`index.html`](index.html) from disk behaves identically and needs no network at all.*

![A masonry arch in a bridge, with a translucent mint band through the ring and a bright line inside it](docs/thumb.png)

**The claim worth checking.** Drag the crown up until it stops — that is a semicircle, and a semicircle's rise *is* its radius, which the crown ring's own label prints. Now drag the ring thin. The verdict goes amber at a ring about **5.4% of that radius**, and it is the same 5.4% whether the arch spans 2 m or 18 m. That number is [Heyman's](https://asmedigitalcollection.asme.org/appliedmechanicsreviews/article/64/5/050802/370002/On-the-Analysis-of-Minimum-Thickness-in-Circular) answer for a semicircular arch under its own weight — the classical *Couplet–Heyman* problem, published in 1966 as [The stone skeleton](https://www.sciencedirect.com/science/article/pii/0020768366900187) and rederived at length in that review. This page arrives at **0.0538** by searching for the one curve that fits, with no lookup table and no material constant, and a test pins it against 0.054 rather than against the solver's own output.

![A semicircular arch whose ring reads 170 mm against a crown reading 3.00 m, verdict standing, thrust 9-10 kN, clearing the face by 16 mm](docs/shot-semicircle.png)

*That is the check, photographed. A 6 m span with the crown dragged to where it stops is a semicircle of radius 3.00 m, and a ring of **170 mm** is 5.7% of it, so it stands -- with 16 mm to spare, on a thrust of 9 kN. Pull the ring to 160 mm and the verdict goes red. The card above is `node tools/capture-card.mjs` and this figure is `node tools/capture-card.mjs semicircle`, so both are the page rather than a drawing of it.*

Scale-invariant, and that is the point: stone here is infinitely strong in compression, so nothing in the arithmetic carries a length. A Roman bridge and a garden seat obey the same ratio.

## What you are looking at

Stone takes no tension. So the whole weight of an arch has to leave through **compression**, along a *line of thrust* — a curve crossing each joint, along which one block pushes on the next. If such a curve fits inside the stone everywhere, the arch can stand; if none can, there is no equilibrium left and the ring is a mechanism. That is Rankine's and Heyman's safe theorem, and it is the entire model here.

Nothing picks a single line, because nothing honest could: a ring built into abutments is statically indeterminate, and the textbook answer needs a Young's modulus nobody measured on a 400-year-old bridge. So the page draws the **whole set** of lines that would do. Where the set is fat, the arch is comfortable and it does not matter much how it was built. Where it pinches to nothing, the arch is at its limit, and the pinch is not a safety factor invented for the page — it is the theorem.

## Controls

| Control | What it does |
| --- | --- |
| **Drag the `crown` ring** | Taller or flatter arch. It stops at a semicircle; past that the arc's feet lift off the footings and there is no bridge left. |
| **Drag the `ring` ring** | Thicker or thinner ring of stone, between 2.2% and 30% of the span. The label reads millimetres. |
| **Drag the `span` ring** | Move an abutment outward. Read the thrust range while you do it. |
| **Tap the deck** | Set down a 26 kN weight. Drag it along the deck to move it; tap it again to lift it off. |
| **cut finer** | Re-cut the ring into more voussoirs — 9, 13, … 33. The verdict barely moves, and that is a result, not a rounding. |
| **shape** | Put the drag rings away, for a clean picture. |
| **let it fall** | Pile weight onto the crown, a step every 90 ms, and stop by itself the moment no line of thrust fits. |

Every ring prints the number it sets, so you can put the arch somewhere *on purpose* rather than by feel. The four numbers at the bottom are all read out of the same solve:

- **verdict** — `standing`, `standing, but only just` (under 4 mm), or `no line of thrust fits — it must fall`.
- **thrust** — how hard each abutment has to push back, in kilonewtons. A *range*, because the arch cannot say which value it took. Below the range the line tries to fall inward; above it, the abutments get spread.
- **clears the face by** — the best line's closest approach to either surface, in millimetres. This is the number that says how close to the limit you are.
- **total weight** — the ring plus whatever you have put on it, per metre of width. The two abutments carry it between them.
- **hinges** — how many joints the line comes within 4% of the ring thickness of. Three is a mechanism: at that point the amber joints drawn on the stone are exactly the hinges the ring turns on.

## What to look for

1. **Pinch the band.** Tap the deck near the crown, then drag that weight to the middle. The band squeezes and the clearance drops — 90 kN at the crown takes it from 318 mm of room to 74 mm, and the arch is still standing.
2. **Find the mechanism.** Thin the ring to 350 mm on the arch as it opens: 2 mm of clearance, three amber joints — one of them directly under the applied weight, where the line kinks. Thin it to 140 mm and nothing fits at all.
3. **Cut the stone finer** and watch the answer refuse to change. 9 stones to 33 moves the clearance from 106 mm to 110 mm and leaves the verdict alone. The theorem does not care how you cut it, only where the faces are.
4. **Spread the abutments** and read the thrust. It climbs, because a flatter ring needs a flatter line and a flatter line needs more horizontal push for the same weight.

## Honest limits

- **No crushing.** Stone here is infinitely strong in compression, which is Heyman's own assumption and reasonable at this size: the numbers involved are around 1 MPa against a crushing strength two orders of magnitude above it. A page that modelled crushing would tell you about the stone, not about the arch.
- **Spreading is not soil.** Dragging an abutment makes a wider arch on footings that do not move. Real abutment spreading destroys arches by letting the crown sink and the line run out of the ring, which needs a hinge at the springing and ground that gives — neither of which exists here. Measured, widening the default arch from 6 m to 11 m at fixed rise holds its clearance at 104–116 mm, so do not read control 4 as "spreading is safe".
- **Vertical loads only.** No traffic, no braking, no water standing in the spandrel, no earthquake. Loads are 26 kN blocks you place yourself.
- **A one-metre-wide slice.** No three-dimensional vault action, no ring separation, no spandrel wall cracking.
- **The crown stops at a semicircle** for exactly the reason in the controls table: above it, the geometry is an arc whose feet are in mid air. The solver would still have answered — it is the drawing that would have lied.
- **Two different measures of "clear".** The solve enforces containment at 160 stations, so a line can corner a few millimetres outside a face *between* them — 5.7 mm measured just off a 26 kN load. The clearance printed is the smaller of that grid answer and an 800-station certificate, and the drawn band is clipped back to the masonry, so the picture cannot show a thrust escaping the stone.
- **The band is sampled.** It is assembled from 25 cross-sections of the admissible set across the thrust range, so its edges are a little polygonal where the band is fat. The clearance number is computed differently and is the one to trust.

## Running it

`index.html` is the file to open — one file, no network, nothing to install. It opens from disk, from a static server, or from a sandboxed preview pane.

```sh
python3 -m http.server -d . 8000   # then open http://localhost:8000/
```

### Building and checking

The source lives in `src/`; `index.html` is generated from it and is not hand-written. Everything below runs in the pinned Nix dev shell, which supplies Node, esbuild, Playwright and the browsers — no `npm install`, no `npx playwright install`.

```sh
nix develop --command node tools/build.mjs            # regenerate index.html from src/
nix develop --command bash tools/check.sh             # syntax, 16 statics checks, page freshness
nix develop --command bash tools/check.sh --browser   # + headless browser, goldens, screenshots
nix flake check                                       # everything that needs no browser
```

`BROWSER=firefox` picks Firefox instead of Chromium. The goldens belong to whichever engine painted them — text hinting and canvas antialiasing differ — so they are committed from Chromium, which is what CI runs, and a mismatch says which engine it was seen on.

| Layer | What it proves | Runs on |
| --- | --- | --- |
| `tests/statics.test.mjs` | the equilibrium identities, exact voussoir areas, the classical minimum thickness, the mechanism count, the envelope's containment | Node |
| `tools/browser-check.mjs` | the page paints and is not blank, the printed kilonewtons and millimetres are the ones the arch was solved for, gestures change the picture and cannot break it, five golden frames, three viewports, touch targets | Chromium |
| `tools/check.sh` | all of it, in one command, failing rather than skipping | both |

The statics tests deliberately lean on things outside the solver, because a limit-analysis solver can be self-consistent and wrong: an equilibrium identity recomputed from the voussoir list, an annular sector's area integrated a second way, and the published minimum thickness. That last one caught a real bug — voussoir weights were not clipped to the span, and radial joints swing the end block's sector past the springing line (x = −0.22 m for a 3 m semicircle). Unclipped, the solver reported t/R = 0.0611. Clipped, 0.0538.

## How it works

`src/statics.js` decides whether the arch stands, in about 10 ms, which is what lets the line answer while a finger is still moving. With all loads vertical, writing `S(x)` for the cumulative weight left of `x` and `M(x)` for its moment, the line through the crown at `y0` under a horizontal thrust `H` is

```
y(x) = a + c·x − M(x)/H        slope  y′(x) = c − S(x)/H
```

so every admissible line is an **affine** deformation of one fixed shape, in three unknowns `a, c, t = 1/H`. Every condition worth imposing is linear in those three: staying inside the stone is `intrados ≤ y ≤ extrados`, and not sliding on a joint is the line leaving the joint inside its friction cone (30° for dry stone). A convex feasible set in three unknowns is non-empty exactly when the arch stands, and deciding it at fixed `t` is a polygon clipped by half-planes — exact, deterministic, no solver settings. Convexity buys more than tidiness: the projection onto `t` is a single interval, so its reciprocal is the one thrust range the readout prints.

The page never re-derives a verdict for the picture. `window.keystone` hands the browser tests the same `solved` object the drawing consumed, which is how "the printed clearance is the measured one" is an assertion rather than a hope.
