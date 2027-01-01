// The smallest complete game description, with nothing from any real game: it is both a test and a template to start from.
'use strict';
const DEMO = (() => {
  // ── meshes: 15 numbers per vertex — position, normal, colour and own glow, bone and cloth, pivot of the bone
  // bones: 0 body · 1 and 2 legs · 3 and 4 arms · 7 head. The instance colour dyes whatever has cloth = 1
  function build(parts) {
    const v = [],
      j = [];
    let hip = 0;
    for (const p of parts) if (p.bone === 1) hip = p.pivot[1];
    for (const { at, size, color, glow = 0, bone = 0, cloth = 1, pivot = [0, 0, 0], sides = 6, top = 1 } of parts) {
      const [X, Y, Z] = at,
        [w, h, d] = size,
        ring = (k, y, s) => {
          const a = (k / sides) * Math.PI * 2;
          return [X + Math.sin(a) * w * s, Y + y * h, Z + Math.cos(a) * d * s];
        },
        put = (q, n) => {
          v.push(...q, ...n, ...color, glow, bone, cloth, ...pivot);
          // joint at half height and, in the fourth number, hip in hundredths plus weight: how much this vertex bends
          const k = bone ? Math.min(0.98, Math.max(0, (pivot[1] - q[1]) / (h * 2)) * 0.98) : 0.98;
          j.push(pivot[0], pivot[1] - h, pivot[2], Math.round(hip * 100) + k);
        };
      for (let k = 0; k < sides; k++) {
        const a = ((k + 0.5) / sides) * Math.PI * 2,
          n = [Math.sin(a), (1 - top) * 0.5, Math.cos(a)],
          [A, B, C, D] = [ring(k, -1, 1), ring(k + 1, -1, 1), ring(k + 1, 1, top), ring(k, 1, top)];
        for (const q of [A, B, C, A, C, D]) put(q, n);
        for (const q of [D, C, [X, Y + h * 1.12, Z]]) put(q, [0, 1, 0]);
      }
    }
    v.j = j;
    return v;
  }
  const limbs = (c, hip, w) => [
      { at: [-w, hip / 2, 0], size: [0.07, hip / 2, 0.08], color: c, bone: 1, pivot: [-w, hip, 0] },
      { at: [w, hip / 2, 0], size: [0.07, hip / 2, 0.08], color: c, bone: 2, pivot: [w, hip, 0] },
      { at: [-w * 2.1, hip * 1.3, 0], size: [0.055, 0.2, 0.06], color: c, bone: 3, pivot: [-w * 2.1, hip * 1.3 + 0.2, 0] },
      { at: [w * 2.1, hip * 1.3, 0], size: [0.055, 0.2, 0.06], color: c, bone: 4, pivot: [w * 2.1, hip * 1.3 + 0.2, 0] },
    ],
    models = () => [
      // hero, brute and skinny one
      build([...limbs([0.5, 0.55, 0.62], 0.5, 0.11), { at: [0, 0.78, 0], size: [0.2, 0.28, 0.15], color: [0.62, 0.68, 0.76], top: 1.15 }, { at: [0, 1.24, 0], size: [0.13, 0.13, 0.13], color: [0.8, 0.84, 0.9], bone: 7, pivot: [0, 1.08, 0] }, { at: [0, 1.25, 0.12], size: [0.09, 0.025, 0.02], color: [0.4, 0.9, 1], glow: 1.4, cloth: 0, bone: 7, pivot: [0, 1.08, 0], sides: 4 }]),
      build([...limbs([0.4, 0.62, 0.45], 0.36, 0.15), { at: [0, 0.68, 0], size: [0.3, 0.32, 0.24], color: [0.46, 0.7, 0.5], top: 0.8 }, { at: [0, 1.1, 0.08], size: [0.13, 0.1, 0.13], color: [0.56, 0.8, 0.58], bone: 7, pivot: [0, 1, 0] }]),
      build([...limbs([0.66, 0.45, 0.66], 0.58, 0.08), { at: [0, 0.84, 0], size: [0.13, 0.26, 0.1], color: [0.74, 0.5, 0.74], top: 1.3 }, { at: [0, 1.26, 0.03], size: [0.1, 0.15, 0.11], color: [0.86, 0.64, 0.84], bone: 7, pivot: [0, 1.1, 0], top: 0.5 }]),
    ];

  // ── zones: colour of the air, the edges and the grading. air, how motes fall and sway; dry removes the water
  const zones = [
    { amb: [0.012, 0.014, 0.022], rim: [0.3, 0.4, 0.55], fog: [0.09, 0.12, 0.18], grade: [0.92, 1, 1.12], shade: [0.8, 0.95, 1.35], rough: 0.03, bounce: [0.3, 0.36, 0.46], air: [0.05, 0.4] },
    { amb: [0.016, 0.01, 0.018], rim: [0.5, 0.25, 0.5], fog: [0.16, 0.08, 0.16], grade: [1.08, 0.94, 1.08], shade: [1.1, 0.8, 1.3], rough: 0.08, bounce: [0.44, 0.26, 0.42], air: [-0.1, 0.6], dry: true },
  ];

  // ── a garden of blocks for the horde: corridors, squares and nothing else
  const SIZE = 128;
  function maze() {
    const w = new Uint8Array(SIZE * SIZE);
    for (let z = 0; z < SIZE; z++)
      for (let x = 0; x < SIZE; x++) {
        const a = (x + 4) % 12,
          b = (z + 7) % 10,
          k = Math.sin(Math.floor((x + 4) / 12) * 12.9 + Math.floor((z + 7) / 10) * 78.2) * 43758.5;
        w[z * SIZE + x] = x < 2 || z < 2 || x > SIZE - 3 || z > SIZE - 3 || (k - Math.floor(k) < 0.55 && a > 1 && a < 7 && b > 2 && b < 5) ? 1 : 0;
      }
    return w;
  }
  // the day from 0 (sunrise) to 1 (sunset): where the sun comes from, how long shadows get and what colour it is
  function sunAt(d) {
    const up = Math.sin(Math.PI * d),
      mix = (a, b) => a.map((v, i) => v + (b[i] - v) * Math.sqrt(up));
    return { from: Math.PI * (1.02 + 0.96 * d), long: Math.min(5, 1 / Math.tan(0.16 + up * 1.15)), color: mix([1.25, 0.5, 0.22], [1.15, 1.08, 0.92]), sky: mix([0.03, 0.03, 0.07], [0.07, 0.09, 0.12]) };
  }

  return {
    size: SIZE,
    maze,
    sunAt,
    zones,
    models,
    // dress({ at, zone, water, N }) → { props, lights, slabs, beams } would decorate each map; there is none here
    light: (x, z, r, c) => [x, z, r, 0, ...c, 0],
    // position and scale; heading, phase, gesture and flash; colour; then effects and step
    foe: (x, z, ang, ph, c = [0.55, 0.5, 0.45]) => [x, 0, z, 1, ang, ph, 0, 0, ...c, 0, 0, 0, 0, 0, 0.6, 0, 0, 0],
  };
})();
