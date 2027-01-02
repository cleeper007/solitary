// The Hollow as a space: one signed distance field gives the mesh, the walls the player slides along and the walls the camera respects.
// Negative = open air. Everything is in world metres, 280 m under Little Bowl. See docs/DESIGN.md
import * as THREE from 'three';

const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, V3 = THREE.Vector3;
const ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const rng = (s => () => (s = (s * 16807) % 2147483647) / 2147483647);

export const WATER = -303.42, ENTRY = { x: 690, z: 470 }, GALLERY = { x: 741, z: 465 }, ROOM = { x: 748, z: 512 };
export const INTO = new V3(-.614, 0, .789); // from the mouth of the last chamber towards the Neighbour
// walking line: x, z, floor y, half width, height
const SP = [[690, 470, -299, 3, 6], [698, 476, -299.5, 3, 5.4], [706, 485.5, -300.3, 2.7, 5.1], [716, 488.5, -301, 3.1, 5.6], [723.5, 481, -301.5, 2.5, 4.8], [728.5, 471, -302.1, 2.8, 5], [741, 467, -302.95, 4, 6], [756, 469.5, -302.9, 2.8, 5], [764, 480.5, -302.5, 2.6, 4.9], [762, 494, -302.8, 3, 5.4], [755, 503, -303, 4, 7], [748, 512, -303.05, 5, 9]];
const LEN = [0]; for (let i = 1; i < SP.length; i++) LEN.push(LEN[i - 1] + Math.hypot(SP[i][0] - SP[i - 1][0], SP[i][1] - SP[i - 1][1]));
export const LENGTH = LEN.at(-1);
export const POOLS = [{ x: 742.5, z: 459.6, rx: 7, rz: 4, yaw: .12 }, { x: ROOM.x + INTO.x * 2.6, z: ROOM.z + INTO.z * 2.6, rx: 7.4, rz: 7.4, yaw: 0 }];

/* ---------------------------------------------------------------- noise */
const PERM = new Uint8Array(512), GR = new Float32Array(256); { const r = rng(7129); for (let i = 0; i < 256; i++) { PERM[i] = i; GR[i] = r() * 2 - 1; } for (let i = 255; i > 0; i--) { const j = r() * (i + 1) | 0, t = PERM[i]; PERM[i] = PERM[j]; PERM[j] = t; } for (let i = 0; i < 256; i++) PERM[256 + i] = PERM[i]; }
export function noise(x, y, z) { // value noise, -1..1
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z); x -= xi; y -= yi; z -= zi; const u = x * x * (3 - 2 * x), v = y * y * (3 - 2 * y), w = z * z * (3 - 2 * z), X = xi & 255, Y = yi & 255, Z = zi & 255;
  const a = PERM[X] + Y, b = PERM[X + 1 & 255] + Y, aa = PERM[a & 255] + Z, ab = PERM[a + 1 & 255] + Z, ba = PERM[b & 255] + Z, bb = PERM[b + 1 & 255] + Z;
  const g = k => GR[PERM[k & 255]]; const l = (p, q, t) => p + (q - p) * t;
  return l(l(l(g(aa), g(ba), u), l(g(ab), g(bb), u), v), l(l(g(aa + 1), g(ba + 1), u), l(g(ab + 1), g(bb + 1), u), v), w);
}
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; }, smax = (a, b, k) => -smin(-a, -b, k);
const ell = (x, y, z, rx, ry, rz) => { const a = x / rx, b = y / ry, c = z / rz, k0 = Math.sqrt(a * a + b * b + c * c), k1 = Math.hypot(a / rx, b / ry, c / rz); return k1 < 1e-6 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1; };

/** how far along the walk (0 at the rope, 1 at the Neighbour) */
export function pathAt(x, z) { let best = 1e9, s = 0; for (let i = 0; i < SP.length - 1; i++) { const a = SP[i], b = SP[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1), d = (x - a[0] - dx * t) ** 2 + (z - a[1] - dz * t) ** 2; if (d < best) { best = d; s = LEN[i] + (LEN[i + 1] - LEN[i]) * t; } } return s / LENGTH; }
/** point on the walking line, s in 0..1 */
export function spineAt(s, out = new V3()) { const l = clamp(s, 0, 1) * LENGTH; let i = 0; while (i < LEN.length - 2 && l > LEN[i + 1]) i++; const t = (l - LEN[i]) / (LEN[i + 1] - LEN[i]), a = SP[i], b = SP[i + 1]; return out.set(lerp(a[0], b[0], t), lerp(a[2], b[2], t), lerp(a[1], b[1], t)); }

