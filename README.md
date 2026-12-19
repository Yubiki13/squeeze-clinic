# Squeeze Clinic: Extractor Edition

A variant of Squeeze Clinic where you pop every pimple with a steel comedone
extractor instead of click-and-hold: zoom in close, centre the loop over the pimple,
pick the right loop size, and hold still while you push.

---

# Squeeze Clinic — 3D pimple popping simulator

A browser game built with Three.js (WebGL). Inspect a scanned 3D head, find every
blemish, squeeze it out, collect the goods in a sample jar, pour it into a glass —
and watch Dale drink it.

## Run

```bash
./run.sh            # serves on http://127.0.0.1:8141 and opens your browser
```

Any static file server works (ES modules + import map, no build step). It must be
served over http — opening `index.html` from disk won't load the modules.

## Controls

| Input | Action |
|---|---|
| Left-drag | Rotate around the head |
| Scroll | Zoom (toward the cursor) |
| Right-drag / Shift-drag | Pan |
| Zoom in, centre the loop, press & hold | Push the extractor in until the pimple pops (moving > 30 px slips) |
| 1 / 2 / Q | Small loop / large loop / swap |
| H | Scan: highlights the remaining pimples (18 s cooldown) |
| Esc | Pause |
| Hold mouse / Space | Pour (step 2) |

`?seed=123` picks the face shown on the menu; `?debug` exposes `window.game`.

## How it works

- **Head** — Lee Perry-Smith head scan, Loop-subdivided once, with a custom skin
  shader (`src/face/skinMaterial.js`): procedural pores and skin lines at close range,
  sheen and a subsurface "terminator glow".
- **Pimples** — generated per seed (`src/face/pimples.js`): blackheads, whiteheads,
  pustules, cysts and clusters, placed by facial region on visible skin only. Each one
  is shaded per-fragment in object space and gets a finely tessellated skin patch
  conformed to the scan with a BVH (`src/face/patches.js`), so it has real relief,
  squeeze dimples and a crater after popping.
- **Popping** (`src/face/popping.js`, `src/fx/goo.js`) — every pimple has its own pop
  style (squirt, spray, worm, ooze, waxy plug, grain, multi-stage cyst) and random
  parameters. Droplets fly with gravity, stick to and slide on the skin, extruded worms
  are verlet ropes with skin collision; everything then flies into the jar.
- **Pouring** (`src/scenes/PourScene.js`, `glassware.js`) — transmission glass with real
  wall thickness; the liquid keeps a level, sloshing surface by clipping the cavity
  with a plane solved from the remaining volume. Flow over the lip follows a weir law;
  the stream is a variable-radius tube plus metaballs at the lip.
- **Drinking** (`src/scenes/DrinkScene.js`, `Drinker.js`, `hand.js`) — Dale is an
  ARKit 52-blendshape face rig with shader-painted hair, brows and stubble, a posable
  rigged hand driven by a grip frame, and two-bone IK arms.
- **Audio** — all synthesised with WebAudio (`src/core/audio.js`).

## Credits

- Head scan "Infinite" by Lee Perry-Smith / Infinite-Realities — CC BY 3.0
  (via the three.js examples).
- Face rig `facecap.glb` — Face Cap by Bannaflak (via the three.js examples).
- Hand model — WebXR Input Profiles `generic-hand` (MIT).
- Wood textures — three.js examples.
- three.js (MIT), three-mesh-bvh (MIT), three-subdivide (MIT).
