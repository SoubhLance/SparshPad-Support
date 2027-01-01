/* Builds the comet rock off the main thread, so the page never stutters while it is made.
   In:  { n }  grid size per cube face.  Out: typed arrays for position, normal, color, index. */
'use strict';

let seed = 7;
const rnd = () => { // mulberry32: the same rock on every visit
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const unit = () => {
  const z = rnd() * 2 - 1, a = rnd() * 6.2832, r = Math.sqrt(1 - z * z);
  return [Math.cos(a) * r, Math.sin(a) * r, z];
};
const norm = v => { const l = Math.hypot(...v); return v.map(x => x / l); };

// Perlin noise
const perm = new Uint8Array(512);
{
  const a = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = a[i & 255];
}
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
const grad = (h, x, y, z) => {
  h &= 15;
  const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return (h & 1 ? -u : u) + (h & 2 ? -v : v);
};
function noise(x, y, z) {
  const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
  const X = fx & 255, Y = fy & 255, Z = fz & 255;
  x -= fx; y -= fy; z -= fz;
  const u = fade(x), v = fade(y), w = fade(z);
  const A = perm[X] + Y, AA = perm[A] + Z, AB = perm[A + 1] + Z;
  const B = perm[X + 1] + Y, BA = perm[B] + Z, BB = perm[B + 1] + Z;
  const mix = (a, b, t) => a + (b - a) * t;
  return mix(
    mix(mix(grad(perm[AA], x, y, z), grad(perm[BA], x - 1, y, z), u),
        mix(grad(perm[AB], x, y - 1, z), grad(perm[BB], x - 1, y - 1, z), u), v),
    mix(mix(grad(perm[AA + 1], x, y, z - 1), grad(perm[BA + 1], x - 1, y, z - 1), u),
        mix(grad(perm[AB + 1], x, y - 1, z - 1), grad(perm[BB + 1], x - 1, y - 1, z - 1), u), v), w);
}
function fbm(x, y, z, oct) {
  let s = 0, a = 0.5;
  for (let i = 0; i < oct; i++) { s += a * noise(x, y, z); x = x * 2.03 + 11; y = y * 2.03 + 5; z = z * 2.03 + 3; a *= 0.5; }
  return s;
}

// Broken, flat sides: the rock is what is left inside a set of cutting planes
const planes = [];
for (let i = 0; i < 18; i++) planes.push([...unit(), 0.72 + rnd() * 0.26]);

// Craters: a few deep ones placed by hand all around, then many smaller ones
const craters = [];
const crater = (dir, r, depth) => craters.push({ d: dir, r, depth, cos: Math.cos(Math.min(3, r * 1.9)) });
[[[0.15, -0.05, 1], .25, .20], [[-0.62, -0.18, .8], .22, .17], [[-0.2, .5, .8], .12, .08], [[.72, .28, .6], .15, .09],
 [[1, -.3, -.2], .27, .20], [[.5, .2, -1], .30, .22], [[-.5, -.35, -.9], .21, .16], [[-1, .3, -.1], .25, .18],
 [[.1, 1, -.1], .24, .15], [[.1, -1, .2], .26, .17], [[.55, -.5, .7], .13, .09], [[-.1, -.28, 1], .075, .055]]
  .forEach(c => crater(norm(c[0]), c[1], c[2]));
for (let i = 0; i < 46; i++) { const r = 0.045 + rnd() * rnd() * 0.11; crater(unit(), r, r * (0.45 + rnd() * 0.3)); }
for (let i = 0; i < 190; i++) { const r = 0.016 + rnd() * 0.026; crater(unit(), r, r * (0.4 + rnd() * 0.35)); }

const STRETCH = [1.3, 0.86, 0.98];

function surface(dx, dy, dz, out) {
  let sum = 0;
  for (const p of planes) {
    const c = dx * p[0] + dy * p[1] + dz * p[2];
    if (c > 0.12) sum += Math.exp(-26 * p[3] / c);
  }
  let r = Math.min(1.25, -Math.log(sum + 1e-15) / 26);

  const wob = fbm(dx * 5 + 3, dy * 5, dz * 5, 3);
  r += 0.10 * fbm(dx * 1.5, dy * 1.5 + 9, dz * 1.5, 3);
  const ridge = 1 - Math.abs(fbm(dx * 3.1 + 20, dy * 3.1, dz * 3.1, 4)) * 2.4;
  r += 0.055 * (ridge - 0.6);
  r += 0.050 * fbm(dx * 6, dy * 6 + 40, dz * 6, 4);
  r += 0.034 * fbm(dx * 21 + 9, dy * 21, dz * 21, 4);
  // long scratches: noise squeezed along one direction
  r += 0.007 * fbm(dx * 34, dy * 20, dz * 34 + 7, 2);

  let floor = 0;
  for (const c of craters) {
    const dot = dx * c.d[0] + dy * c.d[1] + dz * c.d[2];
    if (dot < c.cos) continue;
    const t = Math.acos(Math.min(1, dot)) / c.r * (1 + wob * 0.34);
    if (t < 1) { const b = Math.pow(1 - t * t, 0.75); r -= c.depth * b; floor = Math.max(floor, b * Math.min(1, c.r * 7)); }
    const e = (t - 1.06) / 0.2;
    r += c.depth * 0.16 * Math.exp(-e * e);
  }
  out[0] = dx * r * STRETCH[0]; out[1] = dy * r * STRETCH[1]; out[2] = dz * r * STRETCH[2];
  const tone = 0.60 + 0.34 * fbm(dx * 2.3 + 50, dy * 2.3, dz * 2.3, 4) + 0.22 * noise(dx * 24, dy * 24, dz * 24) * 0.6;
  out[3] = Math.max(0.2, Math.min(0.95, tone * (1 - 0.42 * floor)));
}

onmessage = e => {
  const n = e.data.n, s = n + 1;
  const seen = new Int32Array(s * s * s).fill(-1); // joins the six faces without seams
  const count = 6 * n * n + 2;
  const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), color = new Float32Array(count * 3);
  const index = new Uint32Array(6 * n * n * 6);
  let vc = 0, ic = 0;
  const o = [0, 0, 0, 0], warp = k => Math.tan((k / n * 2 - 1) * Math.PI / 4);

  const vertex = (i, j, k) => {
    const key = (i * s + j) * s + k;
    if (seen[key] >= 0) return seen[key];
    let x = warp(i), y = warp(j), z = warp(k);
    const l = Math.hypot(x, y, z);
    surface(x / l, y / l, z / l, o);
    position.set([o[0], o[1], o[2]], vc * 3);
    color.fill(o[3], vc * 3, vc * 3 + 3);
    return (seen[key] = vc++);
  };
  for (let f = 0; f < 6; f++) {
    const axis = f >> 1, side = f & 1 ? n : 0;
    const at = (a, b) => axis === 0 ? vertex(side, a, b) : axis === 1 ? vertex(b, side, a) : vertex(a, b, side);
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      const p = at(a, b), q = at(a + 1, b), r = at(a + 1, b + 1), t = at(a, b + 1);
      if (side) { index[ic++] = p; index[ic++] = q; index[ic++] = r; index[ic++] = p; index[ic++] = r; index[ic++] = t; }
      else { index[ic++] = p; index[ic++] = r; index[ic++] = q; index[ic++] = p; index[ic++] = t; index[ic++] = r; }
    }
  }
  for (let i = 0; i < ic; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3, P = position;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const v of [a, b, c]) { normal[v] += nx; normal[v + 1] += ny; normal[v + 2] += nz; }
  }
  for (let i = 0; i < count * 3; i += 3) {
    const l = Math.hypot(normal[i], normal[i + 1], normal[i + 2]) || 1;
    normal[i] /= l; normal[i + 1] /= l; normal[i + 2] /= l;
  }
  postMessage({ position, normal, color, index }, [position.buffer, normal.buffer, color.buffer, index.buffer]);
};