/** smooth shape without rock detail */
function shape(x, y, z) {
  let d = 1e9;
  for (let i = 0; i < SP.length - 1; i++) {
    const a = SP[i], b = SP[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1);
    const w = a[3] + (b[3] - a[3]) * t, h = a[4] + (b[4] - a[4]) * t, f = a[2] + (b[2] - a[2]) * t, ex = x - a[0] - dx * t, ez = z - a[1] - dz * t, up = y - f - h * .36, k = w / (h * .64), ey = up > 0 ? up * k : up * .6;
    const q = Math.sqrt(ex * ex + ez * ez + ey * ey) - w; if (q < d + 2) d = smin(d, k > 1 ? q / k : q, 1.6);
  }
  if (x < 706) { d = smin(d, ell(x - 690, y + 296.6, z - 470, 8.2, 7.2, 7.6), 2); const cy = Math.hypot(x - 690 - .25 * (y + 290) * .3, z - 470) - lerp(1.5, 3.3, ss(-292, -284, y)); d = smin(d, Math.max(cy, -294 - y), 2.4); }
  else if (x > 722 && z < 482) { d = smin(d, ell(x - 741, y + 300.4, z - 464.4, 14.5, 6.6, 10), 2); d = smax(d, -(Math.hypot(x - 747.6, (z - 472.2)) - .95 - .35 * Math.cos((y + 299) * .55)), 1.2); }
  if (z > 492) { const c = Math.hypot(x - ROOM.x, z - ROOM.z); d = smin(d, ell(x - ROOM.x, y + 301.3, z - ROOM.z, 16.2, 12.4, 16.2) + .6 * ss(9, 14, c), 2.5); }
  return d;
}
/** full field: ledges of basalt and lumps */
export function rock(x, y, z) {
  let d = shape(x, y, z); if (d > 2.4 || d < -2.4) return d;
  const n1 = noise(x * .21, y * .24, z * .21), n2 = noise(x * .55 + 9, y * .7, z * .55);
  const q = (y + n1 * 1.5 + n2 * .35) / 1.55, f = q - Math.floor(q), led = ss(0, .22, f) * (1 - ss(.62, 1, f)), band = .5 + .5 * GR[PERM[Math.floor(q) & 255]]; // proud beds with undercut joints between them
  d += led * (.3 + .55 * band) * (1 - ss(-302.2, -303.4, y) * .7) - n1 * .8 - n2 * .38;
  const n3 = noise(x * 1.5, y * 1.9, z * 1.5); return d - n3 * .15 - (1 - Math.abs(noise(x * .8 + 40, y * .5, z * .8))) * .12;
}

