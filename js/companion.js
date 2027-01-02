// Grandad: the old rover at the end of the valley. Two cells wake him, then he minds the panels or comes along.
// The model is one baked lump, so at load it is sorted by connected part into wheels, steering legs, rocker, bogie, mast and head
// and re-hung on a real rocker-bogie: one skinned mesh, rigid bones, still one draw call.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2, { sin, cos, abs, min, max, hypot, atan2, sign, exp, PI } = Math;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => a - TAU * Math.floor((a + PI) / TAU), damp = (a, b, k, dt) => a + (b - a) * (1 - exp(-k * dt)), ease = k => k * k * (3 - 2 * k), toward = (a, b, d) => a + clamp(b - a, -d, d);
// wheel centres in his own level frame: x to his left, z forwards
const WZ = [1.147, -.036, -1.112], WX = [1.063, 1.184, 1.063], WR = .262, TREAD = 1.1, RP = V(.8, .926, .27), BP = V(.8, .669, -.485), NECK = V(-.555, 1.5, .775), TILT = V(-.555, 1.90, .775);
const CENTRES = [[1.21, -.055, -.08], [-1.135, .275, -.05], [1.09, -.145, 1.1], [-1.015, .155, 1.125], [1.09, .055, -1.15], [-1.015, .345, -1.125]];
const BODY = 0, MAST = 1, HEAD = 2, ROCK = 3, BOG = 5, STEER_F = 7, STEER_R = 9, WHEEL = 11, BONES = 17; // left is even, right is +1

function classify(a, b) { // bounds of one connected part -> bone
  const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, cz = (a[2] + b[2]) / 2, x = abs(cx), xi = min(abs(a[0]), abs(b[0])), s = cx > 0 ? 0 : 1;
  if (x > .55) {
    for (let i = 0; i < 3; i++) if (abs(cz - WZ[i]) < .27 && b[1] < .56 && xi > (i === 1 ? 1.0 : .875)) return WHEEL + i * 2 + s;
    for (const i of [0, 2]) if (abs(cz - WZ[i]) < .17 && xi > .62 && b[1] < .88 && a[1] > .2) return (i ? STEER_R : STEER_F) + s;
    if (x > .86 && cz < .06 && cz > -1.08 && cy < .72) return BOG + s; if (x > .72 && cy > .55 && cy < 1 && cz > -.6 && cz < 1.12) return ROCK + s;
  }
  if (cx < -.25 && cz > .4 && a[1] > 1.84) return HEAD; if (cx < -.25 && cz > .4 && a[1] > 1.49) return MAST; return BODY;
}

