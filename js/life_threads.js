// Threads: hair-fine filaments rooted in the cracks round the Splinter. They bend towards whatever is warm.
import * as THREE from 'three';
import { organic, glowMaterial, addMesh, instanced, rng, clamp, damp, sst, shared } from './life_kit.js';

const VERT = /* glsl */`
attribute vec4 iA, iB; uniform vec4 uHeat[5]; uniform float uWake; varying vec4 vK; varying float vW2, vAw;
void lifeVertex(out vec3 P, out vec3 N) { // iA root + length, iB seed, natural lean x/z, kind
  float u = position.x, L = iA.w * uWake, sd = iB.x; vec3 top = iA.xyz + vec3(0.0, L * 0.6, 0.0), pull = vec3(0.0); float warm = 0.0;
  for (int i = 0; i < 5; i++) { vec3 d = uHeat[i].xyz - top; float r = length(d), w = uHeat[i].w / (1.0 + r * r * (i == 4 ? 0.10 : 1.3)); pull += d / max(r, 0.02) * w; warm += w; }
  float amt = clamp(length(pull) * (0.9 + 0.25 * fract(sd * 7.3)), 0.0, 1.0); vec3 dir = pull / max(length(pull), 1e-4);
  // two things move them and no others: the gust that is passing, and a slow breath that comes up out of the crack and runs outward from the iron
  float away = distance(iA.xz, uHeat[4].xz), bw = sin(uT * 0.7 - away * 1.6), give = 0.75 + 0.5 * fract(sd * 5.1); vec2 outw = (iA.xz - uHeat[4].xz) / max(away, 0.1);
  vec2 wob = uWind.xy * gust(iA.xz) * 0.95 * give + outw * bw * 0.10 * give;
  vec3 aim = normalize(vec3(iB.y + wob.x, 1.0, iB.z + wob.y)); aim = normalize(mix(aim, dir, amt * 0.92) + vec3(0.0, 0.03, 0.0));
  // arc of constant curvature from straight up at the root to past the aim at the tip
  vec2 hz = aim.xz; float hl = length(hz); vec3 H = hl > 1e-4 ? vec3(hz.x / hl, 0.0, hz.y / hl) : vec3(1.0, 0.0, 0.0); float th = min(acos(clamp(aim.y, -1.0, 1.0)) * 1.35, 2.3) + 0.02, k = th / L, l = u * L;
  vec3 c = iA.xyz + H * (1.0 - cos(k * l)) / k + vec3(0.0, sin(k * l) / k, 0.0), tg = H * sin(k * l) + vec3(0.0, cos(k * l), 0.0), sd3 = vec3(-H.z, 0.0, H.x);
  float curl = (0.06 + 0.16 * fract(sd * 3.7)) * L; c += sd3 * sin(u * (5.0 + 5.0 * fract(sd * 11.0)) + sd * 20.0 + bw * 0.35) * curl * u + H * cos(u * 7.0 + sd * 31.0 - bw * 0.45) * curl * 0.5 * u;
  vec3 view = cameraPosition - c; float dist = length(view); vec3 side = normalize(cross(tg, view / dist));
  float bead = iB.w * exp(-pow((u - 0.955) / 0.035, 2.0)), w = mix(0.00060, 0.00022, u) + 0.0009 * bead, px = dist * uPx * 0.55, W = max(w, px);
  vW2 = min(1.0, w / W * 1.1); P = c + side * position.y * W; N = normalize(view / dist + vec3(0.0, 0.5, 0.0) + side * position.y * 0.8);
  vK = vec4(u, sd, warm, bead); vAw = away; if (uWake < 0.01) P = vec3(0.0, -1e5, 0.0);
}`;
const FRAG = /* glsl */`
uniform vec2 uGlow; varying vec4 vK; varying float vW2, vAw;
void lifeShade(vec3 n, vec3 rd, vec3 back, inout vec3 col, inout float alpha, out vec3 glow) {
  float u = vK.x, heat = clamp(vK.z * 1.3, 0.0, 1.3); col = mix(vec3(0.34, 0.24, 0.17), mix(vec3(0.66, 0.62, 0.54), vec3(0.72, 0.76, 0.72), fract(vK.y * 5.0)), smoothstep(0.0, 0.3, u));
  float run = pow(0.5 + 0.5 * sin(u * 4.0 + vAw * 1.6 - uT * 0.7 + vK.y * 0.12), 6.0); // the same breath as light: it runs out along the crack and climbs each hair as it passes
  vec3 tint = mix(vec3(0.34, 0.72, 0.66), vec3(0.86, 0.78, 0.56), clamp(heat * 0.55, 0.0, 0.6));
  glow = tint * uGlow.x * ((0.06 + 0.34 * heat) * smoothstep(0.0, 0.5, u) * u + run * (0.30 + 0.75 * heat) * smoothstep(0.02, 0.2, u) + vK.w * (0.9 + 0.8 * heat)) + back * vec3(0.8, 0.76, 0.66);
  alpha = vW2 * smoothstep(0.0, 0.05, u) * (1.0 - 0.35 * smoothstep(0.85, 1.0, u) * (1.0 - vK.w));
}`;
// the crack itself: a dark split with pale salt along its lips, and the light that comes up through it
const CRACK_V = `attribute vec4 aC; uniform float uWake; varying vec4 vC; void main() { vC = aC; gl_Position = lay(position, 0.03); }`;
const CRACK_F = /* glsl */`
uniform vec2 uGlow; uniform float uWake; varying vec4 vC;
vec4 glowShade() { // aC: across -1..1, along metres, local half width of the split (share), end fade
  float a = abs(vC.x), n = vn(vLW.xz * 60.0), m = vn(vLW.xz * 210.0), w = vC.z * (0.65 + 0.7 * n), split = 1.0 - smoothstep(w * 0.55, w, a), lip = smoothstep(w, w + 0.06, a) * (1.0 - smoothstep(w + 0.05, w + 0.42, a + 0.22 * (m - 0.5)));
  float salt = lip * 0.6 * smoothstep(0.35, 0.75, n * 0.6 + m * 0.55) * smoothstep(0.35, 0.7, vn(vLW.xz * 5.0)), damp_ = (1.0 - smoothstep(0.2, 1.0, a)) * 0.34;
  float breathe = 0.7 + 0.3 * sin(uT * 0.7 - vC.y * 1.6); vec3 g = vec3(0.07, 0.27, 0.27) * uGlow.x * 0.065 * (exp(-a * a * 9.0) * (0.25 + 0.6 * m) + split * 0.25) * breathe * smoothstep(0.25, 0.75, vn(vLW.xz * 7.0)) * (1.0 + 2.0 * uGlow.y);
  float fade = vC.w * (1.0 - smoothstep(0.75, 1.0, a)); return vec4((g + vec3(0.50, 0.44, 0.36) * salt * uSalt()) * fade, (split * 0.86 * uDark + damp_ * uDark * (1.0 - split) + salt * 0.55) * fade);
}`.replace('uSalt()', 'uGlow2'); 

