# Shadeweaver API

Everything the engine accepts and everything it gives back. New here? Run the [quick start](../README.md#quick-start) first.

**Contents** · [Conventions](#conventions) · [Life cycle](#life-cycle) · [Game object](#game-object) · [Map](#map) · [Scene](#scene) · [Figures](#figures) · [Lights and sun](#lights-and-sun) · [Ground drawings](#ground-drawings) · [Floating effects](#floating-effects) · [Particles](#particles) · [Shock waves and water](#shock-waves-and-water) · [Reading the light](#reading-the-light) · [Hordes](#hordes) · [Camera](#camera) · [Quality](#quality) · [Debugging](#debugging) · [Custom shaders](#custom-shaders) · [Troubleshooting](#troubleshooting)

## Conventions

- **Units:** one unit is one map tile. `x` goes right, `z` goes down the screen, `y` goes up. Walls are 1.95 tall.
- **Time** is in seconds and **angles** in radians. A figure with heading 0 looks towards `+z`, at the camera. Heading grows towards `+x`, so to face a direction use `Math.atan2(dx, dz)`.
- **Colours** are linear and may go above 1. `[1.2, 0.8, 0.45]` is a warm torch.
- **Lists** are flat `Float32Array`s. The engine copies what it needs during the call, so you can reuse the same buffers every frame.
- `gpu.js`, `horde.js` and `demo.js` are classic scripts that define the globals `GFX`, `HORDE` and `DEMO`. `gpu.js` finds its shaders next to itself.

## Life cycle

```js
const device = await GFX.init(canvas, game); // false if there is no WebGPU
GFX.resize(cssWidth, cssHeight, devicePixelRatio, pixelSize);
GFX.setMap(walls, zone, water);
GFX.render(scene, seconds, options); // once per frame
```

| Call | Notes |
|---|---|
| `init(canvas, game)` | Compiles every pipeline before it resolves, so the first frame does not stutter. Call it again to start over with another game or map size |
| `resize(w, h, dpr, n)` | `n` is how many physical pixels one game pixel takes. Call it again whenever the window changes |
| `setMap(walls, zone, water)` | Call it again for every new level. Walls are built as the camera reaches them |
| `render(scene, t, options)` | Does nothing until there is a map, or while the GPU is recovering |

`resize` also sets the CSS size and transform of the canvas. Put the canvas inside an element with `position: relative; overflow: hidden`, and give it `position: absolute; image-rendering: pixelated`.

### If the browser loses the GPU

The engine rebuilds the device, the map, the size and the quality by itself.

```js
if (GFX.down) return;       // true while rebuilding: hold the game still
GFX.onlost = (info) => {};  // it gave up, or it failed three times in a minute: ask for a reload
```

If you create your own GPU resources with `GFX.dev`, create them again when `GFX.dev` changes.

## Game object

What makes a game look like itself. It goes to `GFX.init`.

| Field | Required | What it is |
|---|:-:|---|
| `zones` | ✓ | One colour mood per kind of place, see below |
| `models()` | ✓ | Returns one mesh per entry, see [Meshes](#meshes) |
| `size` | | Map side in tiles: a power of two from 32 to 1024. Default 64 |
| `view` | | How many tiles of height the camera shows. Default 9.8, and never more than 28 tiles of width |
| `palette()` | | `Uint8Array` of 1024×32 RGBA. Default: twelve steps per channel |
| `dress({ at, zone, water, N })` | | Decoration, called on every `setMap`, see [Decoration](#decoration) |
| `warm` | | `Set` of mesh indices whose glow fades with `snuff` and `dark` |
| `wgsl` | | URLs of your own shaders, see [Custom shaders](#custom-shaders) |

### Zones

| Field | What it does |
|---|---|
| `amb` | Light that is there even in the dark. Keep it low, around `0.01` |
| `rim` | Colour of the edge light on figures |
| `fog` | Colour of the air |
| `grade` | Multiplies the final picture |
| `shade` | Tint of the dark tones. Above 1 in blue gives cold shadows |
| `bounce` | How much light walls give back, per channel. This is what colours the bounces |
| `rough` | How uneven the walls are, from 0 |
| `air` | `[rise, sway]` of the motes. Default `[0.1, 0.5]` |
| `dry` | `true` skips the water simulation and the reflection |

### Palette

A 32×32×32 colour cube laid out as 32 tiles in a row. The engine looks up every final pixel here, so the whole game stays inside your palette.

```js
// for colour r, g, b (0–31 each), write RGBA at:
const i = (g * 1024 + b * 32 + r) * 4;
```

### Meshes

A mesh is a flat array with **15 numbers per vertex**, as a triangle list:

| Numbers | What they are |
|---|---|
| 0–2 | Position, with the feet at `y = 0` |
| 3–5 | Normal |
| 6–9 | `r, g, b` and own glow |
| 10–11 | Bone, and cloth: 1 takes the colour of the instance, 0 keeps its own |
| 12–14 | Pivot of the bone |

It also needs a property `j` with **4 numbers per vertex**: the elbow or knee as `x, y, z`, then the hip height in hundredths (whole part) plus how much this vertex bends (fraction, up to 0.98). `DEMO.models` builds complete figures this way in about 50 lines and is the best starting point.

| Bone | Moves like |
|:-:|---|
| 0 | Body |
| 1, 2 | Legs |
| 3, 4 | Arms. 4 is the weapon arm |
| 5 | Jaw |
| 6 | Cape |
| 7 | Head |
| 8 | One of many legs, for crawlers |
| 9 | Something that orbits |
| 10 | Something that pulses |
| 11 | Skirt or robe, pushed by the thighs |

### Decoration

`dress` receives `at(x, z)` (the wall value of a tile), the zone, the water and the map side `N`. It returns any of these:

| List | Format |
|---|---|
| `props` | `[{ mesh, data, cast, scene, mirror }]`. Like `figures`, but with **16 numbers** per instance: they never walk |
| `lights` | 8 numbers each, like `scene.lights`. They flicker by themselves and obey `snuff` and `dark` |
| `slabs` | 12 numbers each, like `scene.ground` |
| `beams` | 16 numbers each, like `scene.air` |

## Map

```js
GFX.setMap(walls, zone, water);
```

- `walls`: `Uint8Array` of `size × size`, row by row. `0` floor, `1` wall, `2` column. A column blocks part of the light and draws nothing, so place a mesh there with `dress`.
- `water`: `Uint8Array` of `(2 × size) × (2 × size)`, from 0 (dry) to 255 (deep). It is always required, full of zeros if there is none.

## Scene

The first argument of `render`. Only `hero` is required.

| Field | Format | What it is |
|---|---|---|
| `hero` | `[x, z]` | Who carries the torch. Motes and water follow this point |
| `at` | `[x, z]` | What the camera looks at. Default: `hero` |
| `figures` | list of objects | [Everything with a mesh](#figures) |
| `lights`, `carried` | 8 numbers each | [Fires](#lights-and-sun), and how many of them the hero carries |
| `sun` | object | [Daylight](#lights-and-sun). Leave it out for night |
| `ground` | 12 numbers each | [Drawn on the floor](#ground-drawings) |
| `air` | 16 numbers each | [Floating effects](#floating-effects) |
| `waves` | 6 numbers each | [Shock waves](#shock-waves-and-water) |
| `dark` | 0–1 | Blacks out the decoration and dims the room |
| `snuff` | 0–1 | Puts out the lights of the decoration only |
| `hurt`, `low` | 0–1 | Red edges: a blow just taken, and little life left |
| `gray` | 0–1 | Takes the colour away |
| `tide` | `[x, z, radius, inside]` | A circle where light is turned inside out. Inside it, shadows glow and lamps give darkness |

Options, the third argument. All of them are optional.

| Option | Default | What it is |
|---|:-:|---|
| `dt` | 0.016 | Seconds since the last frame, up to 0.05 |
| `zoom` | 1 | Above 1 shows more world |
| `shake` | 0 | Camera shake, in tiles |
| `fade` | 1 | 0 is black |
| `tier` | 0 | Quality, from 0 (everything) to 4. See [Quality](#quality) |
| `bri` | 1.05 | Brightness |
| `calm` | false | Shock waves stop bending the picture, for players who get dizzy |

## Figures

```js
figures: [{ mesh: 3, data: new Float32Array(20 * count), cast: true, self: false }];
```

| Field | Default | What it is |
|---|:-:|---|
| `mesh` | | Index in `models()` |
| `data` | | 20 numbers per instance. Off-screen ones are skipped for you |
| `cast` | `true` | Throws a shadow |
| `self` | `false` | Carries the torch, so the torch gives it no shadow |
| `scene`, `mirror` | `true` | Visible in the room, and in the water |

### One instance

| # | Name | What it does |
|:-:|---|---|
| 0–2 | `x, y, z` | Where it stands |
| 3 | scale | 1 is the size of the mesh. 0 hides it |
| 4 | heading | `Math.atan2(dx, dz)` |
| 5 | step phase | Advance it with the distance walked, about 5 per tile |
| 6 | gesture | Time of the current pose, see below |
| 7 | flash | 1 is a white hit flash |
| 8–10 | `r, g, b` | Dyes whatever is cloth |
| 11 | aura | Glows from inside and on the edges, in the colour of the instance |
| 12 | frost | 0–1 covers it in ice. 2 turns it into living shadow, with no shadow of its own |
| 13 | dissolve | 0–1 burns it away. Above 0.35 it stops throwing a shadow |
| 14 | tilt | Falls forwards or backwards |
| 15 | pose | Which gesture, see below |
| 16 | stride | 0 still, 1 running |
| 17 | leg heading | Turns the legs relative to the body, to walk sideways |
| 18 | lean | Leans into a turn |
| 19 | flinch | Recoils from a blow |

### Poses

The pose is computed in the vertex shader, so a thousand different ones cost the same as one. For most of them the **gesture** runs from 2 to 1 while winding up and from 1 to 0 while striking and recovering. At 0 the figure just walks.

| Pose | Gesture | Pose | Gesture |
|:-:|---|:-:|---|
| 0 | Claw | 8 | Slash |
| 1 | Overhead smash | 9 | Backhand |
| 2 | Sweep | 10 | Bow |
| 3 | Two-handed spell | 11 | One-handed spell |
| 4 | Leap | 12 | Death, from 0 to 1 |
| 5 | Roar | 13 | Roll, from 1 to 0 |
| 6 | Rise from the ground | 14 | Spin, held above 0 |
| 7 | On its knees, 0 to 1 | | |

Add 20 for the player's character: it enters the gesture at once, because a player should never wait for their own wind-up.

## Lights and sun

```js
lights: new Float32Array([
  x, z, radius, 0, r, g, b, 0,   // the torch
  x, z, radius, 0, r, g, b, 0,   // any number of fires
]);
```

The first `carried` lights (1 by default) belong to the hero and are solved one by one. All the others go through the radiance cascades, so **their number does not change the cost of the cascades**. If the hero carries nothing, pass `carried: 0`.

The brightest fires on screen also throw projected shadows: one in normal quality and three in ultra. `GFX.foci` lists them, and `k` goes from 0 to 1 as each one fades in.

```js
sun: {
  from: Math.PI * 1.5,        // where it is in the sky, as an angle on the floor plane
  long: 2,                    // shadow length per unit of height: 0.3 at noon, 5 at sunset, 6 at most
  color: [1.15, 1.08, 0.92],
  sky: [0.07, 0.09, 0.12],    // light that also reaches the shade. Optional
}
```

`DEMO.sunAt(d)` returns a whole day as `d` goes from 0 to 1.

## Ground drawings

Flat and lit by the room. 12 numbers each:

`x, z, half width, half depth` · `rotation, kind, t, extra` · `r, g, b, a`

| Kind | Drawing | `t` |
|:-:|---|---|
| 0 | Soft contact shadow | |
| 1 | Strike warning that fills up | 0–1 |
| 2 | Shock wave. `a` is the element: 0 arcane, 1 fire, 2 ice, 3 lightning | 0–1 |
| 3 | Puddle that reflects the lights around it | |
| 4 | Burnt ground with embers | Cools as it grows |
| 5 | Frost | |
| 6 | Crack | |
| 7 | Swirling portal | |
| 8 | Burning floor | |
| 9 | Slash. The sign of `a` is the side it comes from | 0–1 |
| 10 | Summoning circle with a star | |
| 11 | Dashed aura ring | |
| 13 | Arrows along a path | Moves them |
| 14 | Tombstone. `r` picks the variant | |
| 15 | Light that falls through stained glass | |
| 16 | Carpet | |
| 17 | Marble medallion. `r` picks the variant | |
| 18 | The floor cracks open, glowing | 0–1 |
| 19 | Drop of wax | Seconds since it fell |
| 32 and up | Yours. They call `drawing` in your [`marks.wgsl`](#custom-shaders), which also receives `extra` | You decide |

## Floating effects

Sprites made of light. 16 numbers each:

`x, y, z, size` · `dx, dy, dz, kind` · `r, g, b, a` · `t, 0, 0, 0`

| Kind | Effect | Uses `d` |
|:-:|---|:-:|
| 0 | Round glow | |
| 1 | Streak, brighter at the tip | ✓ |
| 2 | Lightning bolt | ✓ |
| 3 | Smoke, lit by the room | |
| 4 | Flame. `t` is its seed | |
| 5 | Spinning shard. `t` is its angle | |
| 6 | Beam | ✓ |
| 8 | Standing portal | |
| 9 | Shield bubble | |
| 10 | Dust mote | |
| 11 | Stained-glass window | |
| 12 | Shaft of light | ✓ |
| 13 | Halo with fifteen rays. `a` is how many are lit | |

`d` is the vector from the start to the end of the effect.

## Particles

```js
GFX.spawn([
  x, y, z, count,
  r, g, b, speed,
  kind, size, life, 0,
  dirX, dirY, dirZ, cone,   // cone: 0 bursts in every direction, 1 is a jet along dir
]);
```

Send several bursts in one array, up to 256 per frame. From then on they live on the GPU: they fall, bounce off walls and get pushed by shock waves. The kinds are 0, 1, 3, 4 and 5 from the table above. Glow, smoke and flame float, and the others fall.

There is room for 12,288 particles in normal quality, 32,768 in ultra and 4,096 with few. Sparks and shards are multiplied for you according to the quality.

## Shock waves and water

`scene.waves` takes up to 8 waves of 6 numbers: `x, z, radius, progress 0–1, strength, element`. They bend the picture, push particles and motes, and move the water. To see the ring itself, add a ground drawing of kind 2.

```js
GFX.stir([x, z, radius, strength]); // footsteps and drips, up to 64 per frame
```

## Reading the light

This is what the engine is for.

```js
GFX.sunlit(x, z);           // 1 in the sun, 0 in a wall's shade, 0.5 behind a column. 0 at night
GFX.shadowOf(x, z, height); // [x, z] where the shadow of a point at that height lands
GFX.sunAt(sun);             // sets the sun for those two before drawing. render does it too
```

Both answer at once, on the CPU, with the same maths that paints the picture. They know about walls and columns, not about the shade of other figures.

```js
const light = new Float32Array(32 * 32);
let ox = 0, oz = 0, span = 30;
GFX.gauge((x, z, side, lux) => {
  (ox = x), (oz = z), (span = side);
  light.set(lux); // copy it: the array is only valid inside this function
});

// brightness of the fires at any point near the camera
function brightness(x, z) {
  const i = Math.floor(((x - ox) / span) * 32), j = Math.floor(((z - oz) / span) * 32);
  return i < 0 || j < 0 || i > 31 || j > 31 ? 0 : light[j * 32 + i];
}
```

- A new reading comes about every five frames, a few frames late. It never makes the GPU wait.
- It covers a window of 30×30 tiles around the camera.
- It includes walls, colours and bounces. It does **not** include what the hero carries, nor the sun.
- `GFX.gauge(null)` turns it off.

## Hordes

`horde.js` knows nothing about the renderer, so it also runs inside a worker.

```js
const horde = HORDE(size, walls, max); // max is 4096 by default
```

| Member | What it does |
|---|---|
| `add(x, z, kind, speed, radius)` | Returns its index, or -1 if it does not fit there. Defaults: kind 0, speed 1.6, radius 0.3 |
| `step(dt, x, z)` | Everybody walks towards that point, around walls and without stepping on each other |
| `kill(i)` | Removes one. The last body takes its slot, so walk the list backwards |
| `write(kind, buffer, [r, g, b], scale)` | Fills your buffer with instances and returns the used part, ready for `figures` |
| `n`, `X`, `Z` | How many there are, and where |
| `VX`, `VZ`, `S`, `R`, `A`, `K` | Velocity, pace, radius, heading and kind of each one. Write on `VX` and `VZ` to knock a body back |
| `dist` | Steps to the target from each tile. 65535 is unreachable |
| `solid(x, z)` | Is there a wall? |

`step` allocates nothing. The distance field is rebuilt only when the target changes tile.

Burn whoever stands in the sun:

```js
for (let i = horde.n - 1; i >= 0; i--) if (GFX.sunlit(horde.X[i], horde.Z[i]) > 0.6) horde.kill(i);
```

## Camera

| Member | What it does |
|---|---|
| `project(x, y, z)` | World to screen: `[u, v]` from 0 to 1. For health bars and floating text |
| `unproject(u, v)` | Screen to floor: `[x, z]`. For aiming with the mouse |
| `view` | `{ w, h }` of what the camera shows, in tiles |
| `size` | `[width, height]` in game pixels |

```js
addEventListener('pointermove', (e) => {
  const [x, z] = GFX.unproject(e.clientX / innerWidth, e.clientY / innerHeight);
});
```

## Quality

```js
const auto = GFX.governor();
let last = performance.now();
requestAnimationFrame(function frame(now) {
  requestAnimationFrame(frame);
  auto.frame(now - last); // true when the tier changes
  last = now;
  GFX.render(scene, now / 1000, { tier: auto.tier });
});
```

| Tier | What it lets go |
|:-:|---|
| 0 | Nothing |
| 1 | Shadows of the fires. The reflection is drawn every other frame |
| 2 | The reflection, part of the fog, and the cascades run every other frame |
| 3 | All projected shadows |
| 4 | Nothing more by itself: lower the resolution here, with a bigger `n` in `resize` |

The governor only lowers quality when **the GPU** is the slow one. If your game logic is what takes long, uglier graphics would not help. It climbs back when there is room, and waits longer each time a climb fails.

- `governor(top)` stops at tier `top`. `auto.set(tier)` forces one.
- `GFX.tune(ultra, few)`: `ultra` doubles the light resolution and adds a cascade, `few` cuts particles to a third. It recreates buffers, so call it from a menu and not every frame.

## Debugging

| Member | What it gives |
|---|---|
| `debug(n)` | Shows a buffer: 1 emitters, 2 and 3 cascades, 4 light map, 5 normals, 6 reflection, 7 raw scene, 8 glow, 9 projected shadows. 0 goes back to the game. With no number it moves to the next one |
| `profile(true)`, `prof` | GPU milliseconds of each pass |
| `gpuMs` | GPU milliseconds of a whole frame, always on. 0 if the browser does not allow timing |
| `errors` | Every error WebGPU has reported, without repeats |
| `info` | Resolution, particle count, and whether the GPU can be timed |
| `dev` | The `GPUDevice`, for your own passes |

Pass names in `prof`: `sim`, `water`, `emitters`, `emit`, `cascades`, `readback`, `light`, `share`, `shadows`, `reflection`, `scene`, `air`, `down0`, `down`, `up` and `comp`. The [frame graph](ARCHITECTURE.md#frame-graph) says what each one does.

## Custom shaders

Three files hold the look and nothing else. Point `game.wgsl` at your own versions:

```js
wgsl: { tiles: 'my/tiles.wgsl', dress: 'my/dress.wgsl', marks: 'my/marks.wgsl' }
```

| File | Must define |
|---|---|
| [`tiles`](../wgsl/tiles.wgsl) | `floorTile`, `wallTile`: material of the floor and the walls. They run once per zone and are baked at the exact pixel density |
| [`dress`](../wgsl/dress.wgsl) | `trim`, `order`, `inlay`, `vault`, `damp`, `ember`, `emberWall`, `waterTint`: trims, tints and embers. `waterSheen` is optional: how strong the streaks of light on the water are, 1 by default |
| [`marks`](../wgsl/marks.wgsl) | `glass`, `mote`, `drawing`: the stained glass, the motes in the air and your own floor drawings |

Copy the default file and change one function at a time. This is a whole floor material:

```wgsl
// u: position inside the tile pattern · B: zone · n, n2: noise
fn floorTile(u: vec2f, B: i32, n: f32, n2: f32) -> Tile {
  let q = brick(u, vec2f(4, 4), 0.);                       // x: distance to the joint, y: random per brick
  return Tile(ss(0., .025, q.x) * .4 + n * .12,            // height, for the normals
              0.,                                          // own glow
              vec3f(.20, .25, .36) * (.8 + .3 * q.y));     // colour
}
```

Any other file in [`wgsl/`](../wgsl) can be replaced the same way.

## Troubleshooting

| What you see | Why |
|---|---|
| `init` returns `false` | No WebGPU. Check that the page is on `https` or `localhost` |
| A black screen | `setMap` has not been called, the camera is inside a wall, or the scene has no light |
| `there is no zone…` | The second argument of `setMap` is not an index of `game.zones` |
| A figure does not move its legs | `stride` (16) is 0, or the step phase (5) never changes |
| The canvas is larger than the screen | On purpose: one spare pixel per side for smooth scrolling. Clip it with its container |
| `gauge` never answers | It needs frames being drawn, and works only near the camera |
| `gpuMs` is always 0 | The browser does not allow timing the GPU. The governor then looks at the frame time alone |
| It slows down after some minutes | Many laptops lower their clock when hot. Let it cool before comparing numbers |
