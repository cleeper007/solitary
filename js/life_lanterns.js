// Lanterns: nodding stalks that stay buried by day, rise at dusk and hang a cold light over the ground. Shy of boots, jumps and lamps.
import * as THREE from 'three';
import { organic, glowMaterial, addMesh, instanced, rng, clamp, sst, damp, hourIn, lampLit, gust, shared } from './life_kit.js';

export const L = { // tuning
  dusk: 17.8, dawn: 5.5, spread: .45, rise: 2.6, open: 2.1, shut: .16, sink: .75,
  runR: 8.5, lopeR: 4.2, walkR: .34, jumpR: 7, landR: 9, lampR: 7.5, lampNear: 2.2, roverR: 15, wave: 4.6, decay: .84, near: 4.6, need: 4, time: 3,
};
const N_MAX = 128;

/* ------------------------------------------------------------------ shape ------------------------- */
const VERT = /* glsl */`
attribute vec4 iA, iB, iS, iL; // iL: bend x z (a spring on the cpu: wind, fright, the listener), turn of the head, breath of the colony
varying vec4 vK; varying vec4 vO; varying vec3 vAx; varying float vH;
struct Pose { vec3 o, d, s; float th0, k1, k2, L, b, nod, sc, ph, sink; };
vec2 arcP(float a, float k, float l) { return abs(k) < 0.01 ? vec2(sin(a), cos(a)) * l : vec2(cos(a) - cos(a + k * l), sin(a + k * l) - sin(a)) / k; }
Pose pose() {
  Pose p; p.sc = iA.w; p.ph = iB.y; float yaw = iB.x;
  yaw += iL.z;
  p.d = vec3(sin(yaw), 0.0, cos(yaw)); p.s = vec3(p.d.z, 0.0, -p.d.x);
  float op = iS.y; p.nod = smoothstep(0.0, 0.7, op); p.b = smoothstep(0.25, 1.0, op);
  float q = iS.w; // flinch
  p.th0 = 0.05 + 0.05 * sin(p.ph * 7.0) - q * 0.10;
  p.L = 0.50 * p.sc; p.k1 = (0.10 + 0.34 * p.nod + 0.03 * iL.w) / (p.L * 0.74);
  p.k2 = (0.12 + mix(0.0, 1.62 + 0.3 * sin(p.ph * 4.0), p.nod) - 0.05 * iL.w) / (p.L * 0.26);
  p.sink = (1.0 - iS.x) * (p.L + 0.19 * p.sc);
  p.o = iA.xyz - vec3(iB.z, 1.0, iB.w) * vec3(0.0, p.sink, 0.0);
  return p;
}
void along(Pose p, float u, out vec3 c, out vec3 t) { // stalk: 74 % gentle arc, 26 % neck
  float l1 = p.L * 0.74, l = u * p.L, a = p.th0; vec2 q;
  if (l <= l1) { q = arcP(a, p.k1, l); a += p.k1 * l; } else { q = arcP(a, p.k1, l1); a += p.k1 * l1; q += arcP(a, p.k2, l - l1); a += p.k2 * (l - l1); }
  float side = 0.035 * p.sc * sin(p.ph * 17.0) * sin(u * 3.0);
  c = p.o + p.d * q.x + vec3(0.0, q.y, 0.0) + p.s * side + vec3(iL.x, -0.5 * dot(iL.xy, iL.xy), iL.y) * p.L * u * u; t = normalize(p.d * sin(a) + vec3(0.0, cos(a), 0.0) + vec3(iL.x, 0.0, iL.y) * 1.6 * u);
}
vec3 surf(Pose p, vec3 tip, vec3 ax, vec3 n1, float u, float v) {
  float f = v * 6.28318, sc = p.sc; 
  if (position.z < 0.5) { // stalk
    vec3 c, t; along(p, u, c, t); vec3 a = normalize(cross(p.s, t)); float r = mix(0.0088, 0.0046, pow(u, 0.7)) * (1.0 + 0.9 * exp(-u * 16.0)) * (1.0 + 0.10 * sin(u * 46.0 + p.ph)) + 0.0035 * smoothstep(0.93, 1.0, u);
    return c + (a * cos(f) + p.s * sin(f)) * r * sc;
  }
  if (position.z < 1.5) { // hood
    float b = p.b, br = 0.5 + 0.5 * iL.w; f += (1.0 - b) * u * 1.5;
    float lob = 0.62 * cos(f * 6.0 + 0.5 * sin(f + p.ph)) + 0.38 * cos(f * 11.0 + p.ph * 3.0), psi = u * mix(1.28, 1.44, br * 0.4);
    float rc = 0.021 * pow(max(sin(3.1 * pow(u, 0.62) * 0.985), 0.0), 0.75) * (1.0 + 0.13 * lob * smoothstep(0.1, 0.5, u)) + 0.0045 * (1.0 - u), lc = 0.100 * u;
    float ro = 0.047 * sin(psi) + 0.026 * pow(u, 5.0) * (1.0 + 0.2 * br) + 0.0035 * (1.0 - u) + 0.0030 * lob * u * u, lo = 0.108 * (1.0 - cos(psi)) + 0.018 * u + 0.0070 * lob * pow(u, 6.0) + 0.0022 * sin(f * 23.0 + p.ph) * pow(u, 9.0) + 0.0030 * sin(f * 3.0 + p.ph) * iL.w * u * u;
    return tip + (ax * mix(lc, lo, b) + (n1 * cos(f) + p.s * sin(f)) * mix(rc, ro, b)) * sc;
  }
  if (position.z < 2.5) { // light organ
    float a = u * 3.1416, r = 0.0105 * sin(a) * (1.0 + 0.16 * cos(f * 5.0)) * (0.55 + 0.45 * p.b); return tip + (ax * (0.020 + 0.0155 * (1.0 - cos(a))) + (n1 * cos(f) + p.s * sin(f)) * r) * sc;
  }
  float k = position.z - 3.0, g = k * 0.8976 + 0.3, sp = (0.010 + 0.030 * u * p.b) * (0.8 + 0.2 * sin(k * 5.0)), w = 0.0007 * (1.0 - 0.5 * u) + 0.0017 * sqrt(max(0.0, 1.0 - pow((u - 0.94) / 0.055, 2.0))); // hanging threads with a bead
  float ln = (0.040 + mix(0.02, 0.075 + 0.018 * sin(k * 3.0 + p.ph * 9.0), p.b) * u); g += 0.14 * u * iL.w;
  vec3 dd = n1 * cos(g) + p.s * sin(g); vec3 hang = mix(ax, vec3(-0.5 * iL.x, -1.0, -0.5 * iL.y), 0.6 * u * p.nod); return tip + (hang * ln + dd * sp + (n1 * cos(f) + p.s * sin(f)) * w) * sc;
}
void lifeVertex(out vec3 P, out vec3 N) {
  Pose p = pose(); vec3 tip, ax; along(p, 1.0, tip, ax); vec3 n1 = normalize(cross(p.s, ax)); float u = position.x, v = position.y, e = 0.02, s = u > 0.5 ? -e : e;
  P = surf(p, tip, ax, n1, u, v); vec3 a = surf(p, tip, ax, n1, u + s, v) - P, b = surf(p, tip, ax, n1, u, v + e) - P; N = cross(b, a) * (s > 0.0 ? 1.0 : -1.0); float l = length(N); N = l > 1e-12 ? N / l : ax;
  if (position.z > 2.5) N = normalize(P - tip + vec3(0.0, 1e-4, 0.0));
  vK = vec4(u, v, position.z, p.b); vO = vec4(tip + ax * 0.034 * p.sc, iS.z); vAx = ax; vH = P.y - iA.y;
  if (iS.x < 0.004) P = vec3(0.0, -1e5, 0.0);
}`;
const FRAG = /* glsl */`
varying vec4 vK; varying vec4 vO; varying vec3 vAx; varying float vH;
void lifeShade(vec3 n, vec3 rd, vec3 back, inout vec3 col, inout float alpha, out vec3 glow) {
  const vec3 CORE = vec3(0.52, 1.0, 0.92), BODY = vec3(0.11, 0.47, 0.47), DEEP = vec3(0.03, 0.17, 0.23);
  float u = vK.x, g = vO.w, fr = 1.0 - abs(dot(n, rd));
  // light seen through the membrane: how closely this line of sight passes the organ
  vec3 rel = vO.xyz - cameraPosition; float t = dot(rel, rd), d = length(rel - rd * t), ds = distance(vLW, vO.xyz);
  float thru = exp(-d * d * 1900.0), near = exp(-ds * 24.0);
  float grain = vn(vLW.xz * 420.0 + vLW.y * 310.0);
  if (vK.z < 0.5) { // stalk: soil stained foot, glassy neck that carries the light down
    float str = 0.5 + 0.5 * sin(vK.y * 44.0); vec3 c = mix(vec3(0.30, 0.185, 0.115), vec3(0.46, 0.43, 0.36), smoothstep(0.02, 0.22, vH)); c = mix(c, vec3(0.44, 0.50, 0.46), smoothstep(0.55, 1.0, u));
    col = c * (0.82 + 0.18 * str) * (0.85 + 0.3 * grain); glow = g * 0.22 * (BODY * 0.30 * exp(-(1.0 - u) * 5.5) * (0.55 + 0.45 * fr) + DEEP * 0.10 * smoothstep(0.1, 0.9, u)) + back * col * 0.5;
  } else if (vK.z < 1.5) {
    float f = vK.y * 6.28318, vein = smoothstep(0.86, 1.0, cos(f * 6.0 + 3.14159)) * 0.8 * smoothstep(0.02, 0.2, u), fine = smoothstep(0.3, 1.0, sin(f * 48.0 + sin(u * 20.0) * 0.8)) * 0.5, rim = smoothstep(0.93, 1.0, u);
    col = mix(vec3(0.40, 0.44, 0.39), vec3(0.50, 0.55, 0.52), u) * (1.0 - 0.28 * vein - 0.10 * fine) * (0.9 + 0.2 * grain); col = mix(col, vec3(0.36, 0.25, 0.18), 0.45 * (1.0 - vK.w) * smoothstep(0.5, 0.0, u));
    float thin = mix(0.35, 1.0, smoothstep(0.0, 0.5, u)); vec3 body = mix(DEEP, BODY, clamp(near * 1.9, 0.0, 1.0));
    glow = g * 0.20 * (body * (0.045 + 1.25 * near * near + 0.35 * near) * thin + CORE * 1.15 * thru * mix(0.35, 1.0, vK.w)) * (1.0 - 0.5 * vein - 0.22 * fine) * (0.8 + 0.4 * vn(vec2(f * 5.0, u * 9.0))) * (1.0 - 0.45 * fr * fr); glow += g * mix(BODY, CORE, 0.25) * rim * 0.10; glow += back * vec3(0.62, 0.72, 0.60) * (1.0 - 0.4 * vein);
  } else if (vK.z < 2.5) { col = vec3(0.6, 0.66, 0.6); glow = CORE * g * (0.38 + 0.34 * (1.0 - fr)); }
  else { col = vec3(0.5, 0.55, 0.5); glow = g * 0.24 * mix(BODY * 0.55, CORE * 1.5, smoothstep(0.84, 0.92, u)) * mix(1.0, 0.6, u) * smoothstep(0.0, 0.25, vK.w); }
}`;
function body(q) { // one merged strip set; position = (u, v, part)
  const p = [], ix = [], grid = (nu, nv, part, f = x => x) => { const o = p.length / 3; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) p.push(f(i / nu), j / nv, part); for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = o + i * (nv + 1) + j, b = a + 1, c = a + nv + 1; ix.push(a, b, c, b, c + 1, c); } };
  const k = [0, 1, 1, 1][q]; grid(16 + k * 5, 6 + k, 0); grid(8 + k * 3, [42, 49, 56, 63][q], 1); grid(5, 8, 2); for (let i = 0; i < 7; i++) grid(9, 5, 3 + i, x => x < .45 ? x * 1.94 : .875 + (x - .45) * .227);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g;
}

