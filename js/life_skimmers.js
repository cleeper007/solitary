// Skimmers: palm sized plates that ride the ripple crests at night in small companies. They bolt from boots and wheels and cannot resist a still lamp.
import * as THREE from 'three';
import { organic, glowMaterial, addMesh, instanced, rng, clamp, damp, sst, hourIn, lampLit } from './life_kit.js';

export const K = { from: 19.5, to: 5, groups: 4, per: 6, leash: 30, glide: .62, flee: 3.6, runR: 8, lopeR: 5, walkR: 1.5, roverR: 16, still: 3, call: 34, max: 9, settleR: 5.6, hold: 1.1 };
const VERT = /* glsl */`
attribute vec4 iA, iB, iC; varying vec4 vK; varying vec3 vQ;
vec3 plate(float u, float f, float part) { // local metres: x right, y up, z forward
  float s = sin(f), c = cos(f), run = iB.y, still = iB.z, beat = sin(f * 2.0 - uT * (5.0 + 20.0 * run) + iC.z) ;
  float rx = 0.040 * (1.0 - 0.10 * c), rz = 0.050 * (1.0 + 0.10 * c * c); float e = u * u;
  vec3 p = vec3(s * rx * u, 0.0, c * rz * u); p.z -= 0.006 * exp(-pow(s * 3.2, 2.0)) * step(c, 0.0) * u; // notch at the tail
  p.y = 0.0135 * pow(max(1.0 - e, 0.0), 0.8) + 0.0028 * exp(-pow(p.x * 260.0, 2.0)) * (1.0 - e) * (0.75 + 0.25 * sin(p.z * 420.0)) + 0.0035;
  p.y += e * (0.0030 + 0.006 * run) * beat * (1.0 - 0.75 * still) - still * 0.0025 * e; return p;
}
void lifeVertex(out vec3 P, out vec3 N) { // iA pos, emerge; iB yaw, speed, settled, glow; iC normal x/z, phase, scale
  float part = position.z, f = position.y * 6.28318, u = position.x; vec3 p, n;
  if (part < 0.5) { p = plate(u, f, 0.0); vec3 a = plate(u > 0.5 ? u - 0.05 : u + 0.05, f, 0.0) - p, b = plate(u, f + 0.1, 0.0) - p; n = cross(b, a) * (u > 0.5 ? 1.0 : -1.0); n = length(n) > 1e-12 ? normalize(n) : vec3(0.0, 1.0, 0.0); if (n.y < 0.0) n = -n; if (u < 0.02) n = vec3(0.0, 1.0, 0.0); }
  else if (part < 1.5) { // fringe: a comb of stiff hairs under the rim, beating in a wave
    float k = floor(u * 0.5), tip = mod(u, 2.0), g = position.y * 6.28318; vec3 r = plate(0.97, g, 0.0); float beat = sin(g * 2.0 - uT * (6.0 + 24.0 * iB.y) + iC.z); vec3 o = normalize(vec3(sin(g), 0.0, cos(g))); 
    float len = 0.0135 + 0.0035 * sin(g * 7.0) + 0.0035 * sin(g * 41.0); p = r + tip * (o * len * (0.9 + 0.2 * beat) + vec3(0.0, -0.003 + 0.004 * beat * (1.0 - iB.z), -0.003 * beat)); n = vec3(0.0, 1.0, 0.0); u = 1.0 + tip; }
  else { float s = part > 2.5 ? 1.0 : -1.0, a = s * 0.20 + 0.22 * sin(uT * (1.2 + 7.0 * iB.y) - u * 3.0 + iC.z + s); p = vec3(sin(a) * 0.060 * u + s * 0.006, 0.0045 + 0.002 * sin(u * 3.0), -0.044 - cos(a) * 0.060 * u); p.x += (position.y - 0.5) * 0.0024 * (1.0 - 0.8 * u); n = vec3(0.0, 1.0, 0.0); u = 2.5 + u; }
  p *= iC.w; float c = cos(iB.x), s2 = sin(iB.x); vec3 up = vec3(iC.x, sqrt(max(0.0, 1.0 - iC.x * iC.x - iC.y * iC.y)), iC.y), fw = normalize(vec3(s2, 0.0, c) - up * dot(vec3(s2, 0.0, c), up)), rt = cross(up, fw);
  P = iA.xyz + rt * p.x + up * (p.y - (1.0 - iA.w) * 0.03) + fw * p.z; N = normalize(rt * n.x + up * n.y + fw * n.z); vK = vec4(u, position.y, iC.z, iB.w); vQ = p / iC.w; if (iA.w < 0.01) P = vec3(0.0, -1e5, 0.0);
}`;
const FRAG = /* glsl */`
varying vec4 vK; varying vec3 vQ;
void lifeShade(vec3 n, vec3 rd, vec3 back, inout vec3 col, inout float alpha, out vec3 glow) {
  float u = vK.x, f = vK.y * 6.28318, g = vK.w; const vec3 E = vec3(0.20, 0.62, 0.80);
  float rib = pow(abs(sin(f * 9.0)), 0.5), mot = vn(vQ.xz * 260.0 + vK.z * 9.0), fine = vn(vQ.xz * 1300.0);
  vec3 sand = mix(vec3(0.040, 0.030, 0.026), vec3(0.120, 0.080, 0.054), smoothstep(0.3, 0.75, mot)); sand = mix(sand, vec3(0.018, 0.017, 0.018), smoothstep(0.50, 0.75, vn(vQ.zx * 150.0 + 4.0 + vK.z)) * 0.7) * (0.8 + 0.4 * fine);
  float margin = smoothstep(0.62, 0.95, u); col = mix(sand * mix(0.72, 1.0, mix(1.0, rib, smoothstep(0.15, 0.5, u))), vec3(0.40, 0.39, 0.34), smoothstep(0.80, 0.97, u) * 0.7);
  float chase = pow(0.5 + 0.5 * sin(f - uT * 2.1 + vK.z), 3.0); glow = E * g * 0.45 * (exp(-pow((u - 0.95) / 0.038, 2.0)) * (0.10 + 0.80 * chase) * step(u, 1.001) + 0.035 * margin) + back * col * margin;
  if (u > 1.0) { float t = u < 2.25 ? u - 1.0 : (u - 2.5); col = mix(vec3(0.16, 0.12, 0.09), vec3(0.62, 0.58, 0.50), t); glow = E * 0.5 * g * (u < 2.25 ? 0.26 * (1.0 - 0.7 * t) * (0.12 + chase) : 0.5 * smoothstep(0.8, 1.0, t)); }
}`;
const GLOW_V = /* glsl */`
attribute vec4 iA, iB, iC; attribute float iD; varying vec3 vC; varying vec2 vW;
void main() { vW = position.xy; float R = 0.20 * iC.w; vec3 up = vec3(iC.x, sqrt(max(0.0, 1.0 - iC.x * iC.x - iC.y * iC.y)), iC.y), a = normalize(cross(up, vec3(0.0, 0.0, 1.0))), b = cross(a, up); float d = distance(iA.xyz, cameraPosition); R = max(R, d * uPx * 2.0); vC = vec3(iD * min(1.0, pow(0.20 * iC.w / R, 1.3)), iA.w, iC.w * 0.060 / R);
  gl_Position = iA.w > 0.01 ? lay(iA.xyz + (a * position.x + b * position.y) * R + up * 0.006, 0.012) : vec4(2.0, 2.0, 2.0, 1.0); }`;