export function createThreads(G, group, Q, groundY, site) {
  const rnd = rng(4477), T = G.terrain, heat = Array.from({ length: 5 }, () => new THREE.Vector4(site.x, groundY(site.x, site.z), site.z, 0)), uGlow = { value: new THREE.Vector2(0, 0) }, uWake = { value: 0 }, uSalt = { value: 0 };
  const cracks = [], roots = [], N = [1700, 2200, 2800, 3400][Q];
  const given = G.sites?.cracks; if (given?.length > 20) { // the crater has its own cracks: grow in those
    const by = new Map(); for (const c of given) (by.get(c.crack) ?? by.set(c.crack, []).get(c.crack)).push([c.x, c.z]);
    for (const l of by.values()) { const line = [l[0]]; for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / .12)); for (let k = 1; k <= n; k++) line.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } if (line.length > 10) cracks.push({ line, w: 1 }); }
  } else for (let i = 0; i < 7; i++) { // splits run outward from under the iron, kinking and forking
    let a = i / 7 * 6.283 + (rnd() - .5) * .5, r = 1.15 + rnd() * .4, x = site.x + Math.cos(a) * r, z = site.z + Math.sin(a) * r; const end = 3.3 + rnd() * 1.7, line = [[x, z]]; let dir = a + (rnd() - .5) * .5;
    while (Math.hypot(x - site.x, z - site.z) < end && line.length < 60) { dir += (rnd() - .5) * 1.0 + .22 * Math.atan2(Math.sin(a - dir), Math.cos(a - dir)); const s = .09 + rnd() * .1; x += Math.cos(dir) * s; z += Math.sin(dir) * s; line.push([x, z]); if (rnd() < .07 && cracks.length < 16 && line.length > 6) { let fx = x, fz = z, fd = dir + (rnd() < .5 ? -1 : 1) * (.6 + rnd() * .5); const f = [[x, z]]; for (let k = 0; k < 5 + rnd() * 9; k++) { fd += (rnd() - .5) * .8; fx += Math.cos(fd) * .1; fz += Math.sin(fd) * .1; f.push([fx, fz]); } cracks.push({ line: f, w: .6 }); } }
    cracks.push({ line, w: 1 });
  }
  { // crack decals
    const pos = [], ac = [], ix = []; let base = 0;
    for (const c of cracks) { let s = 0; const n = c.line.length; c.line.forEach(([x, z], i) => {
      const p = c.line[Math.max(0, i - 1)], q = c.line[Math.min(n - 1, i + 1)], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1, W = .085; if (i) s += Math.hypot(x - p[0], z - p[1]); const e = Math.min(1, (n - 1 - i) / 6) * (c.w < 1 ? 1 : Math.min(1, i / 2 + .3));
      for (let j = -2; j <= 2; j++) { const px = x - dz / l * W * j / 2, pz = z + dx / l * W * j / 2; pos.push(px, groundY(px, pz) + .006, pz); ac.push(j / 2, s, (.12 + .2 * rnd()) * c.w * (.35 + .65 * e), Math.min(1, e * 1.6)); }
      if (i < n - 1) for (let j = 0; j < 4; j++) { const a = base + i * 5 + j, b = a + 5; ix.push(a, b, a + 1, a + 1, b, b + 1); } }); base += n * 5; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(ac, 4)); g.setIndex(ix);
    var crack = addMesh(group, g, glowMaterial({ vert: CRACK_V, frag: CRACK_F.replace('uniform vec2 uGlow;', 'uniform vec2 uGlow; uniform float uGlow2, uDark;'), uniforms: { uGlow, uWake, uGlow2: uSalt, uDark: { value: given ? .25 : 1 } } }), 'threadCracks', 1);
  }
  // tufts: dense knots with sparse hairs between them
  const tufts = []; { const long = cracks.filter(c => c.w === 1); for (let i = 0; i < 17; i++) { const c = long[i % long.length], k = 4 + Math.floor(rnd() * (c.line.length - 6)), p = c.line[k], r = Math.hypot(p[0] - site.x, p[1] - site.z); if (r < 1.9) { i -= rnd() < .8 ? 1 : 0; continue; } tufts.push({ x: p[0], z: p[1], k, c, s: .6 + rnd() * .7, y: groundY(p[0], p[1]) }); } }
  const nseg = [10, 11, 12, 13][Q], bp = [], bi = []; for (let i = 0; i <= nseg; i++) for (const s of [-1, 1]) bp.push(i / nseg, s, 0); for (let i = 0; i < nseg; i++) { const a = i * 2; bi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); b.setIndex(bi);
  const g = instanced(b, { iA: [4], iB: [4] }, N);
  const knots = []; for (let i = 0; i < 170; i++) { // hairs come up in small knots, dense in the heart of a tuft
    const t = tufts[i % tufts.length], j = clamp(t.k + (rnd() + rnd() - 1) * (i % 5 ? 2.4 : 9) * t.s, 1, t.c.line.length - 1.01), a = Math.floor(j), f = j - a, p = t.c.line[a], q = t.c.line[a + 1] ?? p; knots.push({ x: p[0] + (q[0] - p[0]) * f + (rnd() - .5) * .018, z: p[1] + (q[1] - p[1]) * f + (rnd() - .5) * .018, m: Math.exp(-(((j - t.k) / 2) ** 2)) * t.s, w: .25 + rnd() }); }
  for (let i = 0; i < N; i++) {
    let k = knots[(rnd() * knots.length) | 0]; if (rnd() > k.w * (.35 + .65 * k.m)) k = knots[(rnd() * knots.length) | 0];
    const la = rnd() * 6.283, sp = Math.sqrt(rnd()), x = k.x + Math.cos(la) * sp * .012, z = k.z + Math.sin(la) * sp * .012, lean = .1 + .75 * sp * (.5 + rnd() * .7), L = (.035 + .075 * k.m + .075 * rnd() ** 3) * (1.1 - .35 * sp) * (.7 + .5 * rnd()); roots.push([x, z]);
    g.attributes.iA.setXYZW(i, x, groundY(x, z) - .004, z, L); g.attributes.iB.setXYZW(i, rnd() * 10, Math.cos(la) * lean, Math.sin(la) * lean, rnd() < .16 ? 1 : 0);
  }
  const mesh = addMesh(group, g, organic({ key: 'thread', vert: VERT, frag: FRAG, uniforms: { uHeat: { value: heat }, uGlow, uWake }, transparent: true, roughness: .8 }), 'threads', 3); mesh.visible = crack.visible = false;

  const v = new THREE.Vector3(), p3 = new THREE.Vector3(); let pulseT = 99, last = 0, warm = 0, fright = 0;
  const closest = p => { let b = tufts[0], bd = 1e9; for (const t of tufts) { const d = (t.x - p.x) ** 2 + (t.z - p.z) ** 2; if (d < bd) { bd = d; b = t; } } return b; };
  const core = { x: site.x, y: groundY(site.x, site.z), z: site.z };
  return {
    tufts, roots, heat, get warm() { return warm; }, pos: new THREE.Vector3(tufts[0].x, tufts[0].y, tufts[0].z),
    listen(pos) { pulseT = -Math.hypot(pos.x - core.x, pos.z - core.z) / 24; },
    nearest(p) { const t = closest(p); return { x: t.x, y: t.y, z: t.z, d: Math.hypot(t.x - p.x, t.z - p.z) }; },
    update(dt, alive, P) {
      const d = Math.hypot(P.pos.x - core.x, P.pos.z - core.z), on = alive && d < 70; mesh.visible = crack.visible = on; if (!on) { uWake.value = alive ? 1 : 0; warm = 0; return; }
      uWake.value = 1; pulseT += dt; const near = closest(P.pos); this.pos.set(near.x, near.y + .05, near.z); const nd = Math.hypot(near.x - P.pos.x, near.z - P.pos.z);
      const night = clamp(G.env?.night ?? 0), dusk = clamp(1 - (G.sun?.elevation ?? .5) / .25), pulse = pulseT > 0 && pulseT < 4 ? sst(0, .25, pulseT) * (1 - sst(.4, 4, pulseT)) : 0;
      // heat sources: two gloves, the chest pack, the patch of ground the lamp is on, the iron itself. Hairs are slow, so the targets drift.
      const foot = !P.seated && d < 12 ? 1 : 0, set = (i, x, y, z, s, k) => { const h = heat[i]; if (Math.abs(h.w) < .01) { h.x = x; h.y = y; h.z = z; } h.x = damp(h.x, x, k, dt); h.y = damp(h.y, y, k, dt); h.z = damp(h.z, z, k, dt); h.w = damp(h.w, s, s < 0 ? 7 : s > h.w ? 1.1 : .7, dt); };
      for (let i = 0; i < 2; i++) { const s = P.sockets?.[i ? 'handL' : 'handR']; if (s && foot) v.setFromMatrixPosition(s.matrixWorld); else v.set(P.pos.x, P.pos.y + .8, P.pos.z); v.y = Math.min(v.y, P.pos.y + .42); set(i, v.x, v.y, v.z, fright > 0 ? 0 : foot * 1.25, 2.2); }
      fright = foot && (P.speed > 1.75 || !P.grounded) ? .7 : Math.max(0, fright - dt); const shy = fright > 0 ? -1 : 1; // a run or a landing beside them: they lie flat away from it, then come back
      set(2, P.pos.x, P.pos.y + .3, P.pos.z, foot * (shy < 0 ? -2.2 : .8), shy < 0 ? 6 : 1.6);
      const yaw = P.look?.w ? P.look.yaw : P.yaw, lamp = P.lamps && foot; p3.set(P.pos.x + Math.sin(yaw) * 2.4, 0, P.pos.z + Math.cos(yaw) * 2.4); p3.y = groundY(p3.x, p3.z) + .5; set(3, p3.x, p3.y, p3.z, lamp ? .7 : 0, 1.5);
      heat[4].set(core.x, core.y + .5, core.z, .30); warm = nd;
      uGlow.value.set((.16 + .10 * dusk) * (1 - night) + .072 * night + pulse * (night > .5 ? .5 : 1.3), pulse); uSalt.value = clamp((G.env?.skyColor?.g ?? .2) * .5 + .30 * clamp((G.sun?.elevation ?? 0) * 4) * (G.env?.sunVisibility ?? 1), .0012, .5);
      // heard close to, each time the breath comes past the nearest tuft
      const br = Math.sin(shared.uT.value * .7 - Math.hypot(near.x - core.x, near.z - core.z) * 1.6); last -= dt; if (nd < 1.7 && P.speed < .6 && last < 0 && br > .9) { last = 6; G.audio?.play?.('thread', { pos: this.pos, vol: .7 }); }
    },
    spot(x, z, out) { const d = Math.hypot(x - core.x, z - core.z); if (!mesh.visible || d > 40) return 0; out.copy(this.pos); out.y += .22; return .6 + 1.5 * uGlow.value.y; },
  };
}
