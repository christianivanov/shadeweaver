# Inside Shadeweaver

How one frame is built, which formats it uses, and why each decision was made. Everything here can be checked in the source: [`gpu.js`](../gpu.js) owns the frame, and [`wgsl/`](../wgsl) holds the shaders.

**Contents** · [Frame graph](#frame-graph) · [Global illumination](#global-illumination) · [Shadows that only remove their own light](#shadows-that-only-remove-their-own-light) · [Light as game data](#light-as-game-data) · [Figures](#figures) · [Crowds](#crowds) · [Pixel stability](#pixel-stability) · [Automatic quality](#automatic-quality) · [Losing the GPU](#losing-the-gpu) · [Budgets](#budgets) · [References](#references)

## Frame graph

One command encoder and one submit per frame, in this order. `W×H` is the game resolution, not the one of your screen.

| # | Pass | Kind | Writes | Notes |
|--:|---|---|---|---|
| 1 | `sim` | compute | storage buffer | Spawns and moves 12,288 particles, 64 bytes each |
| 2 | `water` | compute | `rgba16float` 256² | Wave equation, 8 cells per tile, fixed 60 Hz steps |
| 3 | `emitters` | compute + raster | `rgba16float` 256², 6 mips | Walls re-emit last frame's light, then the fires on top |
| 4 | `cascades` | 4 × compute | 2 × `rgba16float` 256² | Solved from the outside in, two textures in turns |
| 5 | `readback` | compute | 32×32 `f32` | One frame out of five, copied to a mappable buffer |
| 6 | `light` | raster, 2 targets | 2 × `rgba16float` 192² | Light and its mean direction. Torch and sun are added here |
| 7 | `share` | raster | `rgba8unorm` 192² | How much of the light at each point comes from each shadowed source |
| 8 | `shadows` | raster | `rgba8unorm` 1024² | Up to four lights, one per colour channel |
| 9 | `reflection` | raster | `rgba16float` W×H | Only the rectangle of the screen that has water |
| 10 | `scene` | raster, 2 targets | `rgba16float` + `rgba8unorm` W×H | Walls, figures, then the floor: front to back |
| 11 | `air` | raster | over the scene | Ray-marched fog, sprites and particles. Depth is read-only |
| 12 | `down`, `up` | raster | 5 mips, `rgba16float` | Glow |
| 13 | `comp` | raster | canvas | Ink, waves, grading, dither and palette |

There are no render bundles, no indirect draws and no async compute tricks. The gain comes from doing less: culling on the CPU, one instanced draw per kind of figure, and light that never depends on the number of lights.

## Global illumination

Radiance cascades rest on one observation: **near a light you need many positions and few directions, and far from it, few positions and many directions**. So instead of one dense grid of probes there are four, and each one only looks at its own ring of distance.

For cascade $i$, measured in texels of the 256² light window:

$$\text{spacing}_i = 2^{\,i+1} \qquad \text{rays}_i = 4^{\,i+1} \qquad \text{start}_i = \tfrac{2}{3}\,(4^i - 1) \qquad \text{length}_i = 2 \cdot 4^i$$

Probes shrink by four while rays grow by four, so **every cascade holds exactly 65,536 rays** and fits in the same texture. The frame traces 262,144 rays with at most 2.5 million texture reads, whatever is in the scene.

Each ray gathers light $L$ and transparency $T$ along its interval. Then it merges with the cascade above, averaging the four rays that open inside its cone, at the four probes around it:

$$L_i = L_i^{\text{near}} + T_i \sum_{p=1}^{4} w_p \cdot \tfrac{1}{4} \sum_{r=1}^{4} L_{i+1}(p, r)$$

Some details that matter in practice:

- **Marching, not SDF.** The march reads a prefiltered mip whose texel matches the step, so a 128-texel interval needs only 16 steps and soft occluders work for free.
- **Endless bounces.** In pass 3 every wall texel samples last frame's light map just outside its four faces and re-emits it, tinted by the zone. One extra read per face turns a single bounce into a converging series.
- **Direction comes along.** Cascade 0 has four rays per probe. Their weighted mean gives a light direction per texel, and that is what shades the normals. It is a cheap first-order approximation: no spherical harmonics, no G-buffer lighting pass.
- **No shimmer.** The light window moves in steps of 1.875 tiles, exactly the 16 texels between probes of the coarsest cascade. All the probes stay glued to the world while the camera glides.

## Shadows that only remove their own light

The cascades already know the walls, but not the figures. Each important light flattens the animated meshes onto the floor, from its own height, into one channel of a single 1024² texture. The blend mode is `max` and the write mask picks the channel.

The usual mistake is to darken the floor by a constant, which also kills the light that arrives from everywhere else. Here pass 7 stores the **share** $s_k$ of the light at each point that source $k$ provides, and its shadow can take away only that:

$$L'(x) = L(x)\,\Big(1 - 0.86 \sum_{k=0}^{3} s_k(x)\, o_k(x)\Big)$$

Two fires side by side fill each other's shadows, and a shadow vanishes by itself where its light stops mattering.

The map does not store 0 or 1, but **how high the blocker is**: 1 at the feet, 0.25 at the head. A first look with five samples recovers that height and sets the radius of an eight-sample spiral. The shadow is crisp where the foot touches the floor and dissolves towards the head.

## Light as game data

```mermaid
sequenceDiagram
  participant Game
  participant CPU as Shadeweaver, CPU
  participant GPU
  Game->>CPU: render(scene)
  CPU->>GPU: cascades + 32×32 reduction + copy
  Note over GPU: a few frames go by, nobody waits
  GPU-->>CPU: mapAsync resolves
  CPU->>Game: gauge(x, z, side, lux)
  Note over Game: stealth, burning, hunting
```

- **Fires** come from the real solution. Each of the 32×32 cells averages sixteen rays from cascade 0. If the previous copy has not landed yet, the next one is skipped, so there is never a queue.
- **Sun** is answered by the CPU at once. `sunlit` walks the wall grid towards the sun for as long as a wall can throw shade: height × shadow length. The shader makes the same walk, so rule and picture agree to the tile.
- **A map change** tags the readings in flight, and the old ones are dropped.

## Figures

A figure is **20 floats**: position, heading, gesture, colour, effects and gait. That is 80 bytes per enemy and frame, and there are no bone matrices to upload.

The skeleton lives in the vertex shader ([`pose.wgsl`](../wgsl/pose.wgsl)). Each vertex carries its bone, its pivot and the position of its elbow or knee. Fifteen gestures are written as curves over hips, knees, shoulders and elbows, and added on top of a procedural walk whose body drops by exactly what the legs bend, so that one foot is always on the floor.

Since the shadow pass runs the same function, shadows raise their arms too.

## Crowds

[`horde.js`](../horde.js) is a structure of typed arrays, with no allocations after start-up:

1. **Flow field.** A breadth-first flood from the hero fills the distance of every tile. It is rebuilt only when the hero changes tile, and it is shared by everybody.
2. **Steering.** With a clear path, bodies walk straight. When the path is longer than the straight line, they go down the gradient of the field.
3. **Spatial hash.** One linked list per tile, rebuilt twice per step. Each body only looks at its nine neighbouring tiles.
4. **Relaxation.** Two passes push apart whatever still overlaps, half each, without ever pushing anyone into a wall.

## Pixel stability

Pixel art falls apart as soon as something slides by half a pixel. Four things prevent it:

- The camera snaps to whole game pixels, and **the canvas moves by the remainder** with a CSS transform. Scrolling stays smooth and pixels stay still.
- The dither matrix is anchored to the world, so the dots travel with the floor and not with the screen.
- Floor and wall materials are baked at the exact density of the screen: one texel, one pixel.
- The shadow map moves texel by texel.

The ink outline does not come from a depth filter. Every figure writes its own identity to the second target, and the edge is where the identity changes. Two enemies of the same colour that overlap still get a line between them.

## Automatic quality

Most governors look at the frame time, see 30 fps and cut the resolution. If the culprit was the game logic, the player gets an uglier picture at the same 30 fps.

Shadeweaver times one frame out of seven on the GPU, from the first pass to the last, and decides with both clocks:

| Rule | Value |
|---|---|
| Window | 50 frames. It uses the time that two out of three stay under, so a loading hiccup does not count |
| Goes down | Two windows in a row above 21 ms (18.2 for the first step) **and** the GPU above 10 ms |
| Goes up | Ten good windows in a row |
| Anti-oscillation | If a climb fails, the next one waits three times longer |

## Losing the GPU

Laptops sleep and drivers restart. When `device.lost` fires, the engine requests a new device, recompiles from shaders already in memory and replays the last `tune`, `resize` and `setMap`. It tries six times with growing waits, and gives up if the GPU falls three times in a minute. Tested by killing the GPU process of the browser: the picture was back in about 0.8 seconds.

## Budgets

| | |
|---|---|
| GPU memory at 669×376 | About 18 MB, and 4 of them are the shadow map |
| Vertex | 60 bytes, plus 16 for the joint |
| Wall vertex | 16 bytes: position and a packed normal |
| Figure instance | 80 bytes |
| Traffic per frame | 80 bytes per **visible** figure, plus the lists of lights and effects |
| Walls | Chunks of 16×16 tiles, built when the camera first reaches them. Faces buried more than two tiles deep are never made |
| Camera | 11.5° field of view, pitched 54°. Almost orthographic, with just enough perspective to feel the height |

## References

Ideas this engine stands on:

- Alexander Sannikov, [Radiance Cascades](https://github.com/Raikiri/RadianceCascadesPaper). The light.
- Randima Fernando, [Percentage-Closer Soft Shadows](https://developer.download.nvidia.com/shaderlibrary/docs/shadow_PCSS.pdf). Find the blocker first, then choose the blur.
- Robert Bridson, Jim Hourihan and Marcus Nordenstam, [Curl-Noise for Procedural Fluid Flow](https://www.cs.ubc.ca/~rbridson/docs/bridson-siggraph2007-curlnoise.pdf). How sparks and smoke swirl.
- Mark Jarzynski and Marc Olano, [Hash Functions for GPU Rendering](https://jcgt.org/published/0009/03/02/). The random numbers of the particles.
- Krzysztof Narkowicz, [ACES Filmic Tone Mapping Curve](https://knarkowicz.wordpress.com/2016/01/06/aces-filmic-tone-mapping-curve/). The highlights.
- The [WebGPU](https://www.w3.org/TR/webgpu/) specification.
