// The listener (a thump through the boots that the ground answers), the signals it hunts for, and the looks and sounds of the jet pack.
// The jet pack's physics live in controller.js (C.jet). Contract in docs/DESIGN.md.
// Saved: missions.state.signals = {id: {s: 'heard'|'found', x, z, r, n, from: [[x, z], ...]}}, missions.state.sightings = {speciesId: [x, z]}, missions.state.hints
import * as THREE from 'three';

const V3 = THREE.Vector3, clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, damp = THREE.MathUtils.damp;
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const COOLDOWN = 2.5, FADE = 20, RINGS = 4, GLOWS = 6, LOOKOUT = 35;
const ringR = t => 6 * t + 13 * t * t;                       // metres after t seconds: slow off the boots, then away
const ringT = d => (-6 + Math.sqrt(36 + 52 * d)) / 26;      // and when it gets there

export async function createExplore(G) {
  const M = () => G.missions, st = () => M()?.state, P = () => G.player, emit = (n, d) => G.events.emit(n, d);
  const sfx = (n, o) => { try { return G.audio?.play?.(n, o); } catch { return null; } }, loop = (n, on, o) => { try { G.audio?.loop?.(n, on, o); } catch { /* optional */ } };
  const ear = (text, o) => emit('ear', { text, ...o });
  const gy = (x, z) => G.terrain?.height?.(x, z) ?? 0;

  // ================================================================ signals
  const signals = (M()?.LORE?.SIGNALS ?? []).map(s => ({ ...s })), heard = new Set();
  const posOf = s => (typeof s.pos === 'function' ? s.pos() : s.pos) ?? s;
  const isLive = s => { try { return (!s.need || !!M()?.reached?.(s.need)) && (typeof s.live !== 'function' || !!s.live()); } catch { return false; } };
  const book = () => { const s = st(); return s ? (s.signals ??= {}) : {}; };
  const hash = id => { let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 9973; return h / 9973; };
  const sync = () => { heard.clear(); for (const k in book()) heard.add(k); };
  function addSignal(s) { const i = signals.findIndex(k => k.id === s.id); if (i >= 0) Object.assign(signals[i], s); else signals.push({ kind: 'life', r: 14, range: 320, ...s }); return s; }

  /** one more bearing on a signal. The circle closes with a second angle, or by getting nearer, never by asking twice from one spot. Returns what changed. */
  function measure(s, x, z) {
    const q = posOf(s), d = Math.hypot(q.x - x, q.z - z), B = book(), old = B[s.id]; if (old?.s === 'found') return { d, rec: old, what: 'found' };
    const rec = old ?? (B[s.id] = { s: 'heard', x: 0, z: 0, r: 1e9, n: 0, from: [] }); let r = clamp(d * .45, s.r, 260);
    for (const [a, b] of rec.from) { const e = Math.hypot(q.x - a, q.z - b), sin = Math.abs((q.x - x) * (q.z - b) - (q.z - z) * (q.x - a)) / Math.max(1, d * e); if (sin > .06) r = Math.min(r, .1 * Math.max(d, e) / sin); }
    r = Math.max(s.r * .8, r); const closer = r < rec.r * .9;
    if (closer) { rec.r = r; rec.n++; const a = (hash(s.id) + rec.n * .13) * 6.283; rec.x = q.x + Math.cos(a) * r * .6; rec.z = q.z + Math.sin(a) * r * .6; }
    if (!rec.from.some(([a, b]) => Math.hypot(a - x, b - z) < 12)) { rec.from.push([Math.round(x), Math.round(z)]); if (rec.from.length > 5) rec.from.shift(); }
    const what = !old ? 'new' : closer ? 'closer' : 'same'; if (!old) { heard.add(s.id); emit('signal', { id: s.id, state: 'heard', signal: s }); } return { d, rec, what };
  }
  function found(s) {
    const q = posOf(s), B = book(); if (B[s.id]?.s === 'found') return; B[s.id] = { s: 'found', x: q.x, z: q.z, r: s.r, n: B[s.id]?.n ?? 0, from: [] }; heard.add(s.id);
    for (const a of answers) if (a.s === s) { a.near = true; a.said = s.name; }
    sfx('objective'); emit('toast', { text: `Found: ${s.name}` }); emit('signal', { id: s.id, state: 'found', signal: s });
  }

  // ================================================================ the pulse
  const rings = Array.from({ length: RINGS }, () => ({ on: false, p: new V3(), t: 0, max: 0, k: 1, col: 0 })), answers = []; let cool = 0, want = 0, quietAt = -1, asked = null, ringI = 0;
  const WIND = ['north', 'north east', 'east', 'south east', 'south', 'south west', 'west', 'north west'];
  const windOf = (dx, dz) => WIND[((Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) % 8) + 8) % 8];
  const ring = (p, max, k, col) => { const r = rings[ringI = (ringI + 1) % RINGS]; r.on = true; r.p.copy(p); r.t = 0; r.max = max; r.k = k; r.col = col; return r; };
  const lookout = p => (M()?.PLACES ?? []).find(v => !v.look && v.pos && Math.hypot(v.pos.x - p.x, v.pos.z - p.z) < LOOKOUT);
  const has = () => !!st()?.flags?.listener;
  const busy = () => G.paused || G.ui?.isOpen?.() || G.controller?.photoOn || G.controller?.cineOn || G.setpieces?.busy || P()?.dead || G.survival?.dead;

  function pulse(force = false) {
    const p = P(); if (!p || (!force && (!has() || busy() || cool > 0))) return false;
    if (p.seated) { ear('It has to be boots on the ground.'); return false; }
    if (!p.grounded) { want = 1.5; return false; } // asked for in the air: it goes off as she lands
    want = 0; cool = COOLDOWN; const at = p.pos.clone(), under = !!G.hollow?.active, high = under ? null : lookout(at); hintDone('listen');
    sfx('listen_ping', { pos: at, vol: .9 }); G.controller?.kick?.(.35); G.controller?.addTrauma?.(.13); if (!p.indoors && p.surfaceAt?.(at.x, at.z) !== 'metal') G.fx?.burst?.('land', at, { strength: .45 });
    ring(at, under ? 90 : high ? 620 : 420, 1, 0); emit('listen', { pos: at, high: !!high });
    if (under) return true; // the Hollow answers for itself
    asked = { at, n: 0, high }; let far = 0;
    for (const s of signals) { if (!isLive(s)) continue; const q = posOf(s), d = Math.hypot(q.x - at.x, q.z - at.z); if (d > (s.range ?? 300) * (high ? 2 : 1)) continue; asked.n++; far = Math.max(far, d); queue.push({ s, at, d, t: .35 + ringT(d) + d / 700, high }); }
    quietAt = asked.n ? -1 : 3.6; if (high && !st().hints?.high) { (st().hints ??= {}).high = 1; ear('From up here it carries twice as far.', { dur: 5 }); quietAt += asked.n ? 0 : 3; }
    return true;
  }
  const queue = [];
  function answer(k) {
    const { s, at } = k, q = posOf(s), p = P().pos, { d, rec, what } = measure(s, at.x, at.z), now = Math.hypot(q.x - p.x, q.z - p.z), dir = new V3(rec.x - p.x, 0, rec.z - p.z).normalize();
    const face = Math.max(0, Math.sin(G.controller?.yaw ?? 0) * dir.x + Math.cos(G.controller?.yaw ?? 0) * dir.z), near = 1 - clamp(now / 420, 0, 1);
    sfx('listen_back', { rate: .74 + .5 * near * near + .22 * near + .3 * face * face, vol: .45 + .55 * near, pos: { x: p.x + dir.x * 9, y: p.y + 1.5, z: p.z + dir.z * 9 } }); // panned to its bearing
    const old = answers.find(a => a.s === s), a = old ?? { s }; Object.assign(a, { t: 0, d: now, dx: dir.x, dz: dir.z, hz: 0, hzT: 0, near: rec.s === 'found', said: null }); if (!old) answers.push(a);
    if (now < 75) { const g = new V3(q.x, (q.y ?? gy(q.x, q.z)) + .1, q.z); ring(g, 26, .9, s.kind === 'salvage' ? 1 : 2); }
    const w = windOf(dir.x, dir.z), rank = { new: 3, closer: 2, same: 1, found: 0 }[what]; if (asked?.rank > rank) return; const more = asked?.rank === 3; if (asked) asked.rank = rank;
    if (what === 'new') ear(more ? `And something else, ${w}.` : now > 220 ? `Something answered. Far off, ${w}.` : now > 70 ? `Something answered, ${w} of here.` : 'Something answered. It is close.', { dur: 6, tone: 1 });
    else if (what === 'closer') ear(now < 45 ? 'Very close now.' : `That narrows it. Somewhere in ${Math.max(10, Math.round(rec.r * 2 / 10) * 10)} metres, ${w}.`, { dur: 5, tone: 1 });
    else if (what === 'same') ear('The same answer. Try from somewhere else.', { dur: 4 });
  }
  /** how far, as honestly as an echo can say it */
  const vague = d => d < 60 ? `${Math.round(d)} m` : d < 180 ? `about ${Math.round(d / 20) * 20} m` : d < 420 ? 'some way off' : 'far off';
  /** what the compass should show: [{id, kind, state, x, z, d, w (half width, radians), k (0..1 fade), pop, text}] */
  function marks() {
    const p = P()?.pos, B = book(), out = []; if (!p) return out;
    for (const a of answers) { const rec = B[a.s.id]; if (!rec) continue; const f = rec.s === 'found', q = f ? posOf(a.s) : rec, d = Math.hypot(q.x - p.x, q.z - p.z), real = Math.hypot(posOf(a.s).x - p.x, posOf(a.s).z - p.z), ex = real < 60 || f; out.push({ id: a.s.id, kind: a.s.kind, state: rec.s, x: ex ? posOf(a.s).x : q.x, z: ex ? posOf(a.s).z : q.z, d: real, w: ex ? .03 : clamp(Math.atan2(rec.r, Math.max(d, 1)), .04, .7), k: clamp((FADE - a.t) / 6, 0, 1), pop: Math.exp(-a.t * 2.2), text: ex ? `${Math.round(real)} m` : vague(real) }); }
    return out;
  }

  // ================================================================ light: one full-screen pass after the particles, only while something is lit.
  // The ring is found from the depth buffer, so it runs over every stone, wall and boot it meets.
  const U = { uD: { value: null }, uPr: { value: new THREE.Vector4() }, uNF: { value: new THREE.Vector2() }, uCW: { value: new THREE.Matrix4() }, uR: { value: rings.map(() => new THREE.Vector4()) }, uRk: { value: rings.map(() => new THREE.Vector4()) }, uG: { value: Array.from({ length: GLOWS }, () => new THREE.Vector4()) }, uGc: { value: Array.from({ length: GLOWS }, () => new THREE.Vector4()) }, uLum: { value: 1 }, uMul: { value: 1 } };
  const pass = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, toneMapped: false, uniforms: U,
    vertexShader: 'varying vec2 vU; void main(){ vU = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: /* glsl */`precision highp float; varying vec2 vU; uniform highp sampler2D uD; uniform vec4 uPr; uniform vec2 uNF; uniform mat4 uCW; uniform vec4 uR[${RINGS}], uRk[${RINGS}], uG[${GLOWS}], uGc[${GLOWS}]; uniform float uLum, uMul;
      const vec3 TEAL = vec3(.10, .80, .70), BONE = vec3(.95, .74, .46);
      void main() {
        float d = texture2D(uD, vU).r, z = uNF.x * uNF.y / max(uNF.y - d * (uNF.y - uNF.x), 1e-6); bool sky = d >= 1. || z > 9000.;
        vec3 v = vec3((vU * 2. - 1. + uPr.zw) / uPr.xy, -1.), w = mat3(uCW) * v, P = uCW[3].xyz + w * z, N = normalize(cross(dFdx(P), dFdy(P)) + 1e-9); vec3 add = vec3(0.); float mul = 0.;
        if (!sky) for (int i = 0; i < ${RINGS}; i++) { vec4 k = uRk[i]; if (k.x <= 0.) continue;
          vec3 o = P - uR[i].xyz; float r = uR[i].w, l = length(o), e = l - r, wd = .16 + r * .02; if (e > wd * 3. || e < -4. - r * .62) continue;
          float front = exp(-e * e / (wd * wd)), wake = e < 0. ? pow(max(0., 1. + e / (3. + r * .55)), 2.2) : 0., lace = exp(-pow((e + wd * 5.) / (wd * 1.1), 2.)) * .35;
          float face = clamp(.55 - 1.5 * dot(N, o / max(l, .05)), .2, 1.7); // stones light up on the side the wave comes from
          float q = k.x * (front + lace + wake * .3) * face; vec3 c = k.y < .5 ? mix(TEAL, BONE, .14) : k.y < 1.5 ? BONE : TEAL;
          add += c * q; mul += q; }
        float el = w.y / max(length(w.xz), 1e-4); vec2 h = normalize(w.xz); float behind = sky ? 1. : smoothstep(18., 60., z);
        if (behind > 0.) for (int i = 0; i < ${GLOWS}; i++) { vec4 g = uG[i]; if (g.w <= 0.) continue; float a = 1. - dot(h, g.xy); if (a > .6) continue; a = sqrt(2. * max(a, 0.)) / g.z; float y = el - uGc[i].x;
          float s = exp(-a * a) * (y > 0. ? .72 * exp(-y / .022) + .28 * exp(-y / .10) : exp(y / .014)); add += (uGc[i].y < .5 ? BONE : TEAL) * s * g.w * behind * .5; }
        if (mul + add.r + add.g <= 0.) discard;
        gl_FragColor = vec4(add * uLum, 1. + mul * uMul);
      }` });
  const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), pass); quad.frustumCulled = false; const sc = new THREE.Scene(), oc = new THREE.Camera(); sc.add(quad); sc.matrixWorldAutoUpdate = false;
  let lit = false;
  if (G.fx) { const inner = G.fx.render; G.fx.render = (r, color, depth) => { inner?.call(G.fx, r, color, depth); if (!lit || !depth) return; const c = G.camera, e = c.projectionMatrix.elements; U.uD.value = depth; U.uPr.value.set(e[0], e[5], e[8], e[9]); U.uNF.value.set(c.near, c.far); U.uCW.value.copy(c.matrixWorld); const ac = r.autoClear, o = r.getRenderTarget(); r.autoClear = false; r.setRenderTarget(color ?? null); r.render(sc, oc); r.setRenderTarget(o); r.autoClear = ac; }; }

  const hzAt = (dx, dz, far) => { const c = G.camera.position; let m = -.3; for (let i = 1; i <= 18; i++) { const d = 25 + (far - 25) * (i / 18) ** 1.6; m = Math.max(m, (gy(c.x + dx * d, c.z + dz * d) - c.y) / d); } return m; };
  function light(dt) {
    lit = false; const day = clamp((G.sun?.dir?.y ?? 0) * 3, 0, 1) * (1 - .6 * (G.env?.dust ?? 0)); U.uLum.value = G.hollow?.active ? .05 : lerp(.022, 1.9, Math.sqrt(day)); U.uMul.value = lerp(2.2, .35, day);
    rings.forEach((r, i) => { const k = U.uRk.value[i]; if (r.on) { r.t += dt; const R = r.col ? 9 * r.t + 3 * r.t * r.t : ringR(r.t); if (R > r.max) r.on = false; else { U.uR.value[i].set(r.p.x, r.p.y, r.p.z, R); k.set(r.k * sstep(0, .1, r.t) * (1 - sstep(.45, 1, R / r.max)) * (r.col ? 1 : .35 + .65 * Math.exp(-R / 70)), r.col, 0, 0); lit = true; return; } } k.x = 0; });
    for (let i = 0; i < GLOWS; i++) U.uG.value[i].w = 0;
    answers.slice(-GLOWS).forEach((a, i) => { const k = a.t < .5 ? sstep(0, .5, a.t) : Math.exp(-(a.t - .5) * .75); if (k < .02 || a.d < 45) return; const B = book()[a.s.id]; if ((a.hzT -= dt) <= 0) { a.hzT = .2; const h = hzAt(a.dx, a.dz, clamp(a.d, 120, 900)); a.hz = a.hz0 ? h : a.hz || h; a.hz = h; } U.uG.value[i].set(a.dx, a.dz, clamp((B?.r ?? 60) / Math.max(a.d, 30), .05, .24), k); U.uGc.value[i].set(a.hz, a.s.kind === 'salvage' ? 0 : 1, 0, 0); lit = true; });
  }

  // ================================================================ jet pack: what it looks and sounds like
  const jet = { get fuel() { return G.controller?.jet?.fuel ?? 1; }, get on() { return !!G.controller?.jet?.on; } };
  const plumeU = { uT: { value: 0 }, uK: { value: 0 }, uL: { value: 1 } }; let plumes = null, vents = [], dustE = null, jetA = 0, jk = 0, was = false;
  function buildJet() {
    const s = P()?.sockets?.back; if (!s || plumes) return; const N = 18, H = 7, L = 1.25, pos = [], uv = [], idx = [];
    for (const side of [-1, 1]) { const b = pos.length / 3; for (let j = 0; j <= H; j++) for (let i = 0; i <= N; i++) { const v = j / H, a = i / N * 6.2832, r = .016 + .17 * v ** .8; pos.push(side * (.15 + v * .16) + Math.cos(a) * r, -.34 - v * L, .06 - v * .22 + Math.sin(a) * r); uv.push(i / N * 3, v); } for (let j = 0; j < H; j++) for (let i = 0; i < N; i++) { const o = b + j * (N + 1) + i; idx.push(o, o + 1, o + N + 1, o + 1, o + N + 2, o + N + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    plumes = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: plumeU, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      vertexShader: 'varying vec2 vU; varying float vF; uniform float uK; void main(){ vU = uv; vec3 p = position; p.y = mix(-.34, p.y, .25 + .75 * uK); vec4 m = modelViewMatrix * vec4(p, 1.); vF = abs(dot(normalize(normalMatrix * normal), normalize(-m.xyz))); gl_Position = projectionMatrix * m; }',
      fragmentShader: `varying vec2 vU; varying float vF; uniform float uT, uK, uL; float h(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.3); return fract(p.x * p.y); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
        void main(){ float s = .45 + .8 * n(vec2(vU.x * 5., vU.y * 3.5 - uT * 9.)) * n(vec2(vU.x * 11. + 4., vU.y * 7. - uT * 15.)) * 2.; float a = pow(1. - vU.y, 1.7) * smoothstep(0., .03, vU.y) * vF * vF * s * uK; gl_FragColor = vec4(vec3(.93, .96, 1.) * uL, clamp(a * .8, 0., .85)); }` }));
    plumes.frustumCulled = false; plumes.renderOrder = 8; plumes.visible = false; s.add(plumes);
    if (G.fx?.emitter) { vents = [-1, 1].map(() => G.fx.emitter('vent', { on: false, rate: .2, scale: .5, count: 4 })); dustE = G.fx.emitter('dust', { on: false, rate: 1, scale: 1 }); }
  }
  const wp = new V3(), wd = new V3();
  function jets(dt) {
    if (!plumes) buildJet(); const on = jet.on, p = P(); if (!p) return; if (on !== was) { was = on; if (on) { sfx('jet_start', { pos: p.pos, vol: .8 }); hintDone('jet'); } else if (jet.fuel <= .001) sfx('jet_empty', { pos: p.pos }); loop('jet', on, { vol: .8 }); }
    jk = damp(jk, on ? 1 : 0, on ? 16 : 11, dt); if (!plumes) return; plumes.visible = jk > .02; plumeU.uT.value += dt; plumeU.uK.value = jk * (.9 + .1 * Math.sin(plumeU.uT.value * 41)); plumeU.uL.value = lerp(.03, .9, Math.sqrt(clamp((G.sun?.dir?.y ?? 0) * 3, 0, 1)));
    const s = p.sockets.back; vents.forEach((v, i) => { v.on = on; if (!on) return; const k = i ? 1 : -1; s.localToWorld(v.pos.set(k * .17, -.45, .03)); v.dir.copy(s.localToWorld(wd.set(k * .3, -1.45, -.17)).sub(v.pos)).normalize(); v.vel.copy(p.vel); });
    if (dustE) { const gyy = p.groundAt?.(p.pos.x, p.pos.z, p.pos.y, .3) ?? 0, hgt = p.pos.y - gyy, near = 1 - clamp(hgt / 4.5, 0, 1); dustE.on = on && near > 0 && p.surfaceAt(p.pos.x, p.pos.z) !== 'metal'; if (dustE.on) { jetA = (jetA + 2.39996) % 6.28319; const a = jetA, v = 2.2 + 3 * near; dustE.pos.set(p.pos.x + Math.cos(a) * .35, gyy + .06, p.pos.z + Math.sin(a) * .35); dustE.vel.set(Math.cos(a) * v, .1, Math.sin(a) * v); dustE.rate = .7 + 2.2 * near; dustE.scale = .7 + .5 * near; } }
  }

  // ================================================================ first-use hints: shown until the thing has been done once
  const HINTS = { listen: { flag: 'listener', key: 'Q', pad: 'R3', touch: 'Listen', text: 'to thump the ground and listen', when: () => P().grounded && !P().indoors }, jet: { flag: 'jet', key: 'Space', pad: 'A', touch: 'Jump', text: 'held in the air fires the jets. Save a puff for the landing', when: () => !P().indoors } };
  let hint = null, hintT = 0, rest = 0;
  function hintDone(k) { const s = st(); if (!s) return; (s.hints ??= {})[k] = 1; if (hint === k) { hint = null; emit('hint', null); rest = 4; } }
  function hints(dt) { // dt about a quarter second
    const s = st(); if (!s?.running) return; if (hint) { if ((hintT -= dt) < 0 || !HINTS[hint].when()) { hint = null; rest = 45; emit('hint', null); } return; } if ((rest -= dt) > 0 || busy() || P().seated || G.hollow?.active) return;
    for (const k in HINTS) if (s.flags[HINTS[k].flag] && !s.hints?.[k] && HINTS[k].when()) { hint = k; hintT = 16; emit('hint', { id: k, ...HINTS[k] }); return; }
  }

  // ================================================================ events, frame
  const on = (n, f) => G.events.on(n, f);
  const reset = () => { queue.length = answers.length = 0; for (const r of rings) r.on = false; cool = want = 0; quietAt = -1; asked = null; if (hint) { hint = null; emit('hint', null); } rest = 2; sync(); };
  on('key:listen', () => pulse()); on('missionsReset', reset); on('restored', reset); on('newgame', reset);
  on('specimen', d => { const s = st(); if (!s || !d?.id || !d.pos) return; const q = d.pos.y < -100 ? signals.find(k => k.id === 'hole') ?? d.pos : d.pos; (s.sightings ??= {})[d.id] ??= [Math.round(q.x), Math.round(q.z)]; });
  let slow = 0;
  function update(dt) {
    if (!dt) return; cool -= dt; if (want > 0) { want -= dt; if (P()?.grounded) pulse(); }
    for (let i = queue.length - 1; i >= 0; i--) if ((queue[i].t -= dt) <= 0) { const [k] = queue.splice(i, 1); if (!G.hollow?.active) answer(k); }
    if (quietAt > 0 && (quietAt -= dt) <= 0) { ear(asked?.high ? 'Nothing answers, even from up here.' : 'Nothing answers.', { dur: 3.5 }); quietAt = -1; }
    for (let i = answers.length - 1; i >= 0; i--) if ((answers[i].t += dt) > FADE) answers.splice(i, 1);
    light(dt); jets(dt);
    if ((slow += dt) > .25) { const p = P()?.pos; if (p && st()?.running && !G.hollow?.active && !P().dead) for (const s of signals) { const q = posOf(s); if (Math.abs(q.x - p.x) < s.r && Math.hypot(q.x - p.x, q.z - p.z) < s.r && p.y - gy(p.x, p.z) < 12 && isLive(s)) found(s); } hints(slow); slow = 0; }
  }
  buildJet(); sync();
  return { signals, addSignal, pulse, jet, heard, marks, answers, vague, posOf, isLive, range: () => (lookout(P().pos) ? 2 : 1), get cooldown() { return Math.max(0, cool / COOLDOWN); }, update,
    async warm({ compile }) { await compile(sc, oc); if (plumes) { plumes.visible = true; await compile(G.scene); plumes.visible = false; } } };
}