/* ------------------------------------------------------------------ pool of light on the ground, and a speck in the air ---- */
const POOL_V = /* glsl */`
attribute vec4 aL; uniform sampler2D uSt; varying vec3 vC; varying vec2 vW;
void main() { vec4 s = texelFetch(uSt, ivec2(int(aL.x), 0), 0), b = texelFetch(uSt, ivec2(int(aL.x), 1), 0); vC = vec3(s.z, b.w, s.x); vW = aL.zw; gl_Position = s.z + b.w + s.x > 0.002 ? lay(position, 0.05) : vec4(2.0, 2.0, 2.0, 1.0); }`;
const POOL_F = /* glsl */`
varying vec3 vC; varying vec2 vW;
vec4 glowShade() {
  float r = length(vW); if (r > 1.0) discard; float e = (1.0 - r * r); e *= e; float n = vn(vLW.xz * 30.0), m = vn(vLW.xz * 170.0);
  vec3 c = vec3(0.13, 0.70, 0.98) * (exp(-r * r * 6.0) * 0.0120 + 0.0020) * vC.x * uGain;
  c += uAmb * vec3(-0.35, 0.85, 1.05) * (smoothstep(0.38, 0.8, n * 0.6 + m * 0.5) * exp(-r * r * 7.0) + 0.40 * exp(-r * r * 12.0)) * vC.y; // glow from below, between the grains
  return vec4(c * e, (exp(-r * r * 420.0) * 0.5 + exp(-r * r * 60.0) * 0.2 * (0.5 + n)) * (0.3 + 0.7 * vC.z) * e); // disturbed soil round the foot
}`;
const AIR_V = /* glsl */`
attribute vec4 aL; uniform sampler2D uSt; varying float vG; varying vec2 vW; // a speck that keeps a distant lantern visible as a point of light
void main() {
  vec4 s = texelFetch(uSt, ivec2(int(aL.x), 0), 0), b = texelFetch(uSt, ivec2(int(aL.x), 1), 0); vW = aL.zw; vec3 c = b.xyz; float d = distance(c, cameraPosition), r = max(0.13, d * uPx * 2.4); vG = s.z * min(1.0, pow(0.13 / r, 1.3)) * smoothstep(3.0, 16.0, d);
  vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); gl_Position = vG > 0.002 ? lay(c + (rt * aL.z + up * aL.w) * r, 0.12) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
const AIR_F = `varying float vG; varying vec2 vW; vec4 glowShade() { float r = dot(vW, vW); if (r > 1.0) discard; float e = (1.0 - r) * (1.0 - r); return vec4(vec3(0.17, 0.78, 0.68) * (exp(-r * 7.0) * 0.014 + exp(-r * 50.0) * 0.03) * e * vG, 0.0); }`;

/* ------------------------------------------------------------------ colony logic ------------------ */
export function createLanterns(G, group, Q, groundY, sites) {
  const T = G.terrain, all = [], cols = [];
  const st = new Float32Array(N_MAX * 2 * 4), stTex = new THREE.DataTexture(st, N_MAX, 2, THREE.RGBAFormat, THREE.FloatType); stTex.needsUpdate = true;
  const mat = organic({ key: 'lantern', vert: VERT, frag: FRAG, roughness: .62 }), uGain = { value: 1 }, pmat = glowMaterial({ vert: POOL_V, frag: 'uniform float uGain;' + POOL_F, uniforms: { uSt: { value: stTex }, uGain }, mul: true }), amat = glowMaterial({ vert: AIR_V, frag: AIR_F, uniforms: { uSt: { value: stTex } } });
  const geo = body(Q), nrm = new THREE.Vector3(), tmp = new THREE.Vector3();
  const good = (x, z, max) => { if (T.slope(x, z) > max) return false; tmp.set(x, groundY(x, z), z); const r = G.rocks?.nearest?.(x, z, 1.4); return !(r && Math.hypot(r.x - x, r.z - z) < r.size * .5 + .25); };

  function plant(def, seed) { // loose clumps: a few big ones with young around them
    const rnd = rng(seed), list = [], n = def.n, R = def.r, lim = def.slope ?? .38; let cx = def.x, cz = def.z;
    { let best = 1e9; for (let k = 0; k < 60; k++) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * (def.shift ?? 5), x = def.x + Math.cos(a) * d, z = def.z + Math.sin(a) * d; let s = 0; for (let i = 0; i < 6; i++) s += T.slope(x + Math.cos(i * 1.047) * R * .5, z + Math.sin(i * 1.047) * R * .5); s = s / 6 + d * .006; if (s < best) { best = s; cx = x; cz = z; } } }
    const clumps = Array.from({ length: Math.max(1, Math.round(n / 6)) }, (_, i) => { const a = i * 2.4 + rnd(), d = R * .72 * Math.sqrt((i + .3) / Math.max(1, n / 6)); return [cx + Math.cos(a) * d, cz + Math.sin(a) * d]; });
    for (let t = 0; t < 1500 && list.length < n; t++) {
      const c = clumps[t % clumps.length], a = rnd() * 6.283, d = R * .26 * Math.sqrt(-2 * Math.log(1 - rnd() * .96)), x = c[0] + Math.cos(a) * d, z = c[1] + Math.sin(a) * d, sc = list.length < clumps.length * 1.4 ? .98 + rnd() * .24 : .56 + rnd() * .48;
      if (!good(x, z, lim) || list.some(q => Math.hypot(q.x - x, q.z - z) < .17 + .22 * Math.min(sc, q.sc))) continue;
      list.push({ x, z, sc });
    }
    return { list, cx, cz };
  }
  for (const s of sites) {
    const { list, cx, cz } = plant(s, 7717 + cols.length * 131), rnd = rng(99 + cols.length); if (!list.length || all.length + list.length > N_MAX) continue;
    const g = instanced(geo, { iA: [4], iB: [4], iS: [4, true], iL: [4, true] }, list.length), C = { id: s.id, x: cx, z: cz, lone: !!s.lone, list, on: false, first: all.length, state: g.attributes.iS, pose: g.attributes.iL, r: 0 };
    const pos = [], al = [], ix = [], ap = [], aa = [], ai = [], NR = 5, NS = 12;
    list.forEach((q, i) => {
      q.y = groundY(q.x, q.z); T.normal(q.x, q.z, nrm, .3); q.i = i; q.k = C.first + i; q.C = C; q.yaw = Math.atan2(nrm.x, nrm.z) + (rnd() - .5) * 3.4; q.ph = rnd() * 6.283; q.dc = Math.hypot(q.x - cx, q.z - cz); q.rn = rnd();
      Object.assign(q, { rise: 0, open: 0, glow: 0, seep: 0, quiver: 0, calm: 0, alarmAt: -1, alarmS: 0, lag: 0, rv: 0, bx: 0, bz: 0, ux: 0, uz: 0, turn: 0, tv: 0, sx: 0, sz: 0, heardAt: -1, hx: 0, hz: 0, rung: true }); C.r = Math.max(C.r, Math.hypot(q.x - cx, q.z - cz));
      g.attributes.iA.setXYZW(i, q.x, q.y - .004, q.z, q.sc); g.attributes.iB.setXYZW(i, q.yaw, q.ph, nrm.x, nrm.z);
      // ground disc follows the real relief, offset to where the hood hangs
      const o = pos.length / 3, R = .62 * (.6 + .5 * q.sc), ox = q.x + Math.sin(q.yaw) * .1 * q.sc, oz = q.z + Math.cos(q.yaw) * .1 * q.sc; q.lx = ox; q.lz = oz; q.ly = q.y + .31 * q.sc;
      for (let a = 0; a <= NR; a++) for (let b = 0; b < (a ? NS : 1); b++) { const w = b / NS * 6.28318, r = Math.pow(a / NR, 1.25), x = ox + Math.cos(w) * r * R, z = oz + Math.sin(w) * r * R; pos.push(x, groundY(x, z) + .008, z); al.push(q.k, 0, Math.cos(w) * r, Math.sin(w) * r); }
      const id = (a, b) => o + (a ? 1 + (a - 1) * NS + b % NS : 0); for (let b = 0; b < NS; b++) { ix.push(id(0, 0), id(1, b), id(1, b + 1)); for (let a = 1; a < NR; a++) ix.push(id(a, b), id(a + 1, b), id(a, b + 1), id(a, b + 1), id(a + 1, b), id(a + 1, b + 1)); }
      const h = ap.length / 3; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ap.push(q.x, q.y, q.z); aa.push(q.k, 1, a, b); } ai.push(h, h + 1, h + 2, h, h + 2, h + 3);
      st.set([q.lx, q.ly, q.lz, 0], (N_MAX + q.k) * 4); all.push(q);
    });
    list.forEach(q => { const e = q.dc / Math.max(C.r, .5); q.lag = .8 * e + .2 * q.rn; q.off = (.85 * e + .15 * q.rn) * L.spread; }); // everything starts in the heart of the colony and spreads
    list.forEach(q => { q.near = list.filter(o => o !== q).map(o => [o, Math.hypot(o.x - q.x, o.z - q.z)]).filter(o => o[1] < 2.3).sort((a, b) => a[1] - b[1]); });
    const flat = (p, a, i) => { const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); h.setAttribute('aL', new THREE.Float32BufferAttribute(a, 4)); h.setIndex(i); return h; };
    C.mesh = addMesh(group, g, mat, 'lanterns', 2); C.pool = addMesh(group, flat(pos, al, ix), pmat, 'lanternPools', 1); C.air = addMesh(group, flat(ap, aa, ai), amat, 'lanternAir', 4); C.show = v => { C.mesh.visible = C.pool.visible = C.air.visible = v; }; C.show(false); cols.push(C);
  }

  /* --- fear */
  let now = 0, sndO = 0, sndC = 0, face = 0, progress = 0, idle = true;
  /** fx, fz: where the fright comes from, so it can shrink away from it */
  const scare = (q, s, at, fx, fz) => { if (q.alarmAt >= 0 && q.alarmAt <= at && q.alarmS >= s) return; if (q.calm > 0 && q.open < .02 && s <= q.fear) { q.calm = Math.max(q.calm, 2.2 + 2.5 * q.lag); return; } q.alarmAt = at; q.alarmS = s; const dx = q.x - fx, dz = q.z - fz, d = Math.hypot(dx, dz) || 1; q.sx = dx / d; q.sz = dz / d; };
  function shock(x, z, r, s = 1) { for (const C of cols) if (C.on) for (const q of C.list) { const d = Math.hypot(q.x - x, q.z - z); if (d < r) scare(q, s * (1 - .55 * d / r), now + d / 9, x, z); } }
  function startle(q) {
    const s = q.alarmS; q.alarmAt = -1; if (q.rise < .03 && q.calm > 0) { q.calm = Math.max(q.calm, 2 + 4 * s); return; }
    q.fear = s; q.calm = 2.4 + s * 5 + q.lag * 2; q.quiver = 1; q.ux += q.sx * 2.4 * s; q.uz += q.sz * 2.4 * s;
    if (q.open > .15 && now > sndC) { sndC = now + .07; G.audio?.play?.('lantern_close', { pos: { x: q.x, y: q.y + .3, z: q.z }, rate: 1.25 - .35 * q.sc, vol: .35 + .65 * s }); }
    const k = s * L.decay; if (k > .3) for (const [o, d] of q.near) if (o.calm < .5 || o.open > .1) scare(o, k * (1 - .12 * d), now + d / L.wave, q.x, q.z);
  }
  G.events.on('land', e => { const p = e?.pos ?? G.player?.pos; if (p && !idle) shock(p.x, p.z, L.landR * clamp((e?.speed ?? 2) / 3, .6, 1.4), 1); });
  G.events.on('jump', () => { const p = G.player?.pos; if (p && !idle) shock(p.x, p.z, L.jumpR, .9); });
  function senses(P) { // what the player and the rover are doing to this patch of ground right now
    const R = G.rover, px = P.pos.x, pz = P.pos.z, sp = P.speed ?? 0, foot = !P.seated && !P.indoors, jet = foot && G.explore?.jet?.on && P.pos.y - T.height(px, pz) < 7, r = jet ? 7 : !foot || !P.grounded ? 0 : sp > 3.6 ? L.runR : sp > 1.75 ? L.lopeR : sp > .25 ? L.walkR : 0, lamp = foot && P.lamps, yaw = P.look?.w ? P.look.yaw : P.yaw, lx = Math.sin(yaw), lz = Math.cos(yaw);
    const rv = R?.pos && Math.abs(R.speed ?? 0) > .4 ? L.roverR : 0, rl = R?.headlights ? 1 : 0, rx = Math.sin(R?.yaw ?? 0), rz = Math.cos(R?.yaw ?? 0);
    for (const C of cols) if (C.on) for (const q of C.list) {
      const dx = q.x - px, dz = q.z - pz, d = Math.hypot(dx, dz);
      if (d < r) scare(q, r === L.walkR ? .36 : 1 - .5 * d / r, now + d * .02, px, pz);
      if (lamp && (d < L.lampNear || (d < L.lampR && (dx * lx + dz * lz) > d * .84))) scare(q, .8 - .35 * d / L.lampR, now + d * .06, px, pz);
      if (rv || rl) { const ex = q.x - R.pos.x, ez = q.z - R.pos.z, e = Math.hypot(ex, ez); if (e < rv || (rl && e < 24 && ex * rx + ez * rz > e * .86)) scare(q, 1, now + e * .025, R.pos.x, R.pos.z); }
    }
  }

  const api = {
    all, cols, L, get progress() { return progress; }, shock,
    openNear: 0,
    listen(pos) { for (const q of all) { const dx = q.x - pos.x, dz = q.z - pos.z, d = Math.hypot(dx, dz) || 1; q.heardAt = now + d / 24; q.hx = dx / d; q.hz = dz / d; q.rung = false; } },
    reset() { for (const q of all) { q.rise = q.open = q.glow = q.seep = q.rv = q.bx = q.bz = q.ux = q.uz = q.turn = q.tv = 0; q.calm = 0; q.alarmAt = q.heardAt = -1; } },
    nearest(p) { let b = null, bd = 1e9; for (const q of all) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; b = q; } } return b && { x: b.x, y: b.y, z: b.z, d: bd }; },
    update(dt, alive, P) {
      const eye = G.camera.position, h = G.time.hour; now += dt; let any = false;
      for (const C of cols) {
        let on = alive && Math.hypot(C.x - P.pos.x, C.z - P.pos.z) < 200 + C.r; if (on !== C.on) { C.on = on; C.fresh = true; }
        if (!on) { if (C.mesh.visible) C.show(false); } else any = true;
      }
      idle = !any; api.openNear = 0; if (!any) { progress = 0; return; }
      if (dt > 0) senses(P);
      let up = 0, near = 0;
      for (const C of cols) if (C.on) {
        let vis = 0; const F = C.pose.array;
        for (const q of C.list) {
          const night = hourIn(h, L.dusk + q.off, L.dawn + q.off * .6), d = Math.hypot(q.x - P.pos.x, q.z - P.pos.z);
          if (C.fresh) { q.rise = q.open = night ? 1 : 0; q.calm = 0; q.alarmAt = -1; }
          if (q.alarmAt >= 0 && now >= q.alarmAt) { if (night || q.rise > .01) startle(q); else q.alarmAt = -1; }
          if (q.calm > 0) q.calm -= dt;
          const was = q.open;
          if (q.calm > 0) { // shut first, then go under: a mild scare only makes it duck
            q.open = Math.max(0, q.open - dt / L.shut); const low = q.fear > .5 ? 0 : .5; if (q.open < .25 && q.rise > low) q.rv = damp(q.rv, -(.5 + q.rise) / L.sink, 14, dt), q.rise = Math.max(low, q.rise + q.rv * dt); else q.rv = 0;
          } else if (night) { // the tip comes up, waits to see if it is safe, then the rest of it
            const peek = 1 - .8 * sst(.16, .24, q.rise) * (1 - sst(.24, .36, q.rise)); q.rv = damp(q.rv, peek * (.45 + 1.35 * (1 - q.rise)) / (L.rise * (.75 + .5 * q.lag)), 5, dt); q.rise = Math.min(1, q.rise + q.rv * dt); if (q.rise > .82) q.open = Math.min(1, q.open + dt / (L.open * (.8 + .5 * q.lag))); } else { q.open = Math.max(0, q.open - dt / 1.6); if (q.open < .2) { q.rv = damp(q.rv, -1 / 3.5, 4, dt); q.rise = Math.max(0, q.rise + q.rv * dt); } }
          if (was < .3 && q.open >= .3 && d < 14 && now > sndO) { sndO = now + .22; G.audio?.play?.('lantern_open', { pos: { x: q.x, y: q.y + .3, z: q.z }, rate: 1.3 - .4 * q.sc, vol: .8 }); }
          q.quiver = Math.max(0, q.quiver - dt * 2.4);
          // stalk: leans with the gust that is passing, rings after a fright or a thump in the ground, and bends towards somebody it has got used to
          if (!q.rung && now >= q.heardAt) { q.rung = true; q.ux += q.hx * .9; q.uz += q.hz * .9; }
          const wl = gust(q.x, q.z) * (q.calm > 0 ? .15 : .6), W = shared.uWind.value, near1 = face * (1 - sst(3, 6.5, d)) * q.open, px = (P.pos.x - q.x) / (d || 1), pz = (P.pos.z - q.z) / (d || 1), om = 5.4 - 1.4 * q.sc, k0 = om * om, c0 = .5 * om;
          q.ux += ((W.x * wl + px * .16 * near1 - q.bx) * k0 - q.ux * c0) * dt; q.uz += ((W.y * wl + pz * .16 * near1 - q.bz) * k0 - q.uz * c0) * dt; q.bx = clamp(q.bx + q.ux * dt, -.55, .55); q.bz = clamp(q.bz + q.uz * dt, -.55, .55);
          { const a = Math.atan2(px, pz) - q.yaw, want = near1 > .01 ? Math.atan2(Math.sin(a), Math.cos(a)) * .85 * near1 : 0; q.tv = damp(q.tv, clamp((want - q.turn) * 2, -.9, .9), 4, dt); q.turn += q.tv * dt; }
          // light: one slow breath that leaves the heart of the colony and runs out to its edge, a passing answer to the listener, and a shared beat while it is getting used to the player
          const br = Math.sin(now * .85 - q.dc * .9), own = .80 + .20 * br, beat = .78 + .5 * Math.pow(.5 + .5 * Math.sin(now * 2.1 - d * .9), 3), heard = q.heardAt < 0 ? 0 : Math.max(0, 1 - Math.abs(now - q.heardAt - .25) / (now < q.heardAt + .25 ? .35 : 1.3));
          const e = sst(.05, .95, q.open), age = now - q.heardAt; q.glow = damp(q.glow, e * ((1 - face) * own + face * beat) * (.75 + .3 * q.sc) * (1 + 2.1 * heard), q.calm > 0 ? 22 : 9, dt);
          q.seep = q.heardAt < 0 || age < 0 ? 0 : sst(0, .5, age) * (1 - sst(7, 12, age)) * (.72 + .28 * Math.sin(now * 2.2 - d * .25)) * (1 - e) * (night ? 1.8 : 1.5) + (night && q.calm > 0 ? .0 : 0);
          if (q.open > .7) { if (d < L.near) near++; } if (q.rise > .004) up++; if (q.rise > .004 || q.seep > .002) vis = 1;
          const o = q.i * 4, a = C.state.array; a[o] = q.rise < 1 ? 1 - Math.pow(1 - q.rise, 1.6) : 1; a[o + 1] = q.open; a[o + 2] = q.glow; a[o + 3] = q.quiver * q.quiver * (3 - 2 * q.quiver); F[o] = q.bx; F[o + 1] = q.bz; F[o + 2] = q.turn; F[o + 3] = br;
          const k = q.k * 4; st[k] = a[o]; st[k + 1] = q.open; st[k + 2] = q.glow * (1 - .93 * lampLit(q.x, q.y, q.z)); const w = (N_MAX + q.k) * 4; st[w + 1] = q.ly - (1 - a[o]) * .5; st[w + 3] = q.seep;
        }
        C.fresh = false; C.show(!!vis); if (vis) { C.state.needsUpdate = C.pose.needsUpdate = true; stTex.needsUpdate = true; }
      }
      api.openNear = near; api.up = up;
      const calm = !P.lamps && P.speed < 1.7 && !P.seated && near >= L.need; progress = clamp(progress + (calm ? dt : -dt * .8), 0, L.time + .6);
      face = damp(face, clamp(progress / L.time * 1.15), 1.6, dt);
    },
    /** weighted middle of the light near (x,z), leaving out what is already covered by spot `not` */
    spot(x, z, out, not) { let w = 0, sx = 0, sy = 0, sz = 0, g = 0; for (const C of cols) if (C.on && C.mesh.visible) for (const q of C.list) { if (q.glow < .01) continue; const d2 = (q.x - x) ** 2 + (q.z - z) ** 2; let k = q.glow / (1 + d2 * d2 / 90); if (not) k *= 1 - Math.exp(-((q.x - not.x) ** 2 + (q.z - not.z) ** 2) / 9); w += k; sx += q.lx * k; sy += q.ly * k; sz += q.lz * k; if (!not || (q.x - not.x) ** 2 + (q.z - not.z) ** 2 > 6) g += q.glow * Math.exp(-d2 / 30); } if (w < 1e-4) return 0; out.set(sx / w, sy / w + .12, sz / w); return g; },
  };
  return api;
}
