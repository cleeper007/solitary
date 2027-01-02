// Skimmers: palm sized plates that ride the ripple crests at night in small companies. They bolt from boots and wheels and cannot resist a still lamp.
// A company is one animal's worth of intent: the first in line picks the way, the rest follow in its track, so starts, stops and frights run down the line.
// States: glide (graze, rest, hop on), alert (freeze flat), brace (a beat of crouch before leaving), flee, shy (sidestep), come, sit.
import * as THREE from 'three';
import { organic, glowMaterial, addMesh, instanced, rng, clamp, damp, sst, hourIn, lampLit } from './life_kit.js';

export const K = { from: 19.5, to: 5, groups: 4, per: 6, leash: 30, glide: .62, flee: 3.6, runR: 8, lopeR: 5, walkR: 1.5, roverR: 16, still: 3, call: 34, max: 9, settleR: 5.6, hold: 1.1 };
const VERT = /* glsl */`
attribute vec4 iA, iB, iC; attribute vec3 iD; varying vec4 vK; varying vec3 vQ; // iD: glow on the ground, beat of the fringe (a running phase, so a change of pace never makes it skip), rate of turn
vec3 plate(float u, float f, float part) { // local metres: x right, y up, z forward
  float s = sin(f), c = cos(f), run = iB.y, still = iB.z, beat = sin(f * 2.0 - iD.y);
  float rx = 0.040 * (1.0 - 0.10 * c), rz = 0.050 * (1.0 + 0.10 * c * c); float e = u * u;
  vec3 p = vec3(s * rx * u, 0.0, c * rz * u); p.z -= 0.006 * exp(-pow(s * 3.2, 2.0)) * step(c, 0.0) * u; // notch at the tail
  p.y = 0.0135 * pow(max(1.0 - e, 0.0), 0.8) + 0.0028 * exp(-pow(p.x * 260.0, 2.0)) * (1.0 - e) * (0.75 + 0.25 * sin(p.z * 420.0)) + 0.0035;
  p.y += e * (0.0030 + 0.006 * run) * beat * (1.0 - 0.75 * still) - still * 0.0025 * e; return p;
}
void lifeVertex(out vec3 P, out vec3 N) { // iA pos, emerge; iB yaw, speed, settled, glow; iC normal x/z, phase, scale
  float part = position.z, f = position.y * 6.28318, u = position.x; vec3 p, n;
  if (part < 0.5) { p = plate(u, f, 0.0); vec3 a = plate(u > 0.5 ? u - 0.05 : u + 0.05, f, 0.0) - p, b = plate(u, f + 0.1, 0.0) - p; n = cross(b, a) * (u > 0.5 ? 1.0 : -1.0); n = length(n) > 1e-12 ? normalize(n) : vec3(0.0, 1.0, 0.0); if (n.y < 0.0) n = -n; if (u < 0.02) n = vec3(0.0, 1.0, 0.0); }
  else if (part < 1.5) { // fringe: a comb of stiff hairs under the rim, beating in a wave
    float k = floor(u * 0.5), tip = mod(u, 2.0), g = position.y * 6.28318; vec3 r = plate(0.97, g, 0.0); float beat = sin(g * 2.0 - iD.y * 1.2); vec3 o = normalize(vec3(sin(g), 0.0, cos(g))); 
    float len = 0.0135 + 0.0035 * sin(g * 7.0) + 0.0035 * sin(g * 41.0); p = r + tip * (o * len * (0.9 + 0.2 * beat) + vec3(0.0, -0.003 + 0.004 * beat * (1.0 - iB.z), -0.003 * beat)); n = vec3(0.0, 1.0, 0.0); u = 1.0 + tip; }
  else { float s = part > 2.5 ? 1.0 : -1.0, a = s * (0.20 - 0.10 * iB.y) + (0.10 + 0.14 * iB.y) * sin(iD.y * 0.3 - u * 3.0 + s * 0.5) - iD.z * 0.16 * u; p = vec3(sin(a) * 0.060 * u + s * 0.006, 0.0045 + 0.002 * sin(u * 3.0), -0.044 - cos(a) * 0.060 * u); p.x += (position.y - 0.5) * 0.0024 * (1.0 - 0.8 * u); n = vec3(0.0, 1.0, 0.0); u = 2.5 + u; }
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
attribute vec4 iA, iB, iC; attribute vec3 iD; varying vec3 vC; varying vec2 vW;
void main() { vW = position.xy; float R = 0.20 * iC.w; vec3 up = vec3(iC.x, sqrt(max(0.0, 1.0 - iC.x * iC.x - iC.y * iC.y)), iC.y), a = normalize(cross(up, vec3(0.0, 0.0, 1.0))), b = cross(a, up); float d = distance(iA.xyz, cameraPosition); R = max(R, d * uPx * 2.0); vC = vec3(iD.x * min(1.0, pow(0.20 * iC.w / R, 1.3)), iA.w, iC.w * 0.060 / R);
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
  const g = instanced(base, { iA: [4, true], iB: [4, true], iC: [4, true], iD: [3, true] }, N), A = g.attributes;
  const qd = new THREE.BufferGeometry(); qd.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); qd.setIndex([0, 1, 2, 0, 2, 3]);
  const gq = new THREE.InstancedBufferGeometry(); gq.index = qd.index; gq.setAttribute('position', qd.attributes.position); for (const k of ['iA', 'iB', 'iC', 'iD']) gq.setAttribute(k, A[k]); gq.instanceCount = N;
  const TN = [700, 1000, 1400, 1800][Q], tp = new Float32Array(TN * 12), ta = new Float32Array(TN * 12).fill(-1e3), ti = []; for (let i = 0; i < TN; i++) ti.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
  const gt = new THREE.BufferGeometry(); gt.setAttribute('position', new THREE.BufferAttribute(tp, 3).setUsage(THREE.DynamicDrawUsage)); gt.setAttribute('aT', new THREE.BufferAttribute(ta, 3).setUsage(THREE.DynamicDrawUsage)); gt.setIndex(ti); let th = 0;
  const trails = addMesh(group, gt, glowMaterial({ vert: TRAIL_V, frag: TRAIL_F }), 'skimmerTrails', 1), glow = addMesh(group, gq, glowMaterial({ vert: GLOW_V, frag: GLOW_F, mul: true }), 'skimmerGlow', 1), mesh = addMesh(group, g, organic({ key: 'skimmer', vert: VERT, frag: FRAG, dynamic: true, roughness: .55 }), 'skimmers', 2); const show = v => { mesh.visible = glow.visible = trails.visible = v; }; show(false);
  const CR = 160, STEP = .05, GAP = .30; // the leader's track: points every 5 cm, each follower keeps its own distance along it
  for (let c = 0; c < K.groups; c++) { const a = c / K.groups * 6.283 + rnd(), r = 5 + rnd() * 12; comp.push({ i: c, x: home.x + Math.cos(a) * r, z: home.z + Math.sin(a) * r, dir: rnd() < .5 ? 1 : -1, t: 1.5 + c * 2.3, st: 'graze', legs: c, mem: [], lead: null, cx: new Float32Array(CR), cz: new Float32Array(CR), ch: 0, cn: 0, hx: 0, hz: 0, sx: 0, sz: 0, n: 0 }); }
  for (let i = 0; i < N; i++) { const c = comp[i % K.groups], rk = c.mem.length, s = { i, c, rk, x: c.x + (rk & 1 ? .07 : -.07), z: c.z - c.dir * GAP * rk, y: 0, vx: 0, vz: 0, v: 0, w: 0, px: 0, pz: 0, yaw: c.dir > 0 ? 0 : Math.PI, nx: 0, nz: 0, gx: 0, gz: 0, hd: 0, out: 0, off: c.i * .11 + rk * .035, mode: 'glide', t: 0, slot: -1, set: 0, glow: 0, sc: 1.22 + rnd() * .48, ph: c.i * 1.9 - rk * .55, tx: 0, tz: 0, run: 0, wary: 0, beat: rk * .8, next: '', ax: 0, az: 0, k: 1, mv: 0, heardAt: -9, hot: 0 }; c.mem.push(s); S.push(s); }
  const nrm = new THREE.Vector3(), detail = (x, z) => T.height(x, z) - T.baseHeight(x, z);
  function sense(s) { const e = .3, h = detail(s.x, s.z); s.hd = h; s.gx = (detail(s.x + e, s.z) - h) / e; s.gz = (detail(s.x, s.z + e) - h) / e; T.normal(s.x, s.z, nrm, .07); s.nnx = nrm.x; s.nnz = nrm.z; if (!on || !s.nx && !s.nz) { s.nx = s.nnx; s.nz = s.nnz; } }
  function mark(s, x0, z0) { // one short piece of the double scratch the fringe leaves
    const dx = s.x - x0, dz = s.z - z0, l = Math.hypot(dx, dz) || 1, w = .036 * s.sc, k = Math.min(1, .55 + s.run * .5), o = th * 12; th = (th + 1) % TN; let j = o;
    for (let n = 0; n < 4; n++) { const x = n < 2 ? x0 : s.x, z = n < 2 ? z0 : s.z, e = n & 1 ? 1 : -1, px = x - dz / l * w * e, pz = z + dx / l * w * e; tp[j] = px; tp[j + 1] = groundY(px, pz) + .004; tp[j + 2] = pz; ta[j] = e; ta[j + 1] = k; ta[j + 2] = clock; j += 3; }
    gt.attributes.position.addUpdateRange(o, 12); gt.attributes.aT.addUpdateRange(o, 12); gt.attributes.position.needsUpdate = gt.attributes.aT.needsUpdate = true;
  }
  let clock = 0, stillT = 0, recT = 0, on = false, px = 0, pz = 0, settled = 0, snd = 0, tick = 0, pool = 2;
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), toward = (a, b, d) => a + clamp(b - a, -d, d), say = (s, gap, vol, rate) => { if (clock > snd) { snd = clock + gap; G.audio?.play?.('skimmer', { pos: { x: s.x, y: s.y, z: s.z }, vol, rate }); } };
  /** crouch for a moment, then go. The nearest go first, so a fright runs through the company away from its cause */
  const brace = (s, next, ax, az, wait, k = 1) => { if (s.mode === 'brace' && (s.next === 'flee' || next !== 'flee')) return; s.mode = 'brace'; s.next = next; s.ax = ax; s.az = az; s.k = k; s.t = wait; s.slot = -1; };
  function leave(s) { // straight away from the cause, fanned by place in the line: they part, they do not scatter
    const c = s.c, dx = s.x - s.ax, dz = s.z - s.az, fan = (s.rk / (K.per - 1) - .5), fl = s.next === 'flee', a = Math.atan2(dx, dz) + fan * (fl ? 1.0 : .7), r = fl ? (4.6 + 2.6 * (s.rk * .618 % 1)) * s.k : 1.6; s.mode = s.next; s.tx = s.x + Math.sin(a) * r; s.tz = s.z + Math.cos(a) * r; s.t = fl ? 2.4 * s.k : 1.6; s.wary = fl ? 6 + .4 * s.rk : 2.4; c.st = 'rest'; c.t = Math.max(c.st === 'rest' ? c.t : 0, fl ? 3.2 : 1.6); if (fl) say(s, .16, 1, .95 + .06 * s.rk); }
  const spotX = (s, P, yaw) => P.pos.x + Math.sin(yaw + s.sa) * (s.near ? s.sr : pool + s.sr), spotZ = (s, P, yaw) => P.pos.z + Math.cos(yaw + s.sa) * (s.near ? s.sr : pool + s.sr), aim = (s, P, yaw) => { s.tx = spotX(s, P, yaw); s.tz = spotZ(s, P, yaw); };
  /** it only moves over when the light has: the place it wants has to be somewhere else for half a second */
  function drift(s, P, yaw, dt) { const e = Math.hypot(spotX(s, P, yaw) - s.tx, spotZ(s, P, yaw) - s.tz); s.mv = e > .4 ? s.mv + dt : 0; if (s.mv > .5) { s.mv = 0; aim(s, P, yaw); if (e > .8 && s.mode === 'sit') { s.mode = 'come'; s.t = -.7; } } }
  const rank = (c, s) => { let n = 0; for (const o of c.mem) { if (o === s) break; if (o.mode === 'glide' && o.out > 0) n++; } return n; };
  /** it swims the way it points: turn first, then speed, both with a limit */
  function swim(s, wx, wz, v, up, turn, dt) { const l = Math.hypot(wx, wz), e = l > 1e-4 ? wrap(Math.atan2(wx, wz) - s.yaw) : 0; s.w = toward(s.w, clamp(e * 7, -turn, turn), turn * 9 * dt); s.yaw = wrap(s.yaw + s.w * dt); const go = v * sst(-.15, .95, Math.cos(e)); s.v = toward(s.v, go, (go > s.v ? up : 7) * dt); }
  function crumb(c) { const s = c.lead, h = c.ch; if (c.cn) { const d = Math.hypot(s.x - c.cx[h], s.z - c.cz[h]); if (d < STEP) return; if (d > .6) c.cn = 0; } c.ch = (h + 1) % CR; c.cx[c.ch] = s.x; c.cz[c.ch] = s.z; if (c.cn < CR) c.cn++; }
  return {
    S, comp, K, mesh, get settled() { return settled; }, get progress() { return recT; }, get pool() { return pool; }, get stillT() { return stillT; },
    listen(pos) { for (const s of S) s.heardAt = clock + Math.hypot(pos.x - s.x, pos.z - s.z) / 24; },
    nearest(p) { let b = null, bd = 1e9; for (const s of S) { const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < bd) { bd = d; b = s; } } return b && { x: b.x, y: b.y || groundY(b.x, b.z), z: b.z, d: bd }; },
    update(dt, alive, P, uT) {
      clock = uT; const h = G.time.hour, was = on, d0 = Math.hypot(P.pos.x - home.x, P.pos.z - home.z), night = hourIn(h, K.from, K.to); on = alive && d0 < 150 && (night || S.some(s => s.out > .01)); if (on !== was) { show(on); gt.attributes.position.clearUpdateRanges(); gt.attributes.aT.clearUpdateRanges(); }
      if (!on) { stillT = recT = settled = 0; return; } if (dt <= 0) return; gt.attributes.position.clearUpdateRanges(); gt.attributes.aT.clearUpdateRanges();
      tick++; const fresh = !was, foot = !P.seated && !P.indoors, sp = P.speed, lamp = foot && P.lamps, air = !P.grounded;
      const moved = Math.hypot(P.pos.x - px, P.pos.z - pz) > 1.2; if (sp > .2 || !lamp || moved || air) { stillT = 0; px = P.pos.x; pz = P.pos.z; } else stillT += dt;
      const R = G.rover, rov = R?.pos && Math.abs(R.speed ?? 0) > .5, yaw = P.look?.w ? P.look.yaw : P.yaw, call = stillT > K.still, fear = !foot ? 0 : sp > 3.6 || air ? K.runR : sp > 1.75 ? K.lopeR : 0; let taken = 0; settled = 0;
      if (call) { const e = P.lampLight?.matrixWorld.elements, q = P.lampLight?.target?.matrixWorld.elements; if (e && q) { const a = Math.atan2(e[13] - q[13], Math.hypot(e[12] - q[12], e[14] - q[14])); pool = damp(pool, clamp(1.85 / Math.tan(clamp(a + .23, .28, 1.4)), .8, 3.8), .5, dt); } } // near edge of the lamp's pool
      for (const c of comp) { // graze a stretch of crest, rest, hop on
        c.t -= dt; c.sx = c.sz = c.n = 0; c.lead = null; for (const s of c.mem) { if (s.slot >= 0) taken++; if (s.out > 0 && s.mode === 'glide') { c.lead ??= s; c.sx += s.x; c.sz += s.z; c.n++; } }
        if (c.was !== c.lead) { c.was = c.lead; c.cn = 0; if (c.lead) { c.hx = Math.sin(c.lead.yaw); c.hz = Math.cos(c.lead.yaw); } }
        if (c.t < 0) { if (c.st === 'graze') { c.st = 'rest'; c.t = 2.4; } else if (c.st === 'rest') { c.st = 'hop'; c.t = .8; const s = c.lead; if (s) { const d = Math.hypot(P.pos.x - s.x, P.pos.z - s.z); if (d < 16) say(s, .5, .55, 1.1 + .08 * c.i); } } else { c.st = 'graze'; c.t = 6.5 + 1.5 * (c.legs++ % 3); } }
      }
      for (const s of S) {
        if (fresh) { s.out = night && hourIn(h, K.from + s.off, K.to - s.off) ? 1 : 0; s.y = groundY(s.x, s.z); sense(s); s.lx = s.x; s.lz = s.z; } else if ((tick + s.i) % 4 === 0) sense(s);
        const want = hourIn(h, K.from + s.off, K.to - s.off) ? 1 : 0; s.out = clamp(s.out + (want ? dt / 1.6 : -dt / 2.2)); if (s.out <= 0) { A.iA.array[s.i * 4 + 3] = 0; continue; }
        const c = s.c, dx = P.pos.x - s.x, dz = P.pos.z - s.z, d = Math.hypot(dx, dz) || 1; s.t -= dt; s.wary = Math.max(0, s.wary - dt); const busy = s.mode === 'flee' || s.mode === 'brace' && s.next === 'flee';
        // fear: freeze when something heavy comes near, leave when it comes nearer
        if (fear && !busy) {
          if (d < (air ? fear * .5 : fear)) brace(s, 'flee', P.pos.x, P.pos.z, .07 + .035 * d);
          else if (d < fear * 1.5 && (s.mode === 'glide' || s.mode === 'sit' || s.mode === 'come')) { s.mode = 'alert'; s.slot = -1; s.t = .9; }
        } else if (foot && !busy && sp > .25 && d < K.walkR && s.mode !== 'shy') brace(s, 'shy', P.pos.x, P.pos.z, .10 + .05 * s.rk);
        if (rov && !busy) { const e = Math.hypot(R.pos.x - s.x, R.pos.z - s.z); if (e < K.roverR) brace(s, 'flee', R.pos.x, R.pos.z, .05 + .02 * e, 1.8); else if (e < K.roverR * 1.35 && s.mode === 'glide') { s.mode = 'alert'; s.t = .9; } }
        // a still lamp
        if (call && s.slot < 0 && s.mode === 'glide' && s.wary <= 0 && d < K.call && taken < K.max && stillT > K.still + d * .05 + s.rk * .22) { s.slot = taken++; s.mode = 'come'; s.t = -.35; s.hot = 1; const near = s.slot < 2, e = s.slot & 1 ? 1 : -1, j = .3 * (s.slot * .382 % 1); s.sa = near ? e * (.75 + .6 * j) : e * (.27 + .26 * (s.slot * .618 % 1)); s.sr = near ? .72 + j : .1 + (s.slot * .382 % 1) * 1.7; s.near = near; aim(s, P, yaw); }
        if (s.slot >= 0 && stillT <= 0) { s.wary = 2.4; if (!busy && s.mode !== 'shy') brace(s, 'shy', P.pos.x, P.pos.z, .08 + .07 * d); s.slot = -1; }
        // steering
        const heard = clock - s.heardAt; let wx = 0, wz = 0, v = 0, acc = 2.2, turn = 3.2, flat = 0;
        if (s.mode === 'glide') {
          c.lead ??= s; if (s === c.lead) { // it reads the ground: along the crest, back up to it when it slips off, home when it has strayed
            const gl = Math.hypot(s.gx, s.gz) + 1e-4; let tx = -s.gz / gl, tz = s.gx / gl; if (tz * c.dir < 0) { tx = -tx; tz = -tz; } const conf = clamp(gl * 7); wx = tx * conf; wz = tz * conf + c.dir * (1 - conf); const climb = clamp((.075 - s.hd) * 9, 0, .9); wx += s.gx / gl * climb; wz += s.gz / gl * climb; // crests run roughly north to south here
            const hx = home.x - s.x, hz = home.z - s.z, hd = Math.hypot(hx, hz); if (hd > K.leash * .6) { const k = (hd - K.leash * .6) / 9 / hd; wx += hx * k; wz += hz * k; if (hd > K.leash * .8) c.dir = Math.sign(hz) || 1; }
            if (d < 3.2 && !call) { wx -= dx / d * (3.2 - d) * .9; wz -= dz / d * (3.2 - d) * .9; }
            const l = Math.hypot(wx, wz) || 1; c.hx = damp(c.hx, wx / l, 2.5, dt); c.hz = damp(c.hz, wz / l, 2.5, dt); wx = c.hx; wz = c.hz;
            const far = c.n > 1 ? Math.hypot(c.sx / c.n - s.x, c.sz / c.n - s.z) : 0; v = c.st === 'rest' ? 0 : (c.st === 'hop' ? 2.1 : K.glide) * (1 - .8 * sst(1.6, 4, far)); if (c.st === 'hop') acc = 6; // it waits for stragglers
          } else { // the same track, a fixed way behind
            const L = c.lead, b = GAP * Math.max(1, rank(c, s)), n = Math.round(b / STEP), side = s.rk & 1 ? .07 : -.07, sy = Math.sin(L.yaw), cy = Math.cos(L.yaw); let qx, qz;
            if (c.cn > n + 1) { const k = (c.ch - n + CR * 2) % CR; qx = c.cx[k]; qz = c.cz[k]; } else { qx = L.x - sy * b; qz = L.z - cy * b; } qx += cy * side; qz -= sy * side; wx = qx - s.x; wz = qz - s.z; const e = Math.hypot(wx, wz);
            if (d < 2.2 && !call) { wx -= dx / d * (2.2 - d); wz -= dz / d * (2.2 - d); } const ahead = wx * Math.sin(s.yaw) + wz * Math.cos(s.yaw); v = e > 1 ? Math.min(1.9, .5 + e * .8) : Math.max(0, L.v * .6 + ahead * 2.2); if (e < .16) { wx = sy; wz = cy; if (L.v < .05) v = 0; } acc = e > 1 || c.st === 'hop' ? 6 : 2.6;
          }
          if (heard > 0 && heard < 1.1) { v = 0; flat = 1; } // the ground spoke: stop and feel for it
        } else if (s.mode === 'alert') { flat = 1; if (s.t < 0) s.mode = 'glide'; }
        else if (s.mode === 'brace') { flat = .7; wx = s.x - s.ax; wz = s.z - s.az; turn = 7; if (s.t < 0) leave(s); }
        else { wx = s.tx - s.x; wz = s.tz - s.z; const e = Math.hypot(wx, wz);
          if (s.mode === 'flee') { v = Math.min(K.flee, .6 + e * 2.2); acc = 15; turn = 8; if (s.t < 0 || e < .25) { s.mode = 'glide'; } }
          else if (s.mode === 'shy') { v = Math.min(1.5, .2 + e * 2); acc = 6; turn = 6; if (s.t < 0 || e < .12) s.mode = 'glide'; }
          else { // in rushes, with a pause to look between them
            const q = clock * .62 + s.slot * .37, rush = (q % 1) < (e < 3 ? .58 : .72); turn = 4.5; acc = 5; drift(s, P, yaw, dt);
            if (s.mode === 'come') { v = s.t > -.7 ? 0 : rush ? Math.min(2.4, .25 + e * 1.3) : 0; if (e < .09 && s.v < .25) { s.mode = 'sit'; s.mv = 0; G.audio?.play?.('skimmer', { pos: { x: s.x, y: s.y, z: s.z }, vol: .3, rate: 1.4 }); } }
            else { if (e > .07) v = Math.min(.4, e * 1.6); else { wx = dx; wz = dz; turn = 1.1; } if (d < K.settleR) settled++; } // down, and turned to face the light
          } }
        if (v < .01 && s.mode === 'glide' && s === c.lead) { wx = wz = 0; }
        swim(s, wx, wz, v, acc, turn, dt);
        let ox = 0, oz = 0; for (const o of S) if (o !== s && o.out > 0) { const ex = s.x - o.x, ez = s.z - o.z, q = ex * ex + ez * ez; if (q < .05 && q > 1e-6) { const k = (.224 - Math.sqrt(q)) * 3.2 / Math.sqrt(q); ox += ex * k; oz += ez * k; } } // room to lie side by side
        if (s.mode !== 'flee' && d < .42) { ox -= dx / d * (.42 - d) * 6; oz -= dz / d * (.42 - d) * 6; } { const l = Math.hypot(ox, oz), m = l > .7 ? .7 / l : 1; s.px = damp(s.px, ox * m, 9, dt); s.pz = damp(s.pz, oz * m, 9, dt); }
        s.vx = Math.sin(s.yaw) * s.v + s.px; s.vz = Math.cos(s.yaw) * s.v + s.pz; s.x += s.vx * dt; s.z += s.vz * dt; s.y = groundY(s.x, s.z); if (s === c.lead) crumb(c);
        s.run = damp(s.run, clamp(s.v / 2.6), 9, dt); s.set = damp(s.set, flat > s.set || s.mode !== 'sit' ? flat : s.v < .1 ? 1 : 0, flat > 0 ? 14 : 3, dt); s.beat = (s.beat + dt * (3.2 + 22 * s.run) * (1 - .6 * s.set)) % 62.8318531; // 20 pi: every multiple used in the shader closes here
        const md = Math.hypot(s.x - s.lx, s.z - s.lz); if (md > .13) { if (md < .8) mark(s, s.lx, s.lz); s.lx = s.x; s.lz = s.z; }
        const lit = lampLit(s.x, s.y, s.z); s.hot = Math.max(0, s.hot - dt * .7); // basking: the rim brightens while it sits in the lamp
        const wave = .5 + .5 * Math.sin(clock * 1.3 + s.ph), pulse = heard > 0 && heard < 3 ? sst(0, .2, heard) * (1 - sst(.3, 3, heard)) : 0, fright = s.mode === 'brace' || s.mode === 'alert' ? .45 : 0; // one slow light that runs from the front of the line to the back
        s.glow = damp(s.glow, (.08 + .22 * wave * (1 - s.run) + .5 * s.run + .12 * s.set + pulse * 1.3 + .5 * s.hot + fright) * s.out * (1 - .8 * lit) + lit * s.set * (1.1 + .8 * wave), 6 - 3 * lit, dt);
        const k = s.i * 4, j = s.i * 3, a4 = A.iA.array, D = A.iD.array; a4[k] = s.x; a4[k + 1] = s.y; a4[k + 2] = s.z; a4[k + 3] = s.out; D[j] = s.glow * (1 - sst(.02, .3, lit)); D[j + 1] = s.beat; D[j + 2] = s.w; A.iB.array[k] = s.yaw; A.iB.array[k + 1] = s.run; A.iB.array[k + 2] = s.set; A.iB.array[k + 3] = s.glow; A.iC.array[k] = s.nx = damp(s.nx, s.nnx, 12, dt); A.iC.array[k + 1] = s.nz = damp(s.nz, s.nnz, 12, dt); A.iC.array[k + 2] = s.ph; A.iC.array[k + 3] = s.sc;
      }
      recT = settled >= 2 && stillT > 0 ? recT + dt : 0; A.iA.needsUpdate = A.iB.needsUpdate = A.iC.needsUpdate = A.iD.needsUpdate = true;
    },
  };
}