export function createCompanion(G) {
  const C = { awake: false, pos: V(), yaw: 0, mode: 'tend', speed: 0, doing: 'asleep', toggle() {}, update() {} }, src = G.props?.placed?.oldrover, T = G.terrain; if (!src || !T) return C;
  const S = () => G.missions?.state, flagged = () => !!S()?.flags?.grandad, emit = (n, d) => G.events.emit(n, d), play = (n, o) => G.audio?.play?.(n, o), H = (x, z) => T.height(x, z);

  /* ---------------------------------------------------------------- re-hang the model */
  const lvl = new THREE.Matrix4(); { const l = V(.990, -.139, -.012).normalize(), u = V(.140, .987, .085), f = l.clone().cross(u).normalize(), o = V(); u.copy(f).cross(l); for (const c of CENTRES) o.add(V(...c)); o.multiplyScalar(1 / 6).addScaledVector(u, -.27); lvl.makeBasis(l, u, f).setPosition(o); } // level frame -> model
  const unl = lvl.clone().invert(), bones = Array.from({ length: BONES }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; return b; }), skel = new THREE.Skeleton(bones, bones.map(() => unl.clone())), root = new THREE.Group(); root.name = 'grandad'; root.matrixAutoUpdate = false; G.scene.add(root);
  src.updateMatrixWorld(true); const place = src.matrixWorld.clone(), toModel = place.clone().invert(), mounds = [], parts = []; let headYaw = 0; const eye = V(-.58, 2.0, .9); { const hn = V();
    for (const m of (() => { const a = []; src.traverse(o => { if (o.isMesh) a.push(o); }); return a; })()) {
      let drift = false; for (let p = m; p && p !== src; p = p.parent) if (/drift/.test(p.name)) drift = true; if (drift) { mounds.push(m); continue; }
      const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, n = P.count, M = toModel.clone().multiply(m.matrixWorld), L = unl.clone().multiply(M), v = V(), par = new Int32Array(n), find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }; for (let i = 0; i < n; i++) par[i] = i;
      const key = new Map(), Q = new Float32Array(n * 3); for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(L); Q[i * 3] = v.x; Q[i * 3 + 1] = v.y; Q[i * 3 + 2] = v.z; const k = (Math.round(v.x * 4000) + 20000) * 4e9 + (Math.round(v.y * 4000) + 20000) * 6e4 + Math.round(v.z * 4000) + 20000, j = key.get(k); if (j === undefined) key.set(k, i); else par[find(i)] = find(j); }
      const I = g.index?.array, top = g.userData.lods?.[0], i0 = top?.[0] ?? 0, i1 = I ? (top ? i0 + top[1] : I.length) : 0; for (let t = i0; t < i1; t += 3) { const a = find(I[t]); par[find(I[t + 1])] = a; par[find(I[t + 2])] = a; }
      const box = new Map(); for (let i = 0; i < n; i++) { const r = find(i); let b = box.get(r); if (!b) box.set(r, b = { a: [9, 9, 9], b: [-9, -9, -9], k: 0 }); for (let c = 0; c < 3; c++) { const q = Q[i * 3 + c]; if (q < b.a[c]) b.a[c] = q; if (q > b.b[c]) b.b[c] = q; } }
      for (const b of box.values()) b.k = classify(b.a, b.b); if (/lens/.test(m.material?.name ?? '')) { let bd = 0; for (const b of box.values()) if (b.k === HEAD) { const d = hypot(b.b[0] - b.a[0], b.b[1] - b.a[1], b.b[2] - b.a[2]); if (d > bd) { bd = d; eye.set((b.a[0] + b.b[0]) / 2, (b.a[1] + b.b[1]) / 2, (b.a[2] + b.b[2]) / 2); } } } const si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4), lens = /lens/.test(m.material?.name ?? ''); for (let i = 0; i < n; i++) { const k = box.get(find(i)).k; si[i * 4] = k; sw[i * 4] = 255; if (lens && k === HEAD && N) { v.fromBufferAttribute(N, i).transformDirection(L); if (abs(v.y) < .5) hn.add(v); } }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
      const mat = lens ? m.material.clone() : m.material, s = new THREE.SkinnedMesh(g, mat); if (lens) { mat.name = 'grandad-eyes'; mat.emissive = new THREE.Color(0xffd29a); mat.emissiveIntensity = 0; C.eyes = mat; } s.name = 'grandad:' + (lens ? 'lens' : 'body'); s.castShadow = m.castShadow; s.receiveShadow = m.receiveShadow; s.renderOrder = m.renderOrder; s.matrixAutoUpdate = false; s.matrix.copy(M); s.onBeforeRender = m.onBeforeRender; s.onBeforeShadow = m.onBeforeShadow;
      s.boundingSphere = new THREE.Sphere(V(0, 1, 0).applyMatrix4(M.clone().invert()), 2.7 / M.getMaxScaleOnAxis()); root.add(s); s.bind(skel, M); m.parent.remove(m); m.matrixWorld = s.matrixWorld; parts.push(s); // the level of detail hook measures from the old mesh: give it the new one's place
    } if (hn.lengthSq() > 1e-6) headYaw = atan2(hn.x, hn.z); }
  for (const m of mounds) m.userData.y0 = m.matrix.clone();

  // one lamp, there from the start at zero so no shader is ever rebuilt for it, and a soft glow round the eye
  const lamp = new THREE.SpotLight(0xffe2b8, 0, 26, .78, .9, 1.5); lamp.castShadow = false; lamp.name = 'grandadLamp'; G.scene.add(lamp, lamp.target);
  const glow = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,226,178,1)'); g.addColorStop(.12, 'rgba(255,206,140,.30)'); g.addColorStop(.4, 'rgba(255,180,110,.05)'); g.addColorStop(1, 'rgba(255,170,100,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 })); s.scale.setScalar(.7); s.visible = false; s.name = 'grandad-glow'; G.scene.add(s); return s; })();

  /* ---------------------------------------------------------------- state */
  const deadRoot = place.clone().multiply(lvl), D = { p: V(), q: new THREE.Quaternion(), yaw: 0 }; deadRoot.decompose(D.p, D.q, V()); { const f = V(0, 0, 1).transformDirection(deadRoot); D.yaw = atan2(f.x, f.z); }
  const pos = C.pos, col = (() => { let b = null, bd = 1; for (const c of G.colliders) if (c.type === 'cyl') { const d = hypot(c.x - src.position.x, c.z - src.position.z); if (d < bd) { bd = d; b = c; } } if (!b) G.colliders.push(b = { type: 'cyl', x: 0, z: 0, r: 1.5, y0: 0, y1: 0 }); b.companion = true; return b; })(), R_BODY = 1.32;
  let wakeT = -1, woken = false, yaw = D.yaw, v = 0, w = 0, lampK = 0, eyeK = 0, moundK = 0, rise = 0, dirty = true, ghost = false, unseen = 0, t = 0;
  let task = 'idle', tPanel = -1, tT = 0, goalX = 0, goalZ = 0, goalR = .5, hasGoal = false, face = NaN, nodT = -1, nodK = 1, away = 99, hint = 20, hintT = 0, stuck = 0, backT = 0, blockT = 0, greetT = 0, hintX = 0, hintZ = 0, detour = 0, tries = 0;
  let acc = 0, wacc = 0, lookT = 0, wantV = 0, wantW = 0, aimErr = 0, pivot = false, gaitP = 0, gaitV = 0; // what he is asking of himself, and how far the wheels still are from it
  const gaze = { y: 0, p: 0, vy: 0, vp: 0, n: 0, x: 0, h: 0, z: 0, on: false, dwell: 0, poi: 0 }, steer = new Float32Array(6), spin = new Float32Array(6), rock = [0, 0], bog = [0, 0], susp = { pitch: 0, roll: 0, y: 0, ok: false };
  const save = () => { const s = S(); if (!s || !C.awake) return; const c = s.companion ??= { x: 0, z: 0, yaw: 0, mode: 'tend' }; c.x = Math.round(pos.x * 100) / 100; c.z = Math.round(pos.z * 100) / 100; c.yaw = Math.round(yaw * 1000) / 1000; c.mode = C.mode; };
  function restore() {
    const on = flagged(), c = S()?.companion; wakeT = -1; woken = false; C.awake = on; v = w = 0; ghost = false; hasGoal = false; task = 'idle'; tPanel = -1; face = NaN; nodT = -1; stuck = backT = blockT = detour = tries = 0; plan.on = false; path.n = 0; susp.ok = false; hintT = 0; hint = 20; steer.fill(0);
    if (on && c && Number.isFinite(c.x + c.z + c.yaw)) { pos.set(c.x, 0, c.z); yaw = c.yaw; C.mode = c.mode === 'follow' ? 'follow' : 'tend'; } else { pos.copy(D.p); yaw = D.yaw; C.mode = 'tend'; }
    acc = wacc = lookT = wantV = wantW = gaitP = gaitV = 0; gaze.vy = gaze.vp = gaze.n = 0; gaze.on = false; rise = on ? 1 : 0; moundK = on ? 1 : 0; eyeK = on ? 1 : 0; lampK = 0; gaze.y = gaze.p = 0; dirty = true; pos.y = on ? H(pos.x, pos.z) : D.p.y; collider();
  }
  const collider = () => { col.x = C.awake ? pos.x : src.position.x; col.z = C.awake ? pos.z : src.position.z; col.r = C.awake ? R_BODY : 1.5; const y = H(col.x, col.z); col.y0 = y - 1; col.y1 = y + 1.7; };

  /* ---------------------------------------------------------------- where he may go */
  const tmp = V(), nrm = V();
  const boxD = (c, x, z) => { if (c.type === 'cyl') return hypot(x - c.x, z - c.z) - c.r; if (c.type === 'obb') { const s = sin(c.yaw), k = cos(c.yaw), dx = x - c.x, dz = z - c.z, lx = abs(dx * k - dz * s) - c.hx, lz = abs(dx * s + dz * k) - c.hz; return lx < 0 && lz < 0 ? max(lx, lz) : hypot(max(lx, 0), max(lz, 0)); } if (c.min) { const a = c.min, b = c.max, ax = a.x ?? a[0], az = a.z ?? a[2] ?? a[1], bx = b.x ?? b[0], bz = b.z ?? b[2] ?? b[1], lx = max(ax - x, x - bx), lz = max(az - z, z - bz); return lx < 0 && lz < 0 ? max(lx, lz) : hypot(max(lx, 0), max(lz, 0)); } return 99; };
  const nearC = [], nearF = []; let ncX = 1e9, ncZ = 1e9, ncN = 0; // colliders within reach, refreshed as he goes
  function gather(force) { if (!force && G.colliders.length === ncN && hypot(pos.x - ncX, pos.z - ncZ) < 6) return; ncX = pos.x; ncZ = pos.z; ncN = G.colliders.length; nearC.length = nearF.length = 0; for (const c of G.colliders) if (c !== col && boxD(c, ncX, ncZ) < 52) nearC.push(c); for (const f of G.floors ?? []) { const r = f.ramp, x0 = r ? r.x0 : f.min[0], x1 = r ? r.x1 : f.max[0], z0 = r ? r.z0 : f.min[1], z1 = r ? r.z1 : f.max[1]; if (max(x0 - ncX, ncX - x1, z0 - ncZ, ncZ - z1) < 52) nearF.push({ x0, x1, z0, z1, f }); } }
  const live = (c, y) => !c.off && c.y1 > y + .3 && c.y0 < y + 1.9 || c.type === 'box' && !c.off;
  /** how much room there is at a spot: metres to the nearest thing, negative inside it */
  function room(x, z, lim = 3) { let d = lim; const y = H(x, z); for (const c of nearC) if (live(c, y)) { const e = boxD(c, x, z); if (e < d) d = e; } for (const f of nearF) { if ((f.f.y ?? 0) > y + 1.9 && !f.f.ramp) continue; const e = hypot(max(f.x0 - x, x - f.x1, 0), max(f.z0 - z, z - f.z1, 0)); if (e < d) d = e; } const r = G.rover?.pos; if (r) { const e = hypot(r.x - x, r.z - z) - 1.7; if (e < d) d = e; } if (G.rocks?.collide) { tmp.set(x, y, z); G.rocks.collide(tmp, 1.25); const e = 1.25 - hypot(tmp.x - x, tmp.z - z); if (e < 1.249 && e < d) d = e; } return d; }
  const steep = (x, z) => { T.normal(x, z, nrm, .8); return nrm.y; }; // cos of the slope
  function cost(x, z) { const n = steep(x, z); if (n < .87) return -1; const d = room(x, z, 2.4); if (d < 1.40) return -1; return 1 + (2.4 - d) * 1.6 + max(0, .97 - n) * 34; }
  // a small grid search, spread over frames. Everything is allocated once.
  const GN = 76, GC = 1.1, NN = GN * GN, gs = new Float32Array(NN), gc = new Float32Array(NN), from = new Int32Array(NN), heap = new Int32Array(NN * 2), hf = new Float32Array(NN), st = new Uint8Array(NN), plan = { on: false, x0: 0, z0: 0, n: 0, goal: 0, best: 0, bh: 0, gx: 0, gz: 0, age: 9 }, path = { x: new Float32Array(400), z: new Float32Array(400), n: 0, i: 0 };
  const less = (a, b) => hf[heap[a]] < hf[heap[b]], swap = (a, b) => { const q = heap[a]; heap[a] = heap[b]; heap[b] = q; }, hpush = i => { let k = plan.n++; heap[k] = i; while (k) { const p = (k - 1) >> 1; if (!less(k, p)) break; swap(k, p); k = p; } }, hpop = () => { const r = heap[0]; heap[0] = heap[--plan.n]; let k = 0; for (;;) { let a = k * 2 + 1; if (a >= plan.n) break; if (a + 1 < plan.n && less(a + 1, a)) a++; if (!less(a, k)) break; swap(a, k); k = a; } return r; };
  const hx = i => plan.x0 + (i % GN + .5) * GC, hz = i => plan.z0 + ((i / GN | 0) + .5) * GC;
  const clearLine = (x0, z0, x1, z1) => { const L = hypot(x1 - x0, z1 - z0), n = Math.ceil(L / .8); for (let i = 1; i <= n; i++) { const k = i / n, x = x0 + (x1 - x0) * k, z = z0 + (z1 - z0) * k; if (hypot(x - x0, z - z0) > .9 && (room(x, z, 1.6) < 1.55 || steep(x, z) < .93)) return false; } return true; };
  function startPlan(gx, gz) { gather(); plan.age = 0; plan.gx = gx; plan.gz = gz; const d = hypot(gx - pos.x, gz - pos.z), R = GN * GC * .46; if (d < R && d < 34 && clearLine(pos.x, pos.z, gx, gz)) { path.n = 1; path.i = 0; path.x[0] = gx; path.z[0] = gz; plan.on = false; return; } if (d > R) { gx = pos.x + (gx - pos.x) / d * R; gz = pos.z + (gz - pos.z) / d * R; }
    plan.x0 = pos.x - GN * GC / 2; plan.z0 = pos.z - GN * GC / 2; st.fill(0); plan.n = 0; const s = (GN >> 1) * GN + (GN >> 1); plan.start = s; plan.goal = clamp((gz - plan.z0) / GC | 0, 0, GN - 1) * GN + clamp((gx - plan.x0) / GC | 0, 0, GN - 1); gs[s] = 0; from[s] = -1; st[s] = 1; gc[s] = 1; plan.best = s; plan.bh = hypot(hx(s) - hx(plan.goal), hz(s) - hz(plan.goal)); hf[s] = plan.bh; hpush(s); plan.on = true; }
  function stepPlan(budget) { const gx = hx(plan.goal), gz = hz(plan.goal); while (plan.n && budget-- > 0) { const i = hpop(); if (st[i] === 2) continue; st[i] = 2; const cx = i % GN, cz = i / GN | 0, h = hypot(hx(i) - gx, hz(i) - gz); if (h < plan.bh) { plan.bh = h; plan.best = i; } if (i === plan.goal) { plan.n = 0; break; }
      for (let dz = -1; dz < 2; dz++) for (let dx = -1; dx < 2; dx++) { if (!dx && !dz) continue; const nx = cx + dx, nz = cz + dz; if (nx < 0 || nz < 0 || nx >= GN || nz >= GN) continue; const j = nz * GN + nx; if (st[j] >= 2) continue; if (!st[j]) { const x = hx(j), z = hz(j); let c = cost(x, z); if (c < 0 && hypot(x - pos.x, z - pos.z) < 2.3) c = 9; if (c < 0) { st[j] = 3; continue; } gc[j] = c; gs[j] = 1e9; st[j] = 1; } const g = gs[i] + (dx && dz ? 1.4142 : 1) * GC * (gc[i] + gc[j]) * .5; if (g < gs[j] - 1e-4) { gs[j] = g; from[j] = i; hf[j] = g + hypot(hx(j) - gx, hz(j) - gz); if (plan.n < heap.length - 1) hpush(j); } } }
    if (!plan.n) { plan.on = false; let n = 0; for (let i = plan.best; i >= 0 && n < 400; i = from[i]) { path.x[n] = hx(i); path.z[n] = hz(i); n++; } for (let a = 0, b = n - 1; a < b; a++, b--) { let q = path.x[a]; path.x[a] = path.x[b]; path.x[b] = q; q = path.z[a]; path.z[a] = path.z[b]; path.z[b] = q; } path.n = n; path.i = min(1, n - 1); if (plan.best === plan.goal && hypot(plan.gx - gx, plan.gz - gz) < GC * 1.5 && n && room(plan.gx, plan.gz, 1.6) > 1.42) { path.x[n - 1] = plan.gx; path.z[n - 1] = plan.gz; } } }
  /** nearest clear place to (x, z), written to spot */
  const spot = V(); function freeSpot(x, z, r0 = 0, far = 16) { ncX = 1e9; const px = pos.x, pz = pos.z; pos.x = x; pos.z = z; gather(true); let ok = false; for (let r = r0; r <= far && !ok; r += 1) for (let a = 0, n = max(1, Math.round(r * 3)); a < n; a++) { const u = a / n * TAU, qx = x + cos(u) * r, qz = z + sin(u) * r; if (cost(qx, qz) > 0 && steep(qx, qz) > .95) { spot.set(qx, 0, qz); ok = true; break; } } pos.x = px; pos.z = pz; ncX = 1e9; if (!ok) spot.set(x, 0, z); return ok; }

  /* ---------------------------------------------------------------- what he does */
  /** he looks at a place before he sets off for it */
  const go = (x, z, r, f = NaN) => { if (!hasGoal && abs(v) < .1 && hypot(x - pos.x, z - pos.z) > max(r, 1)) lookT = C.mode === 'follow' ? .55 : 1.1, pivot = false; if (!hasGoal || hypot(x - goalX, z - goalZ) > .8) plan.age = 99; goalX = x; goalZ = z; goalR = r; hasGoal = true; face = f; }, halt = () => { hasGoal = false; path.n = 0; plan.on = false; };
  const nod = (k = 1) => { nodT = 0; nodK = k; };
  const canSee = (x, y, z, pad = .15) => { const c = G.camera; tmp.set(x, y, z).applyMatrix4(c.matrixWorldInverse); if (tmp.z > 0) return false; const k = c.projectionMatrix.elements; return abs(tmp.x * k[0] / tmp.z) < 1 + pad && abs(tmp.y * k[5] / tmp.z) < 1.3 + pad; };
  const dark = () => { const h = G.time.hour; return h < 7 || h > 17.6; }, storm = () => (G.env?.dust ?? 0) > .45;
  const panels = () => G.survival?.st?.panels, panelAt = i => G.interactables.find(q => q.id === 'panel_' + i)?.pos ?? null, PP = []; // positions are the panels' own, read once
  const panelPos = i => PP[i] ??= [[-12, -28], [-5, -28], [4, -28], [12, -28], [-13, -35], [-4, -35], [3, -35], [11, -35]][i];
  const DOOR = [0, 9], PARK = [-8.5, 14.5];
  function pickPanel() { const P = panels(); if (!P) return -1; let b = -1, bs = .14; for (let i = 0; i < P.length && i < 8; i++) if (P[i].up) { const q = panelPos(i), s = P[i].dust - hypot(q[0] - pos.x, q[1] - pos.z) * .006; if (P[i].dust > .14 && s > bs - .14 && (b < 0 || s > bs)) { bs = s; b = i; } } return b; }
  function thinkTend(dt) {
    const far = hypot(pos.x, pos.z + 10) > 75;
    if (!far && (dark() || storm())) { if (task !== 'park') { task = 'park'; tPanel = -1; freeSpot(...PARK); go(spot.x, spot.z, .7, atan2(DOOR[0] - spot.x, DOOR[1] - spot.z)); } C.doing = storm() ? 'sheltering' : 'parked'; return; }
    if (task === 'park') { task = 'idle'; halt(); }
    if (far) { task = 'home'; C.doing = 'coming home'; if (!hasGoal) go(-2, -18, 4); return; }
    if (task === 'home') { task = 'idle'; halt(); nod(); }
    if (task === 'clean') { const p = panels()?.[tPanel], q = panelPos(tPanel); if (!p?.up) { task = 'idle'; return; } C.doing = hasGoal ? 'off to a panel' : 'brushing a panel'; if (!hasGoal && hypot(goalX - pos.x, goalZ - pos.z) < 1.5) { if (abs(wrap(face - yaw)) > .12 && tT < 1) return; tT += dt; if (tT > 1) { const was = p.dust; p.dust = max(0, p.dust - dt * .24); if ((sweepT -= dt) < 0 && G.player && hypot(G.player.pos.x - pos.x, G.player.pos.z - pos.z) < 60) { sweepT = .35; fxp.set(q[0] + sweep(), H(q[0], q[1]) + 1.0, q[1]); G.fx?.burst?.('sift', fxp, { scale: .7, vel: brush.set(cos(tT * 1.5) * .9, 0, 0) }); } if (was > .35 && p.dust <= .35 || p.dust <= 0) { p.dust = p.dust <= 0 ? 0 : p.dust; G.survival?.applyWorld?.(); } if (p.dust <= 0) { task = 'idle'; tPanel = -1; tries = 0; nod(.7); tT = -1.5; } } } else if (!hasGoal) { tries++; task = 'idle'; } return; }
    if ((tT += dt) < 0) return; const i = pickPanel(); if (i >= 0 && tries < 12) { tPanel = i; tT = 0; task = 'clean'; const q = panelPos(i), zs = -2.75; let x = q[0], z = q[1] + zs; gather(true); if (cost(x, z) < 0) { z = q[1] - zs; if (cost(x, z) < 0) { freeSpot(q[0], q[1] + zs, 1, 5); x = spot.x; z = spot.z; } } go(x, z, .45, atan2(q[0] - x, q[1] - z)); return; }
    C.doing = 'keeping an eye on things'; if (task !== 'rest') { task = 'rest'; freeSpot(-17, -24); go(spot.x, spot.z, 1, PI * .5); } if (tries && (tT > 30)) { tries = 0; tT = 0; }
  }
  const fxp = V(), camD = V(), brush = V(), sweep = () => sin(tT * 1.5) * 1.2; // where along the panel he is working: his eye and the dust both follow it
   let sweepT = 0, sideK = 1, hold = 0;
  const open = s => { if (s.found || s.state === 'found' || s.id === 'grandad' || s.id === 'oldrover') return false; const m = S(); if (!m) return false; if (s.need && !G.missions.reached?.(s.need)) return false; return !(m.found?.includes?.(s.id) || m.signals?.[s.id] === 'found' || m.signals?.[s.id]?.s === 'found' || G.explore?.found?.has?.(s.id)); };
  function thinkFollow(dt) {
    const P = G.player; if (!P) return; const inMule = !!G.rover?.driving, px = inMule ? G.rover.pos.x : P.pos.x, pz = inMule ? G.rover.pos.z : P.pos.z, d = hypot(px - pos.x, pz - pos.z); C.doing = 'coming along';
    if (hintT > 0) { hintT -= dt; C.doing = 'pointing at something'; if (hintT <= 0) { hint = 45 + 25 * ((t * .37) % 1); face = NaN; } else if (d < 16) { halt(); face = atan2(hintX - pos.x, hintZ - pos.z); return; } else hintT = 0; }
    if ((hint -= dt) < 0 && d < 11 && !inMule) { hint = 6; let b = null, bd = 1e9; for (const s of G.explore?.signals ?? []) if (open(s)) { const x = s.x ?? s.pos?.x, z = s.z ?? s.pos?.z, e = hypot(x - pos.x, z - pos.z); if (e < bd && e > 14 && e < (s.range ?? 300) * 1.3) { bd = e; b = s; hintX = x; hintZ = z; } } if (b) { hintT = 6.5; halt(); chirp(1.25, .5); setNod = .9; return; } hint = 25; }
    G.camera.getWorldDirection(camD); const k = hypot(camD.x, camD.z) || 1, fx = camD.x / k, fz = camD.z / k, sp = P.speed ?? hypot(P.vel?.x ?? 0, P.vel?.z ?? 0);
    // behind the player's shoulder is where the camera lives: come up beside instead, on whichever side he is already on
    const side = (pos.x - px) * -fz + (pos.z - pz) * fx; if (abs(side) > 1.2) sideK = sign(side); hold += dt; const moving = sp > .4 || inMule;
    if (d > 7 || d < 2.5 || moving && (d > 5.4 || hold > .6)) { const bx = moving ? 3.6 : 3.2, bs = inMule ? 6 : 4.3; const gx = px + fx * bx - fz * bs * sideK, gz = pz + fz * bx + fx * bs * sideK; if (!hasGoal || hypot(gx - goalX, gz - goalZ) > 1.6) { go(gx, gz, .9); hold = 0; } } else if (hasGoal && d < 5 && d > 3.4 && !moving) halt(); if (!hasGoal) face = NaN;
  }
  let setNod = 0;
  const chirp = (rate = 1, vol = .8, d = 0) => play('servo_hello', { pos: fxp.set(pos.x, pos.y + 1.9, pos.z), rate, vol, delay: d });
  C.toggle = m => { if (!C.awake) return; C.mode = m ?? (C.mode === 'tend' ? 'follow' : 'tend'); task = 'idle'; tT = 0; tries = 0; tPanel = -1; hintT = 0; hint = 14; halt(); nod(1.2); greetT = 2.2; chirp(C.mode === 'follow' ? 1.12 : .94); save(); };
  C.point = (x, z, sec = 6.5) => { if (!C.awake) return; hintX = x; hintZ = z; hintT = sec; halt(); chirp(1.25, .5); };

  // out of sight and a long way off: he keeps going, in a straight line, at a pace nobody can check
  function ghostly(dt) {
    const c = G.camera.position, d = hypot(c.x - pos.x, c.z - pos.z), seen = d < 420 && canSee(pos.x, H(pos.x, pos.z) + 1, pos.z); unseen = seen ? 0 : unseen + dt; const P = G.player?.pos; if (!P) return false;
    if (C.mode === 'follow') { if (d > 75 && unseen > 3) { const k = G.camera; k.getWorldDirection(camD); const l = hypot(camD.x, camD.z) || 1, a = atan2(camD.x / l, camD.z / l) + PI + ((unseen * 1.7) % 1 - .5) * 1.5, x = P.x + sin(a) * 34, z = P.z + cos(a) * 34; if (freeSpot(x, z, 0, 8) && !canSee(spot.x, H(spot.x, spot.z) + 1, spot.z, .3)) { arrive(spot.x, spot.z, atan2(P.x - spot.x, P.z - spot.z)); unseen = 0; } } return false; }
    if (!hasGoal || C.mode !== 'tend') return ghost = false; const gd = hypot(goalX - pos.x, goalZ - pos.z);
    if (ghost) { if (gd < 44 || seen && d < 260 || d < 70) { ghost = false; if (freeSpot(pos.x, pos.z, 0, 12)) arrive(spot.x, spot.z, atan2(goalX - spot.x, goalZ - spot.z)); return false; } const s = 6 * dt / gd; pos.x += (goalX - pos.x) * s; pos.z += (goalZ - pos.z) * s; yaw = atan2(goalX - pos.x, goalZ - pos.z); v = 0; susp.ok = false; return true; }
    if (d > 90 && gd > 60 && unseen > 2) { ghost = true; halt1(); } return ghost;
  }
  const halt1 = () => { path.n = 0; plan.on = false; }, arrive = (x, z, a) => { pos.x = x; pos.z = z; yaw = a; v = w = acc = wacc = 0; gaze.on = false; susp.ok = false; path.n = 0; plan.on = false; plan.age = 99; stuck = 0; ncX = 1e9; };

  function drive(dt) {
    let want = 0, turn = 0; const P = G.player, driving = !!G.rover?.driving;
    if (hasGoal) {
      const gd = hypot(goalX - pos.x, goalZ - pos.z); plan.age += dt; if (gd < goalR) { hasGoal = false; path.n = 0; plan.on = false; stuck = 0; detour = 0; }
      else { if (!plan.on && (plan.age > 3.2 || !path.n && plan.age > .6 || hypot(plan.gx - goalX, plan.gz - goalZ) > 2.2 && plan.age > .7)) startPlan(goalX, goalZ); if (plan.on) stepPlan(110);
        if (path.n) { while (path.i < path.n - 1 && hypot(path.x[path.i] - pos.x, path.z[path.i] - pos.z) < 2.0) path.i++; const last = path.i >= path.n - 1, lx = path.x[path.i], lz = path.z[path.i], ld = hypot(lx - pos.x, lz - pos.z), e = wrap(atan2(lx - pos.x, lz - pos.z) - yaw);
          if (last && ld < .5 && gd > goalR) { if (gd < 2.6) { hasGoal = false; path.n = 0; } else if (plan.age > 1) plan.age = 99; }
          else { const pd = P ? hypot(P.pos.x - pos.x, P.pos.z - pos.z) : 0, top = C.mode === 'follow' ? (pd > 24 ? 5 : pd > 11 ? 4.2 : pd > 6.5 ? 3.3 : 1.75) : task === 'home' ? 2.6 : 1.6; if (abs(e) > .75) pivot = true; else if (abs(e) < .07) pivot = false; // too sharp to steer: stop, turn on the spot until he faces it, straighten the wheels, go
            want = pivot ? 0 : top * (1 - abs(e) * .9); turn = clamp(e * 1.5, -.62, .62); if (pivot) { if (abs(v) > .12) turn = 0; else turn += sign(e) * .08; } else { const m = max(v, .5) / 1.9; turn = clamp(turn, -m, m); } if (last) want = min(want, .25 + (ld) * .8); const n = steep(pos.x, pos.z); want *= clamp((n - .80) * 9, .35, 1); } } }
    } else if (face === face) { const e = wrap(face - yaw); if (abs(e) > .05) turn = clamp(e * 1.3, -.5, .5); }
    if (backT > 0) { backT -= dt; want = -.6; turn = detour & 1 ? .32 : -.32; }
    // never through things, never into people
    const lim = (sx, d) => { let r = 9; for (const o of [.45, 1.0]) { const x = pos.x + sin(yaw) * o * sx, z = pos.z + cos(yaw) * o * sx; r = min(r, room(x, z, 1.5)); } return r; };
    if (want) { const s = sign(want), ahead = lim(s), here = room(pos.x, pos.z, 1.5); if (ahead < 1.02 && ahead < here - .02) { want = 0; blockT += dt; } else blockT = max(0, blockT - dt); }
    if (P && !driving && abs(P.pos.y - pos.y) < 3) { const dx = P.pos.x - pos.x, dz = P.pos.z - pos.z, d = hypot(dx, dz), f = (dx * sin(yaw) + dz * cos(yaw)) * sign(want || 1); if (d < R_BODY + .36 + .95 && f > .1) { want *= clamp((d - R_BODY - .36 - .25) / .7, 0, 1); greetT = max(greetT, .6); if (!want && hasGoal) { blockT += dt * .4; } } }
    // look, then set the wheels, then go: nothing rolls until they point the right way
    wantV = want; wantW = turn; if (lookT > 0) { lookT -= dt; if (backT <= 0) want = turn = wantV = wantW = 0; } { const k = clamp((aimErr - .10) / .4, 0, 1), g = 1 - ease(k); want *= g; turn *= g; }
    acc = toward(acc, clamp((want - v) * (abs(want) < abs(v) ? 5 : 3), -3.2, 1.5), dt * 11); v += acc * dt; if (!want && abs(v) < .03) v = acc = 0; if (P && !driving && v) { const nx = pos.x + sin(yaw) * v * dt, nz = pos.z + cos(yaw) * v * dt, a = hypot(P.pos.x - pos.x, P.pos.z - pos.z), b = hypot(P.pos.x - nx, P.pos.z - nz); if (b < R_BODY + .36 + .12 && b < a && abs(P.pos.y - pos.y) < 3) v = 0; }
    wacc = toward(wacc, clamp((turn - w) * 6, -1.8, 1.8), dt * 14); w += wacc * dt; if (abs(w) < .006 && !turn) w = wacc = 0; yaw = wrap(yaw + w * dt); pos.x += sin(yaw) * v * dt; pos.z += cos(yaw) * v * dt;
    if (hasGoal && abs(v) < .12 && abs(w) < .1 && backT <= 0 && lookT <= 0 && aimErr < .3) { stuck += dt; } else stuck = max(0, stuck - dt * 2);
    if (stuck > 2.4 || blockT > 1.2) { stuck = blockT = 0; detour++; plan.age = 99; if (detour > 1) { const b = lim(-1); if (b > 1.05) backT = 1.3; } if (detour > 7) { detour = 0; if (task === 'clean') { task = 'idle'; tries++; } halt(); if (!canSee(pos.x, pos.y + 1, pos.z) && freeSpot(pos.x, pos.z, 1, 10)) arrive(spot.x, spot.z, yaw); } }
  }

  /* ---------------------------------------------------------------- pose */
  const A = bones.map(b => b.matrixWorld), rootM = new THREE.Matrix4(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), eul = new THREE.Euler(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), p1 = V(), ONE = V(1, 1, 1), lastTrack = V(1e9, 0, 0), rise6 = new Float32Array(6);
  /** ry about y, then rx about x, around a pivot, on top of a parent */
  const joint = (k, par, px, py, pz, ry, rx) => { eul.set(rx, ry, 0, 'YXZ'); m1.makeRotationFromEuler(eul); const e = m1.elements; e[12] = px - (e[0] * px + e[4] * py + e[8] * pz); e[13] = py - (e[1] * px + e[5] * py + e[9] * pz); e[14] = pz - (e[2] * px + e[6] * py + e[10] * pz); A[k].multiplyMatrices(par, m1); };
  const sampleWheel = (x, z, s, c) => { let m = -1e9; for (let i = -1; i < 2; i++) { const o = i * .13, h = H(x + s * o, z + c * o) + (i ? -.0345 : 0); if (h > m) m = h; } return m; };
  function pose(dt) {
    const s = sin(yaw), c = cos(yaw), sag = (1 - rise);
    let mean = 0; for (let i = 0; i < 6; i++) { const r = i >> 1, sx = i & 1 ? -1 : 1; mean += rise6[i] = sampleWheel(pos.x + c * WX[r] * sx + s * WZ[r], pos.z - s * WX[r] * sx + c * WZ[r], s, c); } mean /= 6;
    let yL = 0, yR = 0, pit = 0; for (let k = 0; k < 2; k++) { const hf = rise6[k] - mean, hm = rise6[2 + k] - mean, hr = rise6[4 + k] - mean, b = atan2(hm - hr, 1.076), yb = hr + (hm - hr) * .583, r = atan2(hf - yb, 1.632), y = yb + (hf - yb) * .4626; rock[k] = r; bog[k] = b; pit += r * .5; if (k) yR = y; else yL = y; }
    const roll = atan2(yL - yR, TREAD * 2), ty = mean + (yL + yR) / 2, k = susp.ok ? 9 : 1e4; susp.pitch = damp(susp.pitch, pit, k, dt); susp.roll = damp(susp.roll, roll, k, dt); susp.y = susp.ok ? damp(susp.y, ty, 14, dt) : ty; susp.ok = true; { const a = (acc * .016 - gaitP) * 90 - gaitV * 7; gaitV += a * (susp.ok ? min(dt, .034) : 0); gaitP = clamp(gaitP + gaitV * min(dt, .034), -.05, .05); } const np = nodBody * .03 + gaitP; // he rocks back as he pulls away and dips as he stops
    eul.set(-(susp.pitch + np), yaw, susp.roll, 'YXZ'); q1.setFromEuler(eul); pos.y = susp.y; p1.set(pos.x, susp.y + .926 - .926 * cos(susp.pitch) * cos(susp.roll) - .27 * sin(susp.pitch), pos.z);
    if (rise < 1) { q1.slerp(D.q, 1 - rise); p1.lerp(D.p, 1 - rise); } rootM.compose(p1, q1, ONE); A[BODY].copy(rootM);
    for (let i = 0; i < 2; i++) { const sx = i ? -1 : 1; joint(ROCK + i, rootM, RP.x * sx, RP.y, RP.z, 0, -(rock[i] - susp.pitch - np) * rise); joint(BOG + i, A[ROCK + i], BP.x * sx, BP.y, BP.z, 0, -(bog[i] - rock[i]) * rise);
      joint(STEER_F + i, A[ROCK + i], 1.065 * sx, 0, WZ[0], steer[i], 0); joint(STEER_R + i, A[BOG + i], 1.065 * sx, 0, WZ[2], steer[4 + i], 0);
      joint(WHEEL + i, A[STEER_F + i], WX[0] * sx, .269, WZ[0], 0, spin[i]); joint(WHEEL + 2 + i, A[BOG + i], WX[1] * sx, .271, WZ[1], 0, spin[2 + i]); joint(WHEEL + 4 + i, A[STEER_R + i], WX[2] * sx, .269, WZ[2], 0, spin[4 + i]); }
    joint(MAST, rootM, NECK.x, NECK.y, NECK.z, gaze.y * 1, 0); eul.set(0, 0, 0); tiltHead(gaze.p + gaze.n + .52 * (1 - headUp));
    root.matrix.multiplyMatrices(rootM, unl); root.matrixWorldNeedsUpdate = true; root.updateMatrixWorld(true);
  }
  // the head nods across its own face, which is not square to the body
  const ax = V(), tq = new THREE.Quaternion(); function tiltHead(a) { ax.set(cos(headYaw), 0, -sin(headYaw)); tq.setFromAxisAngle(ax, a); m1.makeRotationFromQuaternion(tq); const e = m1.elements, px = TILT.x, py = TILT.y, pz = TILT.z; e[12] = px - (e[0] * px + e[4] * py + e[8] * pz); e[13] = py - (e[1] * px + e[5] * py + e[9] * pz); e[14] = pz - (e[2] * px + e[6] * py + e[10] * pz); A[HEAD].multiplyMatrices(A[MAST], m1); }
  let nodBody = 0, headUp = 0; const sv6 = new Float32Array(6);
  function wheels(dt) { // the legs turn to where he means to go; each wheel rolls exactly as far as the ground passes under it, along the way it points
    const going = abs(wantV) + abs(wantW) > .02, V0 = going ? wantV : v, W0 = going ? wantW : w; aimErr = 0;
    for (let i = 0; i < 6; i++) { const r = i >> 1, x = WX[r] * (i & 1 ? -1 : 1), z = WZ[r]; if (r !== 1) { const ax = W0 * z, az = V0 - W0 * x; let a = hypot(ax, az) > .01 ? atan2(ax, az) : going || face === face ? steer[i] : 0; if (a > PI / 2) a -= PI; else if (a < -PI / 2) a += PI; a = clamp(a, -1.35, 1.35); const e = a - steer[i]; sv6[i] = toward(sv6[i], sign(e) * min(going ? 1.9 : .7, Math.sqrt(2 * 5 * abs(e)) * .85), dt * 9); if (abs(e) < .004 && abs(sv6[i]) < .12) { steer[i] = a; sv6[i] = 0; } else steer[i] += sv6[i] * dt; if (going) aimErr = max(aimErr, abs(e)); }
      const c = r === 1 ? 1 : cos(steer[i]), n = r === 1 ? 0 : sin(steer[i]); spin[i] = (spin[i] + (w * z * n + (v - w * x) * c) * dt / WR) % TAU; } }

  /** where the eyes go */
  const tipX = V(); function look(dt) {
    const P = G.player, d = P ? hypot(P.pos.x - pos.x, P.pos.z - pos.z) : 99; away = d > 12 ? away + dt : d < 5 ? 0 : away; if (d < 5 && awayWas > 25 && C.awake && wakeT < 0) { greetT = 3.4; nod(); chirp(1.05, .55, .25); } if (d < 5) awayWas = 0; else if (d > 12) awayWas += dt;
    greetT -= dt; gaze.dwell -= dt; let thr = .05; const at = (x, y, z) => { tipX.set(x, y, z); }, ahead = (d, h) => at(pos.x + sin(yaw) * d, pos.y + h, pos.z + cos(yaw) * d); // everything he looks at is a place in the world
    if (greetT > 0 && P && d < 30) at(P.pos.x, P.pos.y + 1.7, P.pos.z); else if (hintT > 0) at(hintX, H(hintX, hintZ) + 1.5 + min(8, hypot(hintX - pos.x, hintZ - pos.z) * .03), hintZ); else if (task === 'clean' && tPanel >= 0 && !hasGoal) { const q = panelPos(tPanel); at(q[0] + sweep(), H(q[0], q[1]) + 1.0, q[1]); }
    else if (hasGoal) { thr = .12; if (lookT > 0 || !path.n) at(goalX, H(goalX, goalZ) + .6, goalZ); else { let k = path.i; while (k < path.n - 1 && hypot(path.x[k] - pos.x, path.z[k] - pos.z) < 3.4) k++; const x = path.x[k], z = path.z[k]; at(x, H(x, z) + .3, z); } } // the ground he is about to cross
    else if (C.mode === 'follow' && P && d < 12) { thr = .30; G.camera.getWorldDirection(camD); at(pos.x + camD.x * 14, pos.y + 1.9 + clamp(camD.y, -.4, .3) * 14, pos.z + camD.z * 14); } // whatever has the player's eye
    else if (task === 'park' && dark()) ahead(9, .9);
    else { thr = 9; if (gaze.dwell < 0 || !gaze.on) { gaze.dwell = 3.4; gaze.poi = (gaze.poi + 1) % 7; thr = 0; } const k = gaze.poi; if (k === 3 && P && d < 26) at(P.pos.x, P.pos.y + 1.6, P.pos.z); else if (k === 6 || hypot(pos.x, pos.z + 10) > 75) ahead(10, 1); else { const q = panelPos((k * 3 + 1) % 8); at(q[0], H(q[0], q[1]) + .9, q[1]); } } // making the rounds by eye: one panel, then the next
    // an eye jumps to a target and stays: small changes are left alone until they add up. The mount has a top speed, and takes time to reach it and to stop
    const yawTo = (x, z) => wrap(atan2(x - p1.x, z - p1.z) - yaw - headYaw); if (!gaze.on || abs(wrap(yawTo(tipX.x, tipX.z) - yawTo(gaze.x, gaze.z))) > thr || thr < .2 && abs(tipX.y - gaze.h) > .8) { gaze.x = tipX.x; gaze.h = tipX.y; gaze.z = tipX.z; gaze.on = true; }
    const gd = hypot(gaze.x - p1.x, gaze.z - p1.z), ey = clamp(yawTo(gaze.x, gaze.z), -2.9, 2.9) - gaze.y, ep = clamp(atan2(p1.y + 2 - gaze.h, max(gd, .5)), -.45, .5) - gaze.p, servo = (e, v0, top) => toward(v0, sign(e) * min(top, Math.sqrt(2 * 4 * abs(e)) * .85, abs(e) * 9), dt * 8);
    gaze.vy = servo(ey, gaze.vy, 1.7); gaze.vp = servo(ep, gaze.vp, .9); gaze.y = clamp(gaze.y + (gaze.vy - w) * dt, -2.9, 2.9); gaze.p = clamp(gaze.p + gaze.vp * dt, -.45, .5); // the mast turns against the body, so his eye stays put while he swings round under it
    if (nodT >= 0) { nodT += dt; const k = nodT / 1.25; if (k >= 1) nodT = -1; gaze.n = nodT < 0 ? 0 : sin(k * PI * 4) * .17 * nodK * (1 - k) * ease(min(1, k * 5)); nodBody = nodT < 0 ? 0 : -sin(k * PI * 2) * nodK * (1 - k) * ease(min(1, k * 5)); } else { gaze.n = damp(gaze.n, 0, 8, dt); nodBody = damp(nodBody, 0, 5, dt); }
  }
  let awayWas = 0;

  /* ---------------------------------------------------------------- waking */
  const cells = () => G.inventory?.total?.('cell') ?? 0, wakeIt = { id: 'grandad_wake', pos: V(D.p.x, H(D.p.x, D.p.z) + 1.0, D.p.z), radius: 3.0, anim: 'interact', hold: () => cells() >= 2 ? 3.5 : .4, label: () => cells() >= 2 ? 'Fit two cells' : 'Needs two battery cells', enabled: () => !C.awake && !!S()?.running && (!!S().found?.includes('oldrover') || !!S().flags?.listener && !G.interactables.find(q => q.id === 'oldrover')?.label), onUse() { if (cells() < 2) { play('deny', { pos: this.pos }); return; } if (G.inventory?.take?.('cell', 2) === false) return; C.wake(); } };
  const it = { id: 'grandad', pos: V(), radius: 2.9, hold: .35, anim: 'interact', label: () => C.mode === 'tend' ? 'Come along' : 'Go and mind the panels', enabled: () => C.awake && wakeT < 0 && !!S()?.running, onUse: () => C.toggle() }; G.interactables.push(wakeIt, it);
  C.wake = () => { if (C.awake) return; C.awake = woken = true; wakeT = 0; pos.copy(D.p); yaw = D.yaw; susp.ok = false; C.mode = 'tend'; dust1 = 0; gaze.y = gaze.p = 0; emit('grandad', { state: 'awake' }); save(); };
  let dust1 = 0; const shed = (n, k) => { for (let i = 0; i < n; i++) { const a = i / n * TAU + k; fxp.set(pos.x + cos(a) * .8, D.p.y + 1.25 + .3 * sin(a * 3), pos.z + sin(a) * 1.0); G.fx?.burst?.('sift', fxp, { scale: .9 }); } };
  function waking(dt) { // one thing at a time, like anybody getting up
    wakeT += dt; const q = wakeT, u = (a, b) => ease(clamp((q - a) / (b - a), 0, 1)), P = G.player;
    eyeK = q > 1.5 ? .05 + .95 * u(1.5, 2.3) : .05 + .55 * max(u(.45, .55) - u(.62, .8), u(.95, 1.03) - u(1.2, 1.42)); if (q < .45) eyeK = 0; /* two tries, then it holds */ headUp = u(2.0, 3.6) * 1.0; if (dust1 === 0 && q > 2.0) { dust1 = 1; shed(3, .4); play('servo', { pos: pos }); } if (dust1 === 1 && q > 2.7) { dust1 = 2; chirp(1, 1); }
    if (q > 3.4 && P) greetT = .5; rise = u(5.0, 6.6) + .0; if (q > 5 && q < 6.6) susp.roll += 0; moundK = u(5.1, 6.8); if (dust1 === 2 && q > 5.2) { dust1 = 3; shed(7, 0); fxp.set(pos.x, D.p.y + .1, pos.z); G.fx?.burst?.('dust', fxp, { scale: 1.4 }); } if (dust1 === 3 && q > 6.9) { dust1 = 4; nod(1.1); chirp(1.1, .8); }
    // wheels tried one at a time
    for (let i = 0; i < 6; i++) { const k = clamp((q - 7.6 - i * .32) / .5, 0, 1); if (k > 0 && k < 1) spin[i] += sin(k * TAU) * dt * 2.4; } for (const [i, a] of [[0, 1], [1, 1], [4, -1], [5, -1]]) { steer[i] = sin(u(9.3, 10.9) * TAU) * .32 * a; sv6[i] = 0; } if (q > 11) { wakeT = -1; rise = moundK = eyeK = headUp = 1; tT = -1; }
  }

  /* ---------------------------------------------------------------- */
  G.events.on('missionsReset', restore); G.events.on('restored', restore);
  G.events.on('slept', r => { if (!C.awake) return; if (r && r.to > r.from && C.mode === 'tend') { const P = panels(); if (P) for (const p of P) if (p.up) p.dust = min(p.dust, .05); if (hypot(G.player?.pos.x ?? 0, G.player?.pos.z ?? 0) < 60 || true) { freeSpot(...PARK); arrive(spot.x, spot.z, atan2(DOOR[0] - spot.x, DOOR[1] - spot.z)); } halt(); task = 'idle'; ghost = false; tT = -3; G.survival?.applyWorld?.(); } save(); });
  const moundM = new THREE.Matrix4(); let moundWas = -1, sv = 0;
  C.update = dt => {
    t += dt; const on = flagged() || woken; if (on !== C.awake) restore(); const c = G.camera.position;
    if (dt > 0 && C.awake) { const q = min(dt, .05);
      if (wakeT >= 0) waking(q); else { rise = headUp = 1; eyeK = 1; if (S()?.running !== false) { gather(); if (C.mode === 'follow') thinkFollow(q); else thinkTend(q); if (!ghostly(q)) drive(q); } }
      wheels(q); look(q); dirty = true; collider(); if ((sv += dt) > 1 && wakeT < 0) { sv = 0; save(); }
      const d = hypot(c.x - pos.x, c.z - pos.z), mv = abs(v) + abs(w) * .8; G.audio?.loop?.('servo', d < 32 && mv > .05 && !ghost, { pos: it.pos, vol: clamp(mv * .5, .12, .6), rate: .85 + mv * .16 });
      if (d < 45 && hypot(pos.x - lastTrack.x, pos.z - lastTrack.z) > .24 && abs(v) > .05) { lastTrack.copy(pos); const s = sin(yaw), k = cos(yaw); for (let i = 2; i < 6; i++) { const r = i >> 1, x = WX[r] * (i & 1 ? -1 : 1), z = WZ[r]; T.addTrack?.(pos.x + k * x + s * z, pos.z - s * x + k * z, s, k, 'wheel'); } } }
    if (!C.awake) { rise = headUp = 0; eyeK = 0; }
    const far = hypot(c.x - pos.x, c.z - pos.z); root.visible = far < 700; C.yaw = yaw; C.speed = v; if (!dirty || !root.visible && C.awake) { if (lamp.intensity) lamp.intensity = 0; glow.visible = false; if (C.awake) { it.pos.set(pos.x, H(pos.x, pos.z) + 1.1, pos.z); } return; }
    pose(dt || .016); it.pos.set(pos.x, pos.y + 1.1, pos.z); dirty = C.awake;
    // lamp: on in the dark, in dust, and for a moment when he wakes
    const wantL = C.awake ? (wakeT >= 0 ? eyeK * .5 : dark() || storm() ? 1 : 0) : 0; lampK = damp(lampK, wantL, 2.5, dt); if (C.eyes) C.eyes.emissiveIntensity = eyeK * (.55 + 1.6 * lampK); const on2 = lampK > .01 && far < 160; lamp.intensity = on2 ? lampK * 26 : 0;
    const e = A[HEAD].elements, sh = sin(headYaw), ch = cos(headYaw), k2 = .04; p2.set(eye.x + sh * k2, eye.y, eye.z + ch * k2).applyMatrix4(A[HEAD]); lamp.position.copy(p2); lamp.target.position.set(e[0] * sh + e[8] * ch, e[1] * sh + e[9] * ch - .30, e[2] * sh + e[10] * ch).multiplyScalar(6).add(p2); tipX.copy(lamp.target.position).sub(p2).normalize(); lamp.position.addScaledVector(tipX, -1.5); lamp.position.y += .42; lamp.updateMatrixWorld(); lamp.target.updateMatrixWorld();
    glow.visible = on2 || wakeT >= 0 && eyeK > .02; if (glow.visible) { glow.position.copy(p2); glow.material.opacity = (wakeT >= 0 ? .5 * eyeK : 0) * (1 - lampK) + lampK * .85; }
    if (moundK !== moundWas) { moundWas = moundK; for (const m of mounds) { m.matrix.copy(m.userData.y0); moundM.makeScale(1, 1 - moundK * .72, 1).setPosition(0, -.05 * moundK, 0); m.matrix.premultiply(moundM); m.updateMatrixWorld(true); } }
  };
  const p2 = V(); C.debug = { get task() { return task; }, get goal() { return [hasGoal, goalX, goalZ]; }, get ghost() { return ghost; }, get wakeT() { return wakeT; }, get detour() { return detour; }, room, A, rise6, headYaw, susp, path, steer, spin, gaze, get w() { return w; }, get lookT() { return lookT; }, get aimErr() { return aimErr; } }; C.object = root;
  restore(); return C;
}