/* ---------------------------------------------------------------- floor */
const HX = 674, HZ = 450, HC = .25, HW = 380, HH = 324; let H = null;
const poolD = (p, x, z) => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw), dx = x - p.x, dz = z - p.z, u = (dx * c - dz * s) / p.rx, v = (dx * s + dz * c) / p.rz, r = Math.hypot(u, v), wob = .09 * noise(x * .45, 3, z * .45) + .04 * noise(x * 1.3, 7, z * 1.3); return (r - 1 + wob) * Math.min(p.rx, p.rz); }; // about metres from the shore, negative over water
export const shore = (x, z) => Math.min(poolD(POOLS[0], x, z), poolD(POOLS[1], x, z));
function floorRaw(x, z) {
  let sw = 0, sy = 0; for (let i = 0; i < SP.length - 1; i++) { const a = SP[i], b = SP[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1), e = (x - a[0] - dx * t) ** 2 + (z - a[1] - dz * t) ** 2, w = 1 / (e + .6) ** 2; sw += w; sy += w * (a[2] + (b[2] - a[2]) * t); }
  let y = sy / sw; const g = ss(15, 9, Math.hypot(x - 741, (z - 465) * 1.35)), c = ss(18, 11, Math.hypot(x - ROOM.x, z - ROOM.z)); y = lerp(lerp(y, -303, g), -303.08, c);
  const flat = Math.max(g, c), e = -shape(x, y + 1.1, z); y += (.30 * noise(x * .33, 1, z * .33) + .10 * noise(x * 1.1, 5, z * 1.1)) * (1 - .78 * flat); y += .75 * (1 - ss(-.2, 1.7, e)) ** 2;
  const r = Math.hypot(x - 690.6, z - 469.6); y += .85 * ss(3.4, .6, r) + (r < 5 ? .16 * noise(x * 2.3, 2, z * 2.3) * ss(5, 2, r) : 0); // what fell in
  const s = shore(x, z); if (s < 1.6) y = lerp(y, WATER - 1.1, ss(1.5, -1.8, s)); return y;
}
export function height(x, z) { if (!H) return -299; const u = clamp((x - HX) / HC, 0, HW - 1.001), v = clamp((z - HZ) / HC, 0, HH - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * HW + i; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + HW] * (1 - a) + H[k + HW + 1] * a) * b; }
/** open air including the floor */
export const field = (x, y, z) => smax(rock(x, y, z), height(x, z) - y, .35);

/* ---------------------------------------------------------------- walls for bodies and lenses */
const BODY = .62;
export function collide(p) { // keeps a walking capsule inside the walkable outline. Returns true on contact
  let hit = false; const y = Math.max(p.y, height(p.x, p.z));
  for (let n = 0; n < 4; n++) {
    let any = false;
    for (const h of [.75, 1.65]) { const d = rock(p.x, y + h, p.z); if (d > -BODY) { const e = .12, gx = rock(p.x + e, y + h, p.z) - rock(p.x - e, y + h, p.z), gz = rock(p.x, y + h, p.z + e) - rock(p.x, y + h, p.z - e), l = Math.hypot(gx, gz); if (l < 1e-4) continue; const k = Math.min(.5, d + BODY + .01) / l; p.x -= gx * k; p.z -= gz * k; any = hit = true; } }
    const s = shore(p.x, p.z), lim = .05; if (s < lim && p.y < WATER + 1.5) { const e = .15, gx = shore(p.x + e, p.z) - shore(p.x - e, p.z), gz = shore(p.x, p.z + e) - shore(p.x, p.z - e), l = Math.hypot(gx, gz) || 1, k = Math.min(.5, lim - s + .01) / l; p.x += gx * k; p.z += gz * k; any = hit = true; }
    if (!any) break;
  }
  return hit;
}
export function castCam(p, d, max) { // sphere trace, stops a hand's width before the rock
  let t = 0; for (let i = 0; i < 22; i++) { const x = p.x + d.x * t, y = p.y + d.y * t, z = p.z + d.z * t, g = Math.min(-rock(x, y, z) - .42, (y - height(x, z)) - .2); if (g < .02) break; t += g * .7; if (t >= max) return max; } return Math.max(0, t);
}
/** first rock along a ray */
export function ray(p, d, max = 30, out = new V3()) { let t = 0; for (let i = 0; i < 90 && t < max; i++) { const x = p.x + d.x * t, y = p.y + d.y * t, z = p.z + d.z * t, g = -field(x, y, z); if (g < .015) break; t += Math.max(.012, g * .6); } return out.copy(p).addScaledVector(d, t); }

