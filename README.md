<p align="center"><img src="media/frame.png" alt="One frame cut into six diagonal slices: emitters, radiance cascades, light map, the grid of light values the game reads, normals, and the finished pixel-art frame" width="100%"></p>

<h1 align="center">Shadeweaver</h1>

<h3 align="center">A WebGPU engine for top-down action games where light is data your game can read.</h3>

<p align="center">
  <img src="https://img.shields.io/badge/WebGPU-compute-8fd8ff?style=flat-square&labelColor=0b0d14" alt="WebGPU compute">
  <img src="https://img.shields.io/badge/dependencies-0-8fd8ff?style=flat-square&labelColor=0b0d14" alt="Zero dependencies">
  <img src="https://img.shields.io/badge/size-51_KB_compressed-8fd8ff?style=flat-square&labelColor=0b0d14" alt="51 KB compressed">
  <img src="https://img.shields.io/badge/build_step-none-8fd8ff?style=flat-square&labelColor=0b0d14" alt="No build step">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-8fd8ff?style=flat-square&labelColor=0b0d14" alt="MIT license"></a>
</p>

<p align="center"><a href="#quick-start">Quick start</a> &nbsp;·&nbsp; <a href="#made-for-the-feel-of-a-fight">Combat</a> &nbsp;·&nbsp; <a href="#how-a-frame-is-made">How it works</a> &nbsp;·&nbsp; <a href="#what-it-costs">Performance</a> &nbsp;·&nbsp; <a href="docs/API.md">API</a> &nbsp;·&nbsp; <a href="docs/ARCHITECTURE.md">Architecture</a> &nbsp;·&nbsp; <a href="https://github.com/christianivanov/sima">A game made with it</a></p>

The picture above is **one real frame**, cut where each GPU pass leaves it. The light starts as dots on a floor plan, becomes global illumination, and ends up in two places: on the screen and **in the hands of your game**. Only the contrast of the slices was adjusted, so they read well side by side.

## Light is a rule

Most engines light the scene once the rules are done. Here the rules can ask the light.

<p align="center"><img src="media/rule.webp" alt="The sun crosses the sky over a horde. Enemies burn in the open and turn blue when they step into the shade of a wall" width="100%"></p>

Nobody placed a trigger in that scene. The sun moves, the walls throw shade, and one line decides who burns:

```js
if (GFX.sunlit(enemy.x, enemy.z) > 0.6) burn(enemy);
```

Fires work too. `GFX.gauge` hands you a 32×32 grid of real light values, bounces included. Use it for stealth, for monsters that only hunt in the dark, or for safe ground that shrinks as the torches go out.

## Made for the feel of a fight

Anyone who has died to a boss knows the difference between *I was robbed* and *that one was mine*. It lives in a handful of frames, so the engine gives you the pieces to get them right.

<p align="center"><img src="media/duel.webp" alt="A hero rolls through the smash of a brute and answers with a slash. Below, a frame chart: 44 frames of wind-up, 37 of recovery and 22 to turn for the brute, 25 frames of roll that cannot be hit and a slash for the hero, and 4 frames of hit stop" width="100%"></p>

That is [`examples/duel.html`](examples/duel.html), under 150 lines and playable: `WASD`, space to roll, click to slash. The chart is not a drawing, it was logged from the fight above it.

| A good fight needs | What the engine gives you |
|---|---|
| **Honest warnings** | One number drives the arm, the circle that fills on the floor and the damage. They cannot drift apart |
| **Controls that obey** | Enemies wind up, the player does not. The same pose has a version for the hero that starts at once |
| **A window to punish** | Recovery is part of the same gesture, so an opening is something you see, not something you memorise |
| **Blows with weight** | Flash, flinch, sparks along the blow that bounce off walls, a shock wave that bends the picture, and a frame that can stand still while the camera shakes |
| **Order in the chaos** | The ink follows each figure, not its depth. Ten enemies of the same colour on top of each other are still ten enemies |
| **Comfort** | `calm: true` stops the picture from bending, for players who get dizzy |

The whole telegraph fits in three lines:

```js
const wind = clock / 0.75; // 0 to 1, and then the blow lands
brute[6] = 2 - wind;       // the arm goes up
ground.push(x, z, 1.7, 1.7, 0, 1, wind, 0, ...RED, 1); // the floor fills
```