const GLOW_F = /* glsl */`varying vec3 vC; varying vec2 vW; vec4 glowShade() { float r = length(vW); if (r > 1.0) discard; float e = (1.0 - r * r) * (1.0 - r * r), q = r / max(vC.z, 0.05); return vec4(vec3(0.22, 0.80, 1.0) * vC.x * 0.0085 * e, vC.y * 0.88 * exp(-q * q * q * 0.55) * e); }`;
const TRAIL_V = `attribute vec3 aT; varying vec3 vC; void main() { vC = aT; gl_Position = uT - aT.z < 30.0 ? lay(position, 0.015) : vec4(2.0, 2.0, 2.0, 1.0); }`;
const TRAIL_F = `varying vec3 vC; vec4 glowShade() { float a = abs(vC.x), age = clamp((uT - vC.z) / 30.0, 0.0, 1.0), groove = exp(-pow((a - 0.62) / 0.16, 2.0)) + 0.35 * exp(-pow(a / 0.10, 2.0)), n = vn(vLW.xz * 130.0); return vec4(0.0, 0.0, 0.0, groove * (0.34 + 0.3 * n) * vC.y * pow(1.0 - age, 1.4)); }`;

export function createSkimmers(G, group, Q, groundY, home) {
  const T = G.terrain, rnd = rng(3141), N = K.groups * K.per, S = [], comp = [];
  const bp = [], bi = []; { const NR = [5, 7, 8, 9][Q], NS = [20, 30, 36, 40][Q]; for (let i = 0; i <= NR; i++) for (let j = 0; j <= NS; j++) bp.push(Math.pow(i / NR, .8), j / NS, 0); for (let i = 0; i < NR; i++) for (let j = 0; j < NS; j++) { const a = i * (NS + 1) + j, b = a + NS + 1; bi.push(a, b, a + 1, a + 1, b, b + 1); }
    const H = [84, 110, 130, 150][Q]; for (let i = 0; i < H; i++) { const o = bp.length / 3, w = .17 / H; bp.push(0, i / H - w, 1, 0, i / H + w, 1, 1, i / H + w * .2, 1); bi.push(o, o + 1, o + 2); }
    for (const p of [2, 3]) { const o = bp.length / 3; for (let i = 0; i <= 5; i++) bp.push(i / 5, 0, p, i / 5, 1, p); for (let i = 0; i < 5; i++) { const a = o + i * 2; bi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } }
  const base = new THREE.BufferGeometry(); base.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); base.setIndex(bi);
  const g = instanced(base, { iA: [4, true], iB: [4, true], iC: [4, true], iD: [1, true] }, N), A = g.attributes;
  const qd = new THREE.BufferGeometry(); qd.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); qd.setIndex([0, 1, 2, 0, 2, 3]);
  const gq = new THREE.InstancedBufferGeometry(); gq.index = qd.index; gq.setAttribute('position', qd.attributes.position); for (const k of ['iA', 'iB', 'iC', 'iD']) gq.setAttribute(k, A[k]); gq.instanceCount = N;
  const TN = [700, 1000, 1400, 1800][Q], tp = new Float32Array(TN * 12), ta = new Float32Array(TN * 12).fill(-1e3), ti = []; for (let i = 0; i < TN; i++) ti.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
  const gt = new THREE.BufferGeometry(); gt.setAttribute('position', new THREE.BufferAttribute(tp, 3).setUsage(THREE.DynamicDrawUsage)); gt.setAttribute('aT', new THREE.BufferAttribute(ta, 3).setUsage(THREE.DynamicDrawUsage)); gt.setIndex(ti); let th = 0;
  const trails = addMesh(group, gt, glowMaterial({ vert: TRAIL_V, frag: TRAIL_F }), 'skimmerTrails', 1), glow = addMesh(group, gq, glowMaterial({ vert: GLOW_V, frag: GLOW_F, mul: true }), 'skimmerGlow', 1), mesh = addMesh(group, g, organic({ key: 'skimmer', vert: VERT, frag: FRAG, dynamic: true, roughness: .55 }), 'skimmers', 2); const show = v => { mesh.visible = glow.visible = trails.visible = v; }; show(false);
  for (let c = 0; c < K.groups; c++) { const a = c / K.groups * 6.283 + rnd(), r = 5 + rnd() * 12; comp.push({ x: home.x + Math.cos(a) * r, z: home.z + Math.sin(a) * r, dir: rnd() < .5 ? 1 : -1, t: rnd() * 8, rest: 0 }); }
  for (let i = 0; i < N; i++) { const c = comp[i % K.groups]; S.push({ i, c, x: c.x + (rnd() - .5) * 3, z: c.z + (rnd() - .5) * 3, y: 0, vx: 0, vz: 0, yaw: rnd() * 6.283, nx: 0, nz: 0, gx: 0, gz: 0, hd: 0, out: 0, off: rnd() * .6, mode: 'glide', t: rnd() * 6, slot: -1, set: 0, glow: 0, sc: 1.22 + rnd() * .48, ph: rnd() * 6.283, tx: 0, tz: 0, run: 0, wary: 0 }); }
  const nrm = new THREE.Vector3(), detail = (x, z) => T.height(x, z) - T.baseHeight(x, z);
  function sense(s) { const e = .3, h = detail(s.x, s.z); s.hd = h; s.gx = (detail(s.x + e, s.z) - h) / e; s.gz = (detail(s.x, s.z + e) - h) / e; T.normal(s.x, s.z, nrm, .07); s.nx = nrm.x; s.nz = nrm.z; }
  function mark(s, x0, z0) { // one short piece of the double scratch the fringe leaves
    const dx = s.x - x0, dz = s.z - z0, l = Math.hypot(dx, dz) || 1, w = .036 * s.sc, k = Math.min(1, .55 + s.run * .5), o = th * 12; th = (th + 1) % TN; let j = o;
    for (let n = 0; n < 4; n++) { const x = n < 2 ? x0 : s.x, z = n < 2 ? z0 : s.z, e = n & 1 ? 1 : -1, px = x - dz / l * w * e, pz = z + dx / l * w * e; tp[j] = px; tp[j + 1] = groundY(px, pz) + .004; tp[j + 2] = pz; ta[j] = e; ta[j + 1] = k; ta[j + 2] = clock; j += 3; }
    gt.attributes.position.addUpdateRange(o, 12); gt.attributes.aT.addUpdateRange(o, 12); gt.attributes.position.needsUpdate = gt.attributes.aT.needsUpdate = true;
  }
  let clock = 0, stillT = 0, recT = 0, on = false, pulseT = 99, px = 0, pz = 0, settled = 0, snd = 0, tick = 0, pool = 2;
  const bolt = (s, ax, az, k = 1) => { const dx = s.x - ax, dz = s.z - az, d = Math.hypot(dx, dz) || 1, a = Math.atan2(dx / d, dz / d) + (rnd() - .5) * 1.5, r = (4 + rnd() * 4) * k; s.mode = 'flee'; s.slot = -1; s.t = .7 + rnd() * .9 * k; s.tx = s.x + Math.sin(a) * r; s.tz = s.z + Math.cos(a) * r; s.wary = 5 + rnd() * 4; if (clock > snd) { snd = clock + .16; G.audio?.play?.('skimmer', { pos: { x: s.x, y: s.y, z: s.z }, rate: .9 + rnd() * .5 }); } };
  return {
    S, comp, K, mesh, get settled() { return settled; }, get progress() { return recT; }, get pool() { return pool; }, get stillT() { return stillT; },
    listen(pos) { pulseT = -Math.hypot(pos.x - home.x, pos.z - home.z) / 24; },
    nearest(p) { let b = null, bd = 1e9; for (const s of S) { const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < bd) { bd = d; b = s; } } return b && { x: b.x, y: b.y || groundY(b.x, b.z), z: b.z, d: bd }; },
    update(dt, alive, P, uT) {
      clock = uT; const h = G.time.hour, was = on, d0 = Math.hypot(P.pos.x - home.x, P.pos.z - home.z), night = hourIn(h, K.from, K.to); on = alive && d0 < 150 && (night || S.some(s => s.out > .01)); if (on !== was) { show(on); gt.attributes.position.clearUpdateRanges(); gt.attributes.aT.clearUpdateRanges(); }
      if (!on) { stillT = recT = settled = 0; return; } if (dt <= 0) return; gt.attributes.position.clearUpdateRanges(); gt.attributes.aT.clearUpdateRanges();
      tick++; pulseT += dt; const fresh = !was, foot = !P.seated && !P.indoors, sp = P.speed, lamp = foot && P.lamps, pulse = pulseT > 0 && pulseT < 3 ? sst(0, .2, pulseT) * (1 - sst(.3, 3, pulseT)) : 0;
      const moved = Math.hypot(P.pos.x - px, P.pos.z - pz) > 1.2; if (sp > .2 || !lamp || moved || !P.grounded) { stillT = 0; px = P.pos.x; pz = P.pos.z; } else stillT += dt;
      const R = G.rover, rov = R?.pos && Math.abs(R.speed ?? 0) > .5, yaw = P.look?.w ? P.look.yaw : P.yaw, call = stillT > K.still; let taken = 0; settled = 0;
      if (call) { const e = P.lampLight?.matrixWorld.elements, q = P.lampLight?.target?.matrixWorld.elements; if (e && q) { const a = Math.atan2(e[13] - q[13], Math.hypot(e[12] - q[12], e[14] - q[14])); pool = damp(pool, clamp(1.85 / Math.tan(clamp(a + .23, .28, 1.4)), .8, 3.8), .5, dt); } } // near edge of the lamp's pool
      for (const c of comp) { c.t -= dt; if (c.t < 0) { c.t = 5 + rnd() * 9; if (rnd() < .22) c.dir *= -1; c.rest = rnd() < .3 ? 1.5 + rnd() * 2.5 : 0; } if (c.rest > 0) c.rest -= dt; c.sx = c.sz = c.vx = c.vz = c.n = 0; }
      for (const s of S) { if (s.slot >= 0) taken++; const c = s.c; if (s.mode === 'glide') { c.sx += s.x; c.sz += s.z; c.vx += s.vx; c.vz += s.vz; c.n++; } }
      for (const s of S) {
        if (fresh) { s.out = night && hourIn(h, K.from + s.off, K.to - s.off) ? 1 : 0; s.y = groundY(s.x, s.z); sense(s); s.lx = s.x; s.lz = s.z; } else if ((tick + s.i) % 4 === 0) sense(s);
        const want = hourIn(h, K.from + s.off, K.to - s.off) ? 1 : 0; s.out = clamp(s.out + (want ? dt / 1.6 : -dt / 2.2)); if (s.out <= 0) { A.iA.array[s.i * 4 + 3] = 0; continue; }
        const dx = P.pos.x - s.x, dz = P.pos.z - s.z, d = Math.hypot(dx, dz) || 1; s.t -= dt; s.wary = Math.max(0, s.wary - dt);
        // fear
        if (foot && s.mode !== 'flee') { const r = sp > 3.6 || !P.grounded ? K.runR : sp > 1.75 ? K.lopeR : 0; if (d < r && P.grounded) bolt(s, P.pos.x, P.pos.z); else if (d < r * .5) bolt(s, P.pos.x, P.pos.z); else if (sp > .25 && d < K.walkR && s.mode !== 'shy') { s.mode = 'shy'; s.slot = -1; s.t = .5 + rnd() * .5; s.tx = s.x - dx / d * 1.7 + (rnd() - .5); s.tz = s.z - dz / d * 1.7 + (rnd() - .5); } }
        if (rov && s.mode !== 'flee' && Math.hypot(R.pos.x - s.x, R.pos.z - s.z) < K.roverR) bolt(s, R.pos.x, R.pos.z, 1.8);
        // a still lamp
        if (call && s.slot < 0 && s.mode === 'glide' && s.wary <= 0 && d < K.call && taken < K.max && stillT > K.still + d * .05 + s.off * 2) { s.slot = taken++; s.mode = 'come'; s.t = 0; const near = s.slot < 2, e = s.slot & 1 ? 1 : -1, a = near ? e * (.75 + .3 * s.off) : e * (.27 + .26 * (s.slot * .618 % 1)), r = near ? .72 + .5 * s.off : pool + .1 + (s.slot * .382 % 1) * 1.7; s.sa = a; s.sr = r; s.tx = P.pos.x + Math.sin(yaw + a) * r; s.tz = P.pos.z + Math.cos(yaw + a) * r; }
        if (s.slot >= 0 && stillT <= 0) { s.slot = -1; s.wary = 1.5 + rnd() * 2; if (s.mode !== 'flee' && s.mode !== 'shy') { s.mode = 'shy'; s.t = .4 + rnd(); s.tx = s.x - dx / d * 1.4 + (rnd() - .5); s.tz = s.z - dz / d * 1.4 + (rnd() - .5); } }
        // steering
        let wx = 0, wz = 0, acc = 7, near = 0;
        if (s.mode === 'glide') {
          const c = s.c, gl = Math.hypot(s.gx, s.gz) + 1e-4; let tx = -s.gz / gl, tz = s.gx / gl; if (tz * c.dir < 0) { tx = -tx; tz = -tz; } const conf = clamp(gl * 7), v = K.glide * (.8 + .35 * Math.sin(clock * .7 + s.ph)) * (c.rest > 0 ? .06 : 1); // crests run roughly north to south here
          wx = tx * conf + .25 * c.dir * 0 ; wz = tz * conf + c.dir * (1 - conf); const climb = clamp((.075 - s.hd) * 9, 0, .9); wx += s.gx / gl * climb; wz += s.gz / gl * climb;
          if (c.n > 1) { const mx = c.sx / c.n - s.x, mz = c.sz / c.n - s.z, m = Math.hypot(mx, mz); if (m > .5) { const k = clamp((m - .5) * .35, 0, .9) / m; wx += mx * k; wz += mz * k; } wx += c.vx / c.n * .5; wz += c.vz / c.n * .5; }
          const hx = home.x - s.x, hz = home.z - s.z, hd = Math.hypot(hx, hz); if (hd > K.leash * .6) { const k = (hd - K.leash * .6) / 9 / hd; wx += hx * k; wz += hz * k; if (hd > K.leash * .8) c.dir = Math.sign(hz) || 1; }
          if (d < 2.6 && !call) { wx -= dx / d * (2.6 - d) * .8; wz -= dz / d * (2.6 - d) * .8; } const l = Math.hypot(wx, wz) || 1; wx = wx / l * v; wz = wz / l * v;
          if (s.t < 0) { s.t = 2.5 + rnd() * 7; if (rnd() < .6 && c.rest <= 0) { s.mode = 'dart'; s.t = .22 + rnd() * .25; const a = (rnd() - .5) * .9, q = Math.atan2(wx, wz) + a; s.tx = Math.sin(q); s.tz = Math.cos(q); if (d < 16 && clock > snd) { snd = clock + .5; G.audio?.play?.('skimmer', { pos: { x: s.x, y: s.y, z: s.z }, vol: .55, rate: 1 + rnd() * .4 }); } } }
        } else if (s.mode === 'dart') { wx = s.tx * 2.9; wz = s.tz * 2.9; acc = 22; if (s.t < 0) { s.mode = 'glide'; s.t = 2 + rnd() * 6; } }
        else { const ex = s.tx - s.x, ez = s.tz - s.z, e = Math.hypot(ex, ez) || 1e-3; let v = s.mode === 'flee' ? K.flee : 1.5; acc = 16;
          if (s.mode === 'come') { // in rushes, with a pause to think between them
            const go = Math.sin(clock * 2.3 + s.ph * 3) > (e < 3 ? .1 : -.35); v = go ? Math.min(2.4, .5 + e * .9) : 0; if (e < .09) { s.mode = 'sit'; s.t = 2 + rnd() * 5; G.audio?.play?.('skimmer', { pos: { x: s.x, y: s.y, z: s.z }, vol: .3, rate: 1.4 }); } }
          else if (s.mode === 'sit') { v = e > .03 ? .35 : 0; if (s.t < 0) { s.t = 2.5 + rnd() * 6; const a = s.sa + (rnd() - .5) * .16; s.tx = P.pos.x + Math.sin(yaw + a) * s.sr; s.tz = P.pos.z + Math.cos(yaw + a) * s.sr; if (Math.hypot(s.tx - s.x, s.tz - s.z) > .8) s.mode = 'come'; } if (d < K.settleR) settled++; }
          else if (s.t < 0 || e < .15) { s.mode = 'glide'; s.t = 1 + rnd() * 3; }
          wx = ex / e * v; wz = ez / e * v; }
        for (const o of S) if (o !== s && o.out > 0) { const ox = s.x - o.x, oz = s.z - o.z, q = ox * ox + oz * oz; if (q < .06 && q > 1e-6) { const k = (.245 - Math.sqrt(q)) * 7 / Math.sqrt(q); wx += ox * k; wz += oz * k; } }
        if (s.mode !== 'flee' && d < .42) { wx -= dx / d * (.42 - d) * 8; wz -= dz / d * (.42 - d) * 8; }
        s.vx = damp(s.vx, wx, acc, dt); s.vz = damp(s.vz, wz, acc, dt); const v = Math.hypot(s.vx, s.vz); s.x += s.vx * dt; s.z += s.vz * dt; s.y = groundY(s.x, s.z); s.run = damp(s.run, clamp(v / 2.6), 9, dt);
        if (v > .05) { const a = Math.atan2(s.vx, s.vz) - s.yaw; s.yaw += Math.atan2(Math.sin(a), Math.cos(a)) * (1 - Math.exp(-(6 + v * 4) * dt)); } s.set = damp(s.set, s.mode === 'sit' && v < .1 ? 1 : 0, 3, dt);
        const md = Math.hypot(s.x - s.lx, s.z - s.lz); if (md > .13) { if (md < .8) mark(s, s.lx, s.lz); s.lx = s.x; s.lz = s.z; }
        const lit = lampLit(s.x, s.y, s.z); // basking: the rim brightens while it sits in the lamp
        s.glow = damp(s.glow, (.20 + .16 * Math.sin(clock * 1.3 + s.ph) * (1 - s.run) + .5 * s.run + .12 * s.set + pulse * 1.3) * s.out * (1 - .8 * lit) + lit * s.set * (1.5 + .5 * Math.sin(clock * 1.1 + s.ph)), 6 - 4 * lit, dt);
        const k = s.i * 4, a4 = A.iA.array; a4[k] = s.x; a4[k + 1] = s.y; a4[k + 2] = s.z; a4[k + 3] = s.out; A.iD.array[s.i] = s.glow * (1 - sst(.02, .3, lit)); A.iB.array[k] = s.yaw; A.iB.array[k + 1] = s.run; A.iB.array[k + 2] = s.set; A.iB.array[k + 3] = s.glow; A.iC.array[k] = s.nx; A.iC.array[k + 1] = s.nz; A.iC.array[k + 2] = s.ph; A.iC.array[k + 3] = s.sc;
      }
      recT = settled >= 2 && stillT > 0 ? recT + dt : 0; A.iA.needsUpdate = A.iB.needsUpdate = A.iC.needsUpdate = A.iD.needsUpdate = true;
    },
  };
}