/* ---------------------------------------------------------------- mesh: surface nets over the blocks that hold a surface */
const CELL = .42, B = 8, LO = [674, -308.2, 450], N = [Math.ceil(96 / CELL / B) * B + 1, Math.ceil(26 / CELL / B) * B + 1, Math.ceil(82 / CELL / B) * B + 1];
export function* buildFloor() {
  H = new Float32Array(HW * HH); const tmp = new Float32Array(HW * HH); H.fill(-299);
  for (let j = 0; j < HH; j++) { for (let i = 0; i < HW; i++) tmp[j * HW + i] = floorRaw(HX + i * HC, HZ + j * HC); if (j % 4 === 3) yield; } H = tmp;
}
/** generator: yields often so the caller can spread the work over frames. Returns plain arrays. Needs the floor. */
export function* buildCave(emit) {
  const [nx, ny, nz] = N, F = new Float32Array(nx * ny * nz), at = (i, j, k) => (k * ny + j) * nx + i, act = [];
  for (let k = 0; k < nz - 1; k += B) { for (let j = 0; j < ny - 1; j += B) for (let i = 0; i < nx - 1; i += B) {
    const cx = LO[0] + (i + B / 2) * CELL, cy = LO[1] + (j + B / 2) * CELL, cz = LO[2] + (k + B / 2) * CELL, d = smax(shape(cx, cy, cz), height(cx, cz) - cy, .35), skip = Math.abs(d) > 4.9;
    if (!skip) act.push(i, j, k); const v = d > 0 ? 9 : -9; if (skip) for (let c = k; c <= k + B; c++) for (let b = j; b <= j + B; b++) { const o = at(i, b, c); for (let a = 0; a <= B; a++) if (F[o + a] === 0) F[o + a] = v; }
  } if (k % 32 === 0) yield .22; }
  for (let q = 0; q < act.length; q += 3) { const [i, j, k] = [act[q], act[q + 1], act[q + 2]]; for (let c = k; c <= k + B; c++) for (let b = j; b <= j + B; b++) for (let a = i; a <= i + B; a++) { const o = at(a, b, c); if (F[o] === 0 || Math.abs(F[o]) === 9) F[o] = field(LO[0] + a * CELL, LO[1] + b * CELL, LO[2] + c * CELL) || 1e-5; } if (q % 24 === 0) yield .22 + .4 * q / act.length; }
  const id = new Map(), pos = [], idx = [];
  for (let q = 0; q < act.length; q += 3) for (let c = act[q + 2]; c < act[q + 2] + B; c++) for (let b = act[q + 1]; b < act[q + 1] + B; b++) for (let a = act[q]; a < act[q] + B; a++) {
    const o = at(a, b, c); let m = 0, n = 0, sx = 0, sy = 0, sz = 0; const v = [F[o], F[o + 1], F[o + nx], F[o + nx + 1], F[o + nx * ny], F[o + nx * ny + 1], F[o + nx * ny + nx], F[o + nx * ny + nx + 1]]; for (let e = 0; e < 8; e++) if (v[e] < 0) m |= 1 << e; if (m === 0 || m === 255) continue;
    for (let e = 0; e < 8; e++) for (const s of [1, 2, 4]) if (!(e & s)) { const p = v[e], r = v[e | s]; if ((p < 0) !== (r < 0)) { const t = p / (p - r); sx += (e & 1) + (s === 1 ? t : 0); sy += (e >> 1 & 1) + (s === 2 ? t : 0); sz += (e >> 2 & 1) + (s === 4 ? t : 0); n++; } }
    id.set(o, pos.length / 3); pos.push(LO[0] + (a + sx / n) * CELL, LO[1] + (b + sy / n) * CELL, LO[2] + (c + sz / n) * CELL);
  }
  yield .64; const S = [1, nx, nx * ny];
  for (const o of id.keys()) for (let ax = 0; ax < 3; ax++) { const p = F[o], r = F[o + S[ax]]; if ((p < 0) === (r < 0)) continue; const u = S[(ax + 1) % 3], w = S[(ax + 2) % 3], A = id.get(o), Bb = id.get(o - u), C = id.get(o - u - w), D = id.get(o - w); if (Bb === undefined || C === undefined || D === undefined) continue; if (p < 0) idx.push(A, C, Bb, A, D, C); else idx.push(A, Bb, C, A, C, D); } // faces look into the air
  yield .66; const V = pos.length / 3, nor = new Float32Array(V * 3), misc = new Float32Array(V * 3), light = new Float32Array(V * 4), g = (x, y, z) => field(x, y, z);
  const e = .16, ao = [[.35, .3], [1, .28], [2.2, .22], [4, .2]];
  for (let i = 0; i < V; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; let a = g(x - e, y, z) - g(x + e, y, z), b = g(x, y - e, z) - g(x, y + e, z), c = g(x, y, z - e) - g(x, y, z + e); const l = Math.hypot(a, b, c) || 1; a /= l; b /= l; c /= l; nor[i * 3] = a; nor[i * 3 + 1] = b; nor[i * 3 + 2] = c;
    let oc = 1; for (const [h, w] of ao) oc -= w * clamp(1 + field(x + a * h, y + b * h, z + c * h) / h, 0, 1); const s = pathAt(x, z), up = y - height(x, z);
    // where the living film grows: damp beds low on the walls, thicker further in
    const grow = ss(.02, .16, s) * .7 + .3, f = ss(.02, .5, noise(x * .16 + 3, y * .30, z * .16) + .22 * noise(x * .6, y * 1.1, z * .6) - .05) * ss(.05, .7, up) * (1 - ss(3.2, 6.5, up)) * ss(.95, .5, b);
    misc[i * 3] = clamp(oc, .04, 1); misc[i * 3 + 1] = f * grow * (x < 699 ? .5 : 1) * (1 - .55 * ss(.86, .93, s)); misc[i * 3 + 2] = s; if (i % 400 === 0) yield .66 + .2 * i / V;
  }
  // light from the film, gathered once: a few hundred emitting patches, near ones only
  const E = [], r = rng(99); for (let i = 0; i < V; i++) if (misc[i * 3 + 1] > .15 && r() < .09) E.push([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], misc[i * 3 + 1], 0]);
  for (const q of emit.glass) E.push([q[0], q[1], q[2], 0, 1, 0, q[3], 3]); const bins = new Map(), BK = 7, key = (x, z) => Math.floor(x / BK) * 4096 + Math.floor(z / BK); for (const q of E) { const k = key(q[0], q[2]); (bins.get(k) ?? bins.set(k, []).get(k)).push(q); }
  const shaft = new V3(.10, 1, -.06).normalize();
  for (let i = 0; i < V; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], a = nor[i * 3], b = nor[i * 3 + 1], c = nor[i * 3 + 2], L = i * 4;
    for (let u = -1; u <= 1; u++) for (let w = -1; w <= 1; w++) { const q = bins.get(key(x + u * BK, z + w * BK)); if (q) for (const m of q) { const dx = m[0] - x, dy = m[1] - y, dz = m[2] - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > 49) continue; const d = Math.sqrt(d2) + 1e-4, n1 = (dx * a + dy * b + dz * c) / d * .8 + .2, n2 = -(dx * m[3] + dy * m[4] + dz * m[5]) / d * .75 + .25; if (n1 > 0 && n2 > 0) light[L + m[7]] += m[6] * n1 * n2 / (d2 + 1.1) * (1 - d2 / 49); } }
    if (z > 489 && x > 728) for (const m of emit.neighbour) { const dx = m[0] - x, dy = m[1] - y, dz = m[2] - z, d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2), n1 = (dx * a + dy * b + dz * c) / d * .75 + .25; if (n1 <= 0) continue; let vis = 1; if (z < 502) for (let t = .15; t < .8; t += .2) if (rock(x + dx * t, y + dy * t, z + dz * t) > 0) { vis = .12; break; } light[L + 1] += m[3] * n1 * vis / (d2 + 5); }
    if (x < 701) { const t = (-283 - y) / shaft.y, hx = x + shaft.x * t - 691, hz = z + shaft.z * t - 470, beam = ss(3, 1.9, Math.hypot(hx, hz)) * Math.max(0, b * .9 + a * .1), dx = 690.5 - x, dy = -297.8 - y, dz = 470 - z, d2 = dx * dx + dy * dy + dz * dz, up = Math.max(0, (dx * a + (-288 - y) * b + dz * c) / Math.hypot(dx, -288 - y, dz)); let vis = 1; for (let u = 1; u < 7; u++) if (rock(x + shaft.x * t * u / 7, y + shaft.y * t * u / 7, z + shaft.z * t * u / 7) > .1) { vis = 0; break; }
      light[L + 2] = beam * vis * 1.6 + up * .05 * ss(9, 3, Math.hypot(dx, dz)) + Math.max(0, (dx * a + dy * b + dz * c) / Math.sqrt(d2) * .8 + .2) * 1.1 / (d2 + 6); } // direct beam, glimpse of sky, bounce off the lit rubble
    if (i % 300 === 0) yield .86 + .13 * i / V;
  }
  return { pos: new Float32Array(pos), nor, misc, light, idx: V > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
}