## Why it is different

| | |
|---|---|
| **Real global illumination** | Light bounces off walls and bleeds colour, in real time. Two lights or two hundred, the cascades cost the same |
| **Hordes on old hardware** | 2,000 enemies, each with its own shadow, at 60 fps on a dual-core laptop with integrated graphics |
| **Picture and rules agree** | Fires answer from the same solution that lights the screen, and the sun from the same walls that cast the shade. What looks dark *is* dark |
| **Pixel art that is really 3D** | Meshes, normals and depth underneath. Ink, dithering and one fixed palette on top |
| **It looks after itself** | It measures real GPU time and only lowers quality when the GPU is the problem. If the browser loses the GPU, it rebuilds everything in about a second |
| **Nothing to install** | Plain JavaScript and WGSL. About 2,500 lines you can read in an afternoon |

## How a frame is made

Six stops along one frame, captured live from the real buffers. The bar at the bottom is the GPU time of each pass, to scale. In the fourth stop, every number is the value the game receives for that piece of floor.

<p align="center"><img src="media/passes.webp" alt="An animated tour of one frame: emitters, radiance cascades, light map, the grid of light values the game reads, normals and the final picture, each with its texture format and GPU time" width="100%"></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/frame-graph-dark.svg">
  <img src="media/frame-graph-light.svg" alt="Frame graph with a real capture of each stage. Your game sends lights, walls and figures. Emitters go through the radiance cascades to the light map, which lights the scene. Projected shadows, scene and fog, glow, and ink and palette finish the picture. The light map also returns to the emitters, for endless bounces, and to your game as 32 by 32 light readings" width="100%">
</picture>

