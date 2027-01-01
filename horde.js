// Hordes: hundreds of bodies that go for the hero around the walls and without stepping on each other. Not one allocation per frame.
'use strict';
const HORDE = (size, wall, max = 4096) => {
  const N = size,
    X = new Float32Array(max),
    Z = new Float32Array(max),
    VX = new Float32Array(max),
    VZ = new Float32Array(max),
    R = new Float32Array(max),
    S = new Float32Array(max),
    A = new Float32Array(max),
    P = new Float32Array(max),
    K = new Uint8Array(max),
    dist = new Uint16Array(N * N), // steps to the hero, tile by tile
    queue = new Int32Array(N * N),
    head = new Int32Array(N * N), // who stands on each tile: a linked list
    next = new Int32Array(max);
  let n = 0,
    from = -1;
  const solid = (x, z) => x < 0 || z < 0 || x >= N || z >= N || wall[(z | 0) * N + (x | 0)] > 0;
  // distances are only rebuilt when the hero changes tile
  function flood(hx, hz) {
    const at = (hz | 0) * N + (hx | 0);
    if (at === from || at < 0 || at >= N * N) return;
    from = at;
    dist.fill(65535);
    dist[at] = 0;
    queue[0] = at;
    for (let a = 0, b = 1; a < b; ) {
      const c = queue[a++],
        d = dist[c] + 1,
        x = c % N;
      if (x > 0 && dist[c - 1] === 65535 && !wall[c - 1]) (dist[c - 1] = d), (queue[b++] = c - 1);
      if (x < N - 1 && dist[c + 1] === 65535 && !wall[c + 1]) (dist[c + 1] = d), (queue[b++] = c + 1);
      if (c >= N && dist[c - N] === 65535 && !wall[c - N]) (dist[c - N] = d), (queue[b++] = c - N);
      if (c < N * N - N && dist[c + N] === 65535 && !wall[c + N]) (dist[c + N] = d), (queue[b++] = c + N);
    }
  }
  const far = (x, z, miss) => (solid(x, z) ? miss : Math.min(dist[(z | 0) * N + (x | 0)], miss));
  function step(dt, hx, hz) {
    flood(hx, hz);
    head.fill(-1);
    for (let i = 0; i < n; i++) {
      const c = (Z[i] | 0) * N + (X[i] | 0);
      next[i] = head[c];
      head[c] = i;
    }
    for (let i = 0; i < n; i++) {
      const x = X[i],
        z = Z[i],
        dx = hx - x,
        dz = hz - z,
        l = Math.hypot(dx, dz) || 1,
        d = dist[(z | 0) * N + (x | 0)];
      let gx = dx / l,
        gz = dz / l;
      // if the path is longer than the straight line there is a wall in between: walk down the slope of the distances
      if (d < 65535 && d > (Math.abs(dx) + Math.abs(dz)) * 1.08 + 1.2) {
        const m = d + 1,
          a = far(x - 1, z, m) - far(x + 1, z, m),
          b = far(x, z - 1, m) - far(x, z + 1, m),
          k = Math.hypot(a, b);
        if (k > 0) (gx = a / k), (gz = b / k);
      }
      // nobody stands on top of anybody
      let px = 0,
        pz = 0;
      const cx = x | 0,
        cz = z | 0;
      for (let b = Math.max(0, cz - 1); b <= Math.min(N - 1, cz + 1); b++)
        for (let a = Math.max(0, cx - 1); a <= Math.min(N - 1, cx + 1); a++)
          for (let j = head[b * N + a], seen = 0; j >= 0 && seen < 12; j = next[j], seen++) {
            if (j === i) continue;
            const ex = x - X[j],
              ez = z - Z[j],
              w = R[i] + R[j],
              q = ex * ex + ez * ez;
            if (q >= w * w) continue;
            const e = Math.sqrt(q);
            // two at the same point move apart, each to its own side
            if (e < 1e-4) (px += Math.cos(i * 2.4)), (pz += Math.sin(i * 2.4));
            else (px += (ex / e) * (1 - e / w)), (pz += (ez / e) * (1 - e / w));
          }
      const stop = l < R[i] + 0.55 ? 0 : 1,
        k = 1 - Math.exp(-9 * dt);
      VX[i] += (gx * S[i] * stop + px * 3.4 - VX[i]) * k;
      VZ[i] += (gz * S[i] * stop + pz * 3.4 - VZ[i]) * k;
      const r = R[i] * 0.8,
        ax = x + VX[i] * dt,
        az = z + VZ[i] * dt;
      // walls are tested axis by axis, and that is how bodies slide along them
      if (solid(ax + Math.sign(VX[i]) * r, z)) VX[i] = 0;
      else X[i] = ax;
      if (solid(X[i], az + Math.sign(VZ[i]) * r)) VZ[i] = 0;
      else Z[i] = az;
      const v = Math.hypot(VX[i], VZ[i]);
      P[i] += v * dt * 5.2;
      let turn = Math.atan2(stop ? VX[i] : dx, stop ? VZ[i] : dz) - A[i];
      turn -= Math.round(turn / 6.2832) * 6.2832;
      A[i] += turn * (1 - Math.exp(-10 * dt));
    }
    // whatever still overlaps is pushed apart by hand, half each: two passes are enough to keep a crowd from being crushed
    for (let pass = 0; pass < 2; pass++) {
      head.fill(-1);
      for (let i = 0; i < n; i++) {
        const c = (Z[i] | 0) * N + (X[i] | 0);
        next[i] = head[c];
        head[c] = i;
      }
      for (let i = 0; i < n; i++) {
        const cx = X[i] | 0,
          cz = Z[i] | 0;
        for (let b = Math.max(0, cz - 1); b <= Math.min(N - 1, cz + 1); b++)
          for (let a = Math.max(0, cx - 1); a <= Math.min(N - 1, cx + 1); a++)
            for (let j = head[b * N + a]; j >= 0; j = next[j]) {
              if (j <= i) continue;
              let ex = X[i] - X[j],
                ez = Z[i] - Z[j];
              const w = (R[i] + R[j]) * 0.92,
                q = ex * ex + ez * ez;
              if (q >= w * w) continue;
              let e = Math.sqrt(q);
              if (e < 1e-4) (ex = Math.cos(i * 2.4)), (ez = Math.sin(i * 2.4)), (e = 1);
              const m = ((w - Math.min(e, w)) * 0.5) / e;
              shove(i, ex * m, ez * m);
              shove(j, -ex * m, -ez * m);
            }
      }
    }
  }
  function shove(i, x, z) {
    if (!solid(X[i] + x + Math.sign(x) * R[i] * 0.8, Z[i])) X[i] += x;
    if (!solid(X[i], Z[i] + z + Math.sign(z) * R[i] * 0.8)) Z[i] += z;
  }
  return {
    get n() {
      return n;
    },
    // one slot per body, in the same order: position, speed, size, pace, heading, step phase and kind
    X,
    Z,
    VX,
    VZ,
    R,
    S,
    A,
    P,
    K,
    dist,
    solid,
    step,
    add(x, z, kind = 0, speed = 1.6, r = 0.3) {
      if (n >= max || solid(x, z)) return -1;
      X[n] = x;
      Z[n] = z;
      VX[n] = VZ[n] = A[n] = 0;
      P[n] = n;
      K[n] = kind;
      S[n] = speed;
      R[n] = r;
      return n++;
    },
    // the last one fills the gap
    kill(i) {
      n--;
      for (const a of [X, Z, VX, VZ, R, S, A, P, K]) a[i] = a[n];
    },
    // instances of one kind, ready for the engine; out is reused
    write(kind, out, [r, g, b], scale = 1) {
      let o = 0;
      for (let i = 0; i < n && o + 20 <= out.length; i++) {
        if (K[i] !== kind) continue;
        out[o] = X[i];
        out[o + 1] = 0;
        out[o + 2] = Z[i];
        out[o + 3] = scale;
        out[o + 4] = A[i];
        out[o + 5] = P[i];
        out[o + 6] = out[o + 7] = 0;
        out[o + 8] = r;
        out[o + 9] = g;
        out[o + 10] = b;
        for (let k = 11; k < 20; k++) out[o + k] = 0;
        out[o + 16] = Math.min(1, Math.hypot(VX[i], VZ[i]) / 1.6);
        o += 20;
      }
      return out.subarray(0, o);
    },
  };
};