/* ---------------------------------------------------------------- rock, salt: three's standard material with the life's light added */
export const LIGHT_GLSL = /* glsl */`
uniform float uTime; uniform vec3 uFilmC, uNeighC, uSkyC, uGlassC; uniform vec4 uWave; // wave: where along the walk, strength, width, what it leaves behind
uniform vec4 uKnA[4]; uniform vec4 uKnB[4]; uniform vec3 uFog;
vec3 hxHue(float s) { vec3 c = mix(vec3(0.42, 0.72, 0.20), vec3(0.05, 0.80, 0.52), smoothstep(0.02, 0.22, s)); c = mix(c, vec3(0.08, 0.46, 1.0), smoothstep(0.34, 0.50, s)); c = mix(c, vec3(0.52, 0.26, 1.0), smoothstep(0.60, 0.74, s)); return mix(c, vec3(0.05, 0.62, 0.78), smoothstep(0.84, 0.93, s)); } // each stretch of the cave has its own colour
float hxWave(float s) { float d = (s - uWave.x) / uWave.z; return uWave.y * exp(-d * d) + uWave.w * smoothstep(uWave.x - 0.02, uWave.x + 0.05, s); }
float hxKnock(vec3 p) { float k = 0.0; for (int i = 0; i < 4; i++) { float a = uTime - uKnB[i].x; if (a < 0.0 || a > 5.0) continue; float r = distance(p, uKnA[i].xyz), q = (r - a * uKnB[i].y) / uKnB[i].z; k += uKnA[i].w * exp(-q * q) * exp(-a * 0.75); } return k; }
vec3 hxLight(vec4 L, float s) { float w = hxWave(s); vec3 hu = hxHue(s); return mix(hu, vec3(0.5), 0.30) * uFilmC.g * L.x * (1.0 + 2.6 * w) + uNeighC * L.y + uSkyC * L.z + uGlassC * L.w * (1.0 + 2.0 * w) + mix(hu, vec3(1.0, 0.54, 0.20), 0.82) * (0.35 + 0.65 * L.x + 0.25) * w * 1.15; }
vec3 hxMist(vec3 c, float d) { return mix(uFog, c, exp(-max(d - 2.0, 0.0) * 0.022)); }
`;
export function caveMaterial(G, U, salt) {
  const T = G.terrain?.uniforms ?? {}, m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }); m.name = salt ? 'hollow_salt' : 'hollow_rock';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { uGC: T.uGC ?? { value: null }, uGN: T.uGN ?? { value: null } });
    s.vertexShader = s.vertexShader.replace('void main() {', `attribute vec4 aLight; attribute vec3 aMisc; varying vec4 vL; varying vec3 vM, vW, vNw;\nvoid main() {`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n vL = aLight; vM = aMisc;\n #ifdef USE_INSTANCING\n vW = (instanceMatrix * vec4(transformed, 1.0)).xyz; vNw = mat3(instanceMatrix) * objectNormal;\n #else\n vW = transformed; vNw = objectNormal;\n #endif`);
    s.fragmentShader = s.fragmentShader.replace('void main() {', LIGHT_GLSL + /* glsl */`
      varying vec4 vL; varying vec3 vM, vW, vNw; uniform mediump sampler2DArray uGC, uGN; vec3 hxN, hxE, hxA; float hxR, hxO;
      vec2 h22(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.xx + p.yx) * p.yx + p.xy * 0.37); }
      vec3 colony(vec2 p, float dens) { // round colonies of every size. They brighten in turn, a slow tide of light along the wall
        vec2 i = floor(p), f = fract(p); vec3 c = vec3(0.0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)), h = h22(i + g), o = g + 0.15 + 0.7 * h - f; float r = (0.10 + 0.34 * h.x * h.y) * dens, d = length(o) / max(r, 1e-3); float b = 0.55 + 0.45 * sin(uTime * 0.55 - dot(i + g, vec2(0.16, 0.11)) + h.x * 1.1); c += vec3(exp(-d * d * 2.2) * b, smoothstep(0.35, 0.0, abs(d - 0.8)) * 0.5 * b, h.x * exp(-d)); } return c; }
      void rockShade() {
        vec3 N = normalize(vNw), P = vW; vec3 b = pow(abs(N), vec3(7.0)); b /= b.x + b.y + b.z; hxE = vec3(0.0);
        #ifdef SALT
          float h = texture(uGN, vec3(vec2(P.x + P.z, P.y) * 0.6, 3.0)).b; hxA = mix(vec3(0.16, 0.145, 0.13), vec3(0.50, 0.47, 0.43), smoothstep(0.2, 0.8, h)) * mix(0.55, 1.0, smoothstep(0.0, 0.5, fract(P.y * 3.1 + h))); hxN = N; hxR = 0.34; hxO = vM.x;
        #else
        vec2 ux = vec2(P.z, -P.y) * 0.25, uz = vec2(P.x, -P.y) * 0.25, uy = P.xz * 0.30;
        vec4 nx = texture(uGN, vec3(ux, 4.0), -1.3), nz = texture(uGN, vec3(uz + 0.37, 4.0), -1.3), ny = texture(uGN, vec3(uy, N.y > 0.0 ? 2.0 : 3.0), -1.3);
        vec3 cx = texture(uGC, vec3(ux, 4.0), -1.3).rgb, cz = texture(uGC, vec3(uz + 0.37, 4.0), -1.3).rgb, cy = texture(uGC, vec3(uy, N.y > 0.0 ? 2.0 : 3.0), -1.3).rgb;
        vec3 c = cx * b.x + cz * b.z + cy * b.y; float h = nx.b * b.x + nz.b * b.z + ny.b * b.y;
        vec3 t = vec3(0.0); { vec2 a = nx.rg * 2.0 - 1.0; t += vec3(0.0, a.y, -a.x) * b.x; a = nz.rg * 2.0 - 1.0; t += vec3(-a.x, a.y, 0.0) * b.z; a = ny.rg * 2.0 - 1.0; t += vec3(-a.x, 0.0, -a.y) * b.y; }
        vec4 fx = texture(uGN, vec3((b.y > max(b.x, b.z) ? P.xz : b.x > b.z ? P.zy : P.xy) * 0.83, 3.0), -1.0); hxN = normalize(N + t * 0.95 + (b.y > 0.5 ? vec3(0.5 - fx.r, 0.0, 0.5 - fx.g) : b.x > b.z ? vec3(0.0, fx.g - 0.5, 0.5 - fx.r) : vec3(0.5 - fx.r, fx.g - 0.5, 0.0)) * 1.5);
        float lum = dot(c, vec3(0.35, 0.45, 0.2)) * (0.55 + 0.9 * fx.b); vec3 basalt = mix(vec3(lum), c, 0.25) * vec3(0.56, 0.58, 0.62);
        float big = texture(uGN, vec3(P.xz * 0.031 + P.y * 0.045, 3.0)).b, bed = sin((P.y + big * 1.6) * 4.05) * 0.5 + 0.5; // alternating dark flows and pale evaporite beds
        float crust = smoothstep(0.50, 0.72, bed * 0.55 + big * 0.35 + h * 0.3) * (1.0 - smoothstep(0.55, 0.9, abs(N.y)) * 0.6);
        float line = smoothstep(0.55, 0.05, abs(P.y - (${WATER.toFixed(2)} + 0.18 + (fx.b - 0.5) * 0.35))) ; crust = max(crust, line);
        vec3 salt = vec3(0.44, 0.41, 0.37) * (0.45 + 0.9 * h) * (0.8 + 0.4 * fx.b); vec3 floorC = mix(vec3(0.085, 0.075, 0.070), vec3(0.20, 0.165, 0.13), fx.b) * (0.6 + 0.8 * h);
        hxA = mix(mix(basalt, salt, crust), mix(floorC, mix(vec3(lum), c, 0.55) * vec3(0.66, 0.56, 0.50), smoothstep(706.0, 694.0, P.x)), smoothstep(0.72, 0.93, N.y) * (1.0 - 0.8 * line));
        float bp = (P.y + big * 1.9 + 0.5 * sin(P.x * 0.31) * cos(P.z * 0.27)) * 2.3 + fx.b * 0.35, bf = fract(bp), bh = fract(sin(floor(bp) * 12.99) * 437.5), up = 1.0 - smoothstep(0.55, 0.85, abs(N.y)), joint = mix(1.0, smoothstep(0.0, 0.10 + 0.1 * bh, bf) * smoothstep(1.0, 0.90, bf), up); // thin flows, each with a soft shoulder and a dark seam under it
        hxN = normalize(hxN + vec3(0.0, (bf - 0.55) * 0.9 * up * (0.4 + bh), 0.0)); hxA *= (0.72 + 0.5 * bh) * mix(0.35, 1.0, joint);
        float wet = smoothstep(0.38, 0.62, big + 0.25 * (0.5 - h)) * (1.0 - 0.6 * crust) * smoothstep(695.0, 712.0, P.x); hxA *= 1.0 - 0.45 * wet; hxR = mix(0.92, 0.28, wet); hxO = vM.x * mix(0.35, 1.0, smoothstep(0.1, 0.6, h)) * mix(0.5, 1.0, joint);
        float fl = vM.y * smoothstep(0.15, 0.55, h * 0.6 + big * 0.5);
        if (fl > 0.02) { vec2 q = b.x > b.z ? P.zy : P.xy; if (b.y > 0.6) q = P.xz; float warp = (big - 0.5) * 2.0; vec3 k = colony(q * 4.3 + warp, 0.35 + 0.8 * fl), k2 = colony(q * 11.0 - warp * 2.0 + 7.0, 0.35 + 0.8 * fl); float vein = smoothstep(0.10, 0.0, abs(h - 0.52)) * fl;
          vec3 tone = hxHue(clamp(vM.z + (k.z + big - 0.8) * 0.22, 0.0, 1.0)); hxE = tone * (k.x * 0.9 + k.y * 0.35 + k2.x * 1.0 + k2.y * 0.3 + vein * 0.5 + 0.012) * fl * (1.0 - 0.35 * smoothstep(0.55, 0.7, vM.z) * smoothstep(0.9, 0.8, vM.z)) * (1.0 + 4.0 * hxWave(vM.z) + 1.5 * min(hxKnock(P), 2.0)); hxA = mix(hxA, vec3(0.05, 0.10, 0.085), min(fl * (k.x + k2.x), 0.8)); }
        #endif
      }
      void main() {`)
      .replace('#include <map_fragment>', 'rockShade(); diffuseColor.rgb = hxA;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = hxR;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize((viewMatrix * vec4(hxN, 0.0)).xyz); vec3 nonPerturbedNormal = normal;')
      .replace('#include <normal_fragment_maps>', '')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += hxE * uFilmC.g * 1.5;')
      .replace('#include <aomap_fragment>', /* glsl */`
        float nk = 0.62 + 0.38 * clamp(dot(hxN, normalize(vNw)) * 1.6 - 0.6, 0.0, 1.0); vec3 hxI = hxLight(vL, vM.z) * nk; reflectedLight.indirectDiffuse *= hxO; reflectedLight.indirectSpecular *= hxO * mix(0.3, 1.0, vM.x); reflectedLight.indirectDiffuse += hxI * mix(1.0, hxO, 0.7) * BRDF_Lambert(material.diffuseColor) * 3.14159; reflectedLight.directDiffuse *= mix(1.0, hxO, 0.35);
        #ifdef SALT
        reflectedLight.indirectDiffuse *= 1.3;
        #endif`)
      .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = hxMist(gl_FragColor.rgb, length(vViewPosition));\n#include <tonemapping_fragment>');
  };
  if (salt) m.defines = { ...m.defines, SALT: 1 }; m.customProgramCacheKey = () => 'hollow-rock-' + !!salt; return m;
}