The full list of passes, with formats and sizes, is in the [frame graph](docs/ARCHITECTURE.md#frame-graph).

### Radiance cascades in flatland

Many probes with a few short rays. Few probes with many long ones. Solve them from the outside in, and let each level answer for whatever the one below could not reach. A top-down game is close to the ideal case, because the light can be solved in the plane of the floor.

| Cascade | Probe spacing | Rays per probe | Interval (texels) | Steps |
|:-:|:-:|:-:|:-:|:-:|
| 0 | 2 | 4 | 0 – 2 | 3 |
| 1 | 4 | 16 | 2 – 10 | 7 |
| 2 | 8 | 64 | 10 – 42 | 12 |
| 3 | 16 | 256 | 42 – 170 | 16 |

Probes shrink by four while rays grow by four, so every cascade holds exactly 65,536 rays and fits in a single 256×256 compute dispatch. This march is the heart of it:

```wgsl
for (var i = 0; i < n; i++) {
  let q = (pc + d * (t0 + (f32(i) + .5) * st)) / N;
  if (any(q < vec2f(0)) || any(q > vec2f(1))) { break; }
  let e = textureSampleLevel(tA, lin, q, lod); // what burns here, and what blocks
  let a = min(e.a, .999); let tr = pow(1. - a, st);
  rad += T * e.rgb * select(st, (1. - tr) / max(a, 1e-4), a > .004);
  T *= tr * exp(-fk * st);                     // the fog eats some of it
  if (T < .01) { break; }
}
```

<p align="center"><img src="media/fires.png" alt="A square at night lit by green, blue, red and warm lights that bounce and blend on the floor" width="100%"></p>

### The hard parts

| Problem | Answer |
|---|---|
| Reading the GPU back stalls the frame | Nobody waits. A small copy is mapped when it is ready, a few frames later |
| Bounces are expensive | Walls re-emit last frame's light map. That feedback gives endless bounces with no extra pass |
| Probes shimmer when the camera moves | The light map only travels in whole probe steps, so probes stay glued to the world |
| A crowd needs a shadow per figure and per light | Four lights share one texture, one in each colour channel. Each kind of figure is one instanced draw |
| Smooth scrolling makes pixel art crawl | The world moves in whole pixels, and the canvas slides by the fraction that is left |
| A huge map takes seconds to load | Walls are built the first time the camera gets near. A 1024×1024 map is on screen in 32 ms |
| Thousands of bodies pile up | One flow field for everybody, then a spatial hash pushes them apart. No allocations per frame |
| Overlapping shadows turn the floor black | A shadow only removes the share of light its own source gives. The other lights fill it in |
| The game slows down and quality drops for nothing | The governor checks real GPU time first. If the slow one is your game logic, the picture stays as it is |

**[Inside Shadeweaver →](docs/ARCHITECTURE.md)** The frame graph with every format, the maths of the cascades and the shadows, memory budgets and the papers behind it.

## What it costs

Measured on a dual-core Intel i5-7360U from 2017 with integrated graphics, in Chrome, at 669×376 game pixels. Not a gaming computer: this is the floor, not the ceiling.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/horde-dark.svg">
  <img src="media/horde-light.svg" alt="Stacked bars of GPU time per frame. 3.3 ms with no enemies, 4.8 with 250, 6.1 with 500, 8.1 with 1,000 and 10.3 with 2,000. The limit for 60 fps is 16.7" width="100%">
</picture>

The horde has closed in on the hero, so 832 of the 2,000 are on screen at once. Light, fog and ink cost the same with an empty room and with a full one.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/scaling-dark.svg">
  <img src="media/scaling-light.svg" alt="Two charts. The cascades take 1.0 ms with one fire and with 200. Loading a map takes 9 ms at 64 by 64 tiles and 32 ms at 1,024 by 1,024" width="100%">
</picture>

| 2,000 enemies | Time | What it buys |
|---|--:|---|
| Emitters, cascades, light map | 1.1 ms | Global illumination |
| Projected shadows | 2.4 ms | An animated silhouette for every enemy |
| Scene | 5.3 ms | Figures, walls and floor, with normals |
| Fog and particles | 0.8 ms | Air that takes light, and 12,288 sparks |
| Glow, ink, palette | 0.7 ms | The pixel-art look |
| **GPU, whole frame** | **10.3 ms** | **It has to fit in 16.7 for 60 fps** |
| Horde, on the CPU | 4.0 ms | Path finding and separation, at the same time as the GPU |

**Do not trust these numbers, run them.** [Serve the folder](#quick-start) and open:

- [`scaling.html`](scaling.html) repeats every measurement above on your machine in about a minute. It keeps the GPU at full clock and takes the median of three rounds, because integrated chips slow down when idle and then a light frame looks more expensive than it is.
- [`bench.html`](bench.html) runs 17 checks on your real GPU, from "a wall darkens what is behind it" to "a busy processor does not cost image quality", and then lets you play with the horde and the time of day.

## In the box

- **Light:** global illumination, projected shadows, a torch for the hero and a sun with any heading, height and colour.
- **World:** maps up to 1024×1024 tiles, simulated water with reflections, and fog you can light.
- **Life:** path finding and crowds for thousands, skeletons solved in the vertex shader, and particles that bounce off walls.
- **Look:** outlines, world-anchored dithering, glow, and your own palette and materials.
- **Tools:** GPU timings per pass, live views of every buffer and automatic quality.

## Quick start

Clone it next to your page. There is nothing to install or build:

```sh
git clone https://github.com/christianivanov/shadeweaver engine
```

This is a whole program, with a hero who carries a torch, a fire and real bounced light:

```html
<!doctype html>
<style>
  body { margin: 0; overflow: hidden; background: #000 }
  canvas { position: absolute; image-rendering: pixelated }
</style>
<canvas></canvas>
<script src="engine/gpu.js"></script>
<script src="engine/demo.js"></script> <!-- only to borrow its figures and colours -->
<script>
  const SIZE = 64, MID = SIZE / 2; // map side in tiles
  const game = { size: SIZE, zones: DEMO.zones, models: DEMO.models }; // your own go here

  // a round room with a few blocks, and no water
  const walls = Uint8Array.from({ length: SIZE * SIZE }, (_, i) => {
    const x = i % SIZE, z = Math.floor(i / SIZE);
    return +(Math.hypot(x - MID, z - MID) > 12 || (x % 7 === 3 && z % 5 === 1));
  });
  const water = new Uint8Array(SIZE * SIZE * 4);

  (async () => {
    const ok = await GFX.init(document.querySelector('canvas'), game);
    if (!ok) return alert('This browser has no WebGPU.');
    // 3 physical pixels per game pixel
    const fit = () => GFX.resize(innerWidth, innerHeight, devicePixelRatio, 3);
    fit();
    addEventListener('resize', fit);
    GFX.setMap(walls, 0, water);

    requestAnimationFrame(function frame(now) {
      requestAnimationFrame(frame);
      const t = now / 1000, x = MID + 0.5 + Math.sin(t) * 2, z = MID + 0.5;
      GFX.render({
        hero: [x, z],
        figures: [
          { mesh: 0, self: true, data: new Float32Array(DEMO.foe(x, z, 0, t * 6)) },
          { mesh: 1, data: new Float32Array(DEMO.foe(MID + 3, MID - 1, 0, 0)) },
        ],
        lights: new Float32Array([
          ...DEMO.light(x, z, 8, [2.4, 1.6, 0.9]), // the hero's torch always goes first
          ...DEMO.light(MID + 4, MID + 2, 6, [0.3, 0.8, 1.4]),
        ]),
      }, t);
    });
  })();
</script>
```

The same page is in [`examples/hello.html`](examples/hello.html), ready to open, next to the [duel](examples/duel.html). Serve the folder first, because WebGPU needs `https` or `localhost`:

```sh
cd engine && python3 -m http.server 8000   # then open localhost:8000/examples/hello.html
```

## The API in one minute

You describe what there is, with plain arrays. The engine decides how to draw it.

```js
// draw
GFX.setMap(walls, zone, water);          // a grid of 0 floor, 1 wall, 2 column
GFX.render(scene, seconds, options);     // figures, fires, sun, effects
GFX.spawn(burst);                        // particles, and the GPU does the rest

// ask the light
GFX.sunlit(x, z);                        // is this spot in the sun?
GFX.shadowOf(x, z, height);              // where does that shadow land?
GFX.gauge((x, z, side, lux) => {});      // how bright are the fires around here?

// move a crowd
const horde = HORDE(size, walls, 2000);
horde.add(x, z, kind, speed, radius);
horde.step(dt, heroX, heroZ);            // around the walls, without stepping on each other

// stay fast
const auto = GFX.governor();
auto.frame(ms);                          // measures the GPU and picks the quality
```

**[Read the full API →](docs/API.md)** Every field, all 15 poses, 19 floor drawings and 13 light effects, your own shaders and a troubleshooting table.

| To change | Write |
|---|---|
| Colours and mood | `zones` and `palette` in the game object |
| Figures | `models`. [`demo.js`](demo.js) builds three in about 50 lines |
| Floor and walls | `tiles.wgsl`, two functions |
| Decoration | `dress`, called once per map |
| Anything else | The 13 files in [`wgsl/`](wgsl). Each one can be swapped for yours |

## Choices, and what they cost

An engine is a list of things somebody decided not to do. These are the big ones.

| Choice | What it gives up | Why it is worth it |
|---|---|---|
| Solve the light in the floor plane | Light that climbs stairs or passes over a low wall | Full global illumination in 1 ms on a laptop from 2017 |
| Keep the horde on the CPU | The raw numbers of a GPU simulation | The rules can ask who is near, who was hit and who died in the same frame, with no readback |
| Let the light data arrive a few frames late | Values from this exact frame | The GPU never stalls. The sun has no delay, because it is worked out on the CPU |
| Draw few pixels and scale them up | Fine detail | The budget goes to light and shadow, which is where the mood is |
| Plain arrays instead of a scene graph | Editor comforts | Nothing to keep in sync, and your game keeps its own data as it likes |
| WebGPU only | Browsers without it | Compute shaders and timings for each pass, with no second renderer to look after |

## Limits worth knowing

- **One camera:** top-down with a slight tilt. All walls have the same height.
- **Light lives on the floor plane,** in a window of 30 tiles around the camera.
- **No model importer yet.** Meshes are arrays of numbers.
- **No level of detail for figures.** The camera never shows anything far away.
- **Only tested in Chrome on macOS.** Safari, Firefox and phones are still to be checked.

## Made with it

**[Sima](https://github.com/christianivanov/sima)**, a bottomless baroque action RPG in a browser tab. [Play it](https://christianivanov.github.io/sima/). Shadeweaver is the renderer that grew inside it, taken out so other games can use it.

## Licence

[MIT](LICENSE).
