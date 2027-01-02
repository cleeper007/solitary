// The Hollow: what is under Little Bowl, who lives there, and how to say hello. Contract in docs/DESIGN.md.
// The cave is its own THREE.Scene. While the lens is below ground G.scene points at it, so nothing outside is drawn or lit;
// while the player is below ground a few outside services (rocks, tracks, air effects) are swapped for quiet ones and put back on the way out.
import * as THREE from 'three';
import { buildFloor, buildCave, caveMaterial, height, rock, collide, castCam, field, ray, spineAt, pathAt, noise, WATER, ENTRY, ROOM, INTO, LENGTH } from './hollow_cave.js';
import { ribs, neighbourLights, createNeighbour, createGlass, glassPlates, createWater, createDrifters, createGrowth, createStone, HEART, STONE, SIDE } from './hollow_life.js';
import { createHole, HOLE } from './hollow_hole.js';

const V3 = THREE.Vector3, clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, DEEP = -150;
const ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const FEET = new V3(692.3, 0, 471.7), ROPE = new V3(690.9, 0, 470.5);
const CALLS = [[[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 1, 1, 0], [1, 0, 0, 1], [0, 0, 1, 0]], [[0, 0, 1, 0, 1], [1, 0, 1, 0, 0], [0, 1, 0, 0, 1]]]; // 0 short, 1 long

export async function createHollow(G) {
  const P = G.player, C = G.controller, emit = (n, d) => G.events.emit(n, d), play = (n, o) => G.audio?.play?.(n, o), say = (text, delay = 0) => emit('caption', { text, delay }), flags = () => G.missions?.state?.flags ?? {};
  const H = { active: false, height, hole: { x: HOLE.x, z: HOLE.z }, castCam, contact: null, built: false };
  const hole = createHole(G), top = hole.centre, outer = G.scene, cave = new THREE.Scene(); cave.name = 'hollow'; cave.fog = new THREE.FogExp2(0, 1e-4); // fog only switches on the flags post.js reads, the haze itself is off down here
  const U = { uTime: { value: 0 }, uFilmC: { value: new V3() }, uNeighC: { value: new V3() }, uSkyC: { value: new V3() }, uGlassC: { value: new V3() }, uWave: { value: new THREE.Vector4(2, 0, .12, 0) }, uKnA: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0)) }, uKnB: { value: Array.from({ length: 4 }, () => new THREE.Vector4(-99, 8, 1, 0)) }, uFog: { value: new V3(.0022, .0062, .0070) }, uFocus: { value: new V3(ROOM.x, -301, ROOM.z) }, uMood: { value: new THREE.Vector4(0, 0, 0, 1) }, uStep: { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, -99, 0)) }, uPx: { value: 400 }, uBody: { value: P.pos }, uLampP: { value: new V3() }, uLampD: { value: new V3(0, 0, 1) }, uLampI: { value: 0 } };
  let water, drifters, glass, bud, near, heart, hemi, beam, disc, cells = null, work = null, warmed = false;

  /* ---------------------------------------------------------------- building, spread over frames */
  function* construct() {
    yield* buildFloor(); const R = ribs(); yield; const plates = glassPlates(); yield; const data = {}; const it = buildCave({ glass: plates.map(p => [p.x, p.y + .1, p.z, p.area * .5]), neighbour: neighbourLights(R) }); let r; while (!(r = it.next()).done) yield; Object.assign(data, r.value);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(data.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(data.nor, 3)); g.setAttribute('aMisc', new THREE.BufferAttribute(data.misc, 3)); g.setAttribute('aLight', new THREE.BufferAttribute(data.light, 4)); g.setIndex(new THREE.BufferAttribute(data.idx, 1));
    const rockM = caveMaterial(G, U, false), saltM = caveMaterial(G, U, true); const walls = new THREE.Mesh(g, rockM); walls.name = 'walls'; walls.frustumCulled = false; cave.add(walls); yield;
    cave.add(createGlass(G, U, plates)); cells = new Map(); for (const p of plates) { const k = Math.round(p.x) * 4096 + Math.round(p.z); (cells.get(k) ?? cells.set(k, []).get(k)).push(p); } yield;
    water = createWater(G, U, cave); cave.add(water.mesh); yield; cave.add(createGrowth(G, U, data, saltM)); yield; cave.add(createNeighbour(G, U, R)); yield; const st = createStone(G, U, rockM); bud = st.bud; cave.add(st.group); knockIt.pos.copy(st.pos); yield;
    drifters = createDrifters(G, U, { low: 22, medium: 28, high: 34, ultra: 40 }[G.quality] ?? 28); cave.add(drifters.mesh, drifters.halo); yield;
    hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1); near = new THREE.PointLight(0xffffff, 0, 16, 1.6); heart = new THREE.PointLight(0xffffff, 0, 34, 1.5); heart.position.copy(HEART).addScaledVector(INTO, -4); heart.position.y -= 1; cave.add(hemi, near, heart);
    { // daylight, and the rope
      const pts = [new V3(690.25, -283, 470.15), new V3(690.5, -290, 470.3), new V3(690.85, -297, 470.5)], f = height(ROPE.x, ROPE.z); ROPE.y = f + 1.2; pts.push(new V3(ROPE.x, f + .3, ROPE.z), new V3(ROPE.x + .25, f + .05, ROPE.z + .1)); for (let i = 0; i < 26; i++) { const a = i * .62, x = ROPE.x + .55 + Math.cos(a) * (.26 + .05 * Math.sin(i)), z = ROPE.z + .15 + Math.sin(a) * (.24 + .04 * Math.cos(i * 2)); pts.push(new V3(x, height(x, z) + .03 + i * .0022, z)); }
      const rg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 260, .011, 6), rope = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color: 0xd88a3c, roughness: .8, emissive: 0xd88a3c, emissiveIntensity: .012 })); rope.name = 'rope'; cave.add(rope);
      disc = new THREE.Mesh(new THREE.CircleGeometry(4.5, 24).rotateX(Math.PI / 2).translate(689.9, -283.2, 470), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, fog: false })); disc.name = 'sky'; cave.add(disc);
      const bg = new THREE.CylinderGeometry(1.75, 3.1, 15.6, 40, 12, true); bg.translate(0, -7.6, 0); beam = new THREE.Mesh(bg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { ...U, uGN: G.terrain?.uniforms?.uGN ?? { value: null } }, vertexShader: `varying vec3 vW, vN, vP; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vP = position; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `uniform vec3 uSkyC; uniform float uTime; uniform mediump sampler2DArray uGN; varying vec3 vW, vN, vP; void main(){ vec3 V = normalize(cameraPosition - vW); float nv = abs(dot(normalize(vN), V)), d = distance(cameraPosition, vW); float a = atan(vP.z, vP.x); float n = texture(uGN, vec3(vec2(a * 0.32, vP.y * 0.05 + uTime * 0.012), 0.0)).b * texture(uGN, vec3(vec2(a * 0.64 + uTime * 0.01, vP.y * 0.11 + uTime * 0.03), 1.0)).b; float streak = 0.6 + 0.4 * sin(a * 9.0 + sin(a * 4.0) * 2.0); float k = pow(nv, 2.6) * (0.25 + 1.5 * n) * streak * smoothstep(-15.6, -11.0, vP.y) * smoothstep(0.3, 2.5, d); gl_FragColor = vec4(uSkyC * k * 0.085, 0.0); }` })); beam.position.set(690.1, -283, 470); beam.rotation.set(.06, 0, .10); beam.frustumCulled = false; beam.renderOrder = 10; beam.name = 'beam'; cave.add(beam);
    }
    yield; const es = new THREE.Scene(), eg = new THREE.SphereGeometry(10, 24, 16), ec = [], ep = eg.attributes.position; for (let i = 0; i < ep.count; i++) { const x = ep.getX(i) / 10, y = ep.getY(i) / 10, z = ep.getZ(i) / 10, k = .012 + .22 * Math.exp(-(((y - .05) / .22) ** 2)) * Math.max(0, noise(x * 3, y * 3, z * 3) + .25) + .5 * Math.max(0, noise(x * 5 + 9, y * 5, z * 5) - .35); ec.push(k * .15, k, k * .85); } eg.setAttribute('color', new THREE.Float32BufferAttribute(ec, 3)); es.add(new THREE.Mesh(eg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }))); const pm = new THREE.PMREMGenerator(G.renderer), old = G.renderer.getRenderTarget(); cave.environment = pm.fromScene(es, .03).texture; cave.environmentIntensity = .35; G.renderer.setRenderTarget(old); pm.dispose(); eg.dispose();
    H.built = true;
  }
  const ensure = () => { if (H.built) return; work ??= construct(); while (!work.next().done); work = null; };
  function prepare(ms) { const t = performance.now(); work ??= construct(); while (performance.now() - t < ms) if (work.next().done) { work = null; precompile(); return; } }
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }); // same output space as the HDR target
  function precompile() { if (warmed || !H.built) return; warmed = true; const r = G.renderer, old = r.getRenderTarget(); r.setRenderTarget(rt); try { r.compileAsync(cave, G.camera).catch(() => {}); r.compileAsync(P.object, G.camera, cave).catch(() => {}); } catch (e) { console.warn('[hollow] warm', e); } r.setRenderTarget(old); }

  /* ---------------------------------------------------------------- crossing over */
  const swaps = []; const swap = (o, k, v) => { if (!o) return; swaps.push([o, k, o[k]]); o[k] = v; }; let postWas = null, view = false, sights = { drift: 0, glass: 0 }, told = {};
  function setView(inside) { // which world the lens is in. The player's model goes where the player is.
    if (inside === view) return; view = inside; G.scene = inside ? cave : outer; G.post?.cut?.();
    if (inside) { const s = G.post?.state; postWas = s ? { shafts: s.shafts, contact: s.contact, vignette: s.vignette, exposure: s.exposure } : null; G.post?.set?.({ shafts: 0, contact: 0, vignette: .5, exposure: .36 }); }
    else { if (postWas) G.post?.set?.(postWas); postWas = null; for (const o of [...cave.children]) if (!own.has(o) && o !== P.object) outer.add(o); } // anything another module dropped here while G.scene pointed this way
  }
  const own = new Set();
  function bring() { // player below ground: collisions, floor and quiet outside services
    if (H.active) return; ensure(); for (const o of cave.children) if (o !== P.object) own.add(o); H.active = true; cave.add(P.object); G.groundOverride = height;
    swap(G.rocks, 'collide', p => p.y < DEEP && Math.abs(p.x - 725) < 60 && Math.abs(p.z - 492) < 55 ? collide(p) : false); swap(G.terrain, 'addTrack', () => {}); swap(G.terrain, 'surface', () => 'bedrock'); swap(G.fx, 'render', () => {}); swap(G.fx, 'burst', () => {});
    G.audio?.loop?.('hollow_air', true, { vol: .8 }); G.audio?.loop?.('drip', true, { vol: .6 }); G.audio?.music?.('hollow');
  }
  function release() {
    if (!H.active) return; endContact(true); H.active = false; G.groundOverride = null; for (const [o, k, v] of swaps.splice(0)) o[k] = v; if (P.object.parent === cave) outer.add(P.object); P.faceYaw = null; if (tag.parent) tag.removeFromParent(); G.audio?.loop?.('hollow_air', false); G.audio?.loop?.('drip', false); G.audio?.music?.('calm');
  }
  const tag = new THREE.Object3D();
  const placeIn = (x, z, yaw) => { P.teleport(x, height(x, z), z, yaw); if (C) C.pitch = .1; };
  function placeOut() { const a = .9; const p = hole.place(a), y = G.terrain?.height?.(p.x, p.z) ?? top.y; P.teleport(p.x, y, p.z, Math.atan2(p.x - top.x, p.z - top.z)); }

  // a little film in either direction: {t, steps}. Any key cuts it short.
  let film = null, skip = false; const fade = k => G.post?.set?.({ fade: clamp(k, 0, 1), fadeColor: [.003, .006, .007] }), cine = (k, o) => C?.cine?.(k, o);
  const key = e => { if (film && film.t > .5 && (e.type !== 'keydown' || !e.repeat)) skip = true; }; addEventListener('keydown', key); addEventListener('mousedown', key); addEventListener('touchstart', key, { passive: true });
  function enter() {
    if (H.active || film) return; const a = Math.atan2(P.pos.z - top.z, P.pos.x - top.x), c = Math.cos(a), s = Math.sin(a); film = { dir: 1, t: 0, k: 0 }; skip = false; if (C) C.enabled = false; prepareRest();
    cine([{ t: 0, pos: [top.x + c * 8.6 - s * 1.6, top.y + 3.3, top.z + s * 8.6 + c * 1.6], look: [top.x + c * 2, top.y + .3, top.z + s * 2], fov: 50 }, { t: 2.4, pos: [top.x + c * 3.6 - s * .8, top.y + 3.9, top.z + s * 3.6 + c * .8], look: [top.x - c * .6, top.y - 2.5, top.z - s * .6], fov: 44 }, { t: 4, pos: [top.x + c * 1.6, top.y + 1.4, top.z + s * 1.6], look: [top.x, top.y - 9, top.z + .1], fov: 44 }], { hand: .8 });
  }
  const prepareRest = () => { if (!H.built) ensure(); precompile(); };
  function runFilm(dt) {
    const f = film; f.t += dt; const t = f.t;
    if (f.dir > 0) {
      if (f.k === 0) { fade(ss(1.9, 2.5, t)); if (t > 2.55 || skip) { f.k = 1; f.t = 2.55; bring(); P.teleport(ROPE.x + .35, skip ? height(FEET.x, FEET.z) : -288.6, ROPE.z + .25, 1.0); P.grounded = !!skip; setView(true); emit('hollow', { phase: 'enter' }); if (!skip) cine([{ t: 0, pos: [695.6, -297.4, 474.2], look: [690.6, -290.5, 470.2], fov: 62 }, { t: 2.6, pos: [695.3, -297.5, 474.5], look: [690.9, -294.6, 470.4], fov: 60 }, { t: 5, pos: [694.9, -297.3, 474.7], look: [691.8, -297.4, 471.2], fov: 56 }], { hand: .7, blendOut: 1.1 }); } return; }
      fade(1 - ss(2.6, 3.4, t)); if (!P.grounded) { P.vel.set(.12, -2.75, .10); } // paying out rope
      if (t > 7.3 || skip) { cine(null, {}); if (skip) { C?.reset?.(); } placeIn(FEET.x, FEET.z, Math.atan2(700 - FEET.x, 478 - FEET.z)); done(); if (!flags().hollowSeen && !told.warm) { told.warm = 1; say('Eleven degrees. It is warmer down here than it is in my kitchen.', .8); } }
    } else {
      if (f.k === 0) { if (!skip) { P.grounded = false; P.vel.set(0, Math.min(3.4, t * 4), 0); P.pos.x = damp(P.pos.x, ROPE.x - .1, 3, dt); P.pos.z = damp(P.pos.z, ROPE.z, 3, dt); } fade(ss(1.7, 2.4, t)); if (t > 2.45 || skip) { f.k = 1; f.t = 2.45; cine(null, {}); release(); placeOut(); setView(false); emit('hollow', { phase: 'exit' }); C?.reset?.(); } return; }
      fade(1 - ss(2.5, 3.4, t)); if (t > 3.4 || skip) done();
    }
  }
  function done() { film = null; skip = false; fade(0); if (C) C.enabled = true; }
  function exit() {
    if (!H.active || film) return; endContact(true); film = { dir: -1, t: 0, k: 0 }; skip = false; if (C) C.enabled = false;
    cine([{ t: 0, pos: [694.6, -297.6, 473.9], look: [691, -297.2, 470.5], fov: 56 }, { t: 2.8, pos: [694.2, -297.9, 473.4], look: [690.5, -290.6, 470.3], fov: 62 }], { hand: .7, blendOut: 0 });
  }
  function silent(inside) { if (film) { cine(null, {}); done(); } if (inside) { bring(); P.pos.y = height(P.pos.x, P.pos.z); collide(P.pos); P.grounded = true; P.object.position.copy(P.pos); } else { release(); } C?.reset?.(); }

  /* ---------------------------------------------------------------- things to use */
  const holeIt = { id: 'hollow_in', pos: new V3(top.x, top.y, top.z), radius: HOLE.r + 2.9, label: () => 'Climb down', hold: 1.5, anim: 'kneel', go: false, enabled: () => hole.group.visible && !hole.playing && !H.active && !film, onUse: enter };
  const outIt = { id: 'hollow_out', pos: ROPE, radius: 1.9, label: () => 'Climb up', hold: 1.2, anim: 'climb', enabled: () => H.active && !film, onUse: exit };
  const knockIt = { id: 'neighbour', pos: new V3(STONE.x, -302.3, STONE.z), radius: 2, label: () => 'Knock on the rock', hold: .7, anim: 'rap',
    touch() { const p = knockIt.pos, dx = P.pos.x - p.x, dz = P.pos.z - p.z, d = Math.hypot(dx, dz) || 1; return { x: p.x + dx / d * .46, y: p.y, z: p.z + dz / d * .46 }; }, // the near rim: the stone is a metre and a half long
    grips(k) { const u = (k.t - k.tc) / .3; k.R.copy(k.at); k.R.y += .15 * Math.min(1, u * u); }, // drawn back, and down on the count
    enabled: () => H.active && !film && !H.contact, onUse: () => begin() };
  G.interactables.push(holeIt, outIt, knockIt); const lid = { type: 'cyl', x: top.x, z: top.z, r: HOLE.r * .96, y0: top.y - 6, y1: top.y + 1.2, off: true, seeThrough: true }; G.colliders.push(lid);

  /* ---------------------------------------------------------------- call and answer */
  let kn = 0; const pulse = (p, k, speed = 9, width = 1.1) => { kn = (kn + 1) % 4; U.uKnA.value[kn].set(p.x, p.y, p.z, k); U.uKnB.value[kn].set(U.uTime.value, speed, width, 0); };
  let mouse = false; G.renderer.domElement.addEventListener('mousedown', e => { if (e.button === 0) mouse = true; }); addEventListener('mouseup', () => { mouse = false; });
  const mood = { att: 0, joy: 0, breath: 0, want: 0, wantJoy: 0, rest: 1 }, focus = U.uFocus.value; let greet = 0, greetT = -99, lit = 0, flash = 0;
  const KNOCK = { 0: .16, 1: .78 }, GAP = .42;
  const tap = new V3(); // where the knuckles are: a hand's breadth over the rim, on it while a knock is held
  function begin() {
    if (!H.active || H.contact) return; const again = !!flags().answered || told.answered; knockFx(0, true); if (again) { greetNow(true); return; }
    H.contact = { state: 'hello', t: 0, round: 0, miss: 0, slow: 1, call: null, i: -1, got: [], down: -1, arm: false, walk: 0, hint: 0 }; P.stop?.(); mood.want = 1; { const x = STONE.x + SIDE.x * .94 - INTO.x * .42, z = STONE.z + SIDE.z * .94 - INTO.z * .42; P.teleport(x, height(x, z), z, Math.atan2(STONE.x - x, STONE.z - z)); const q = knockIt.touch(); tap.set(q.x, q.y + .2, q.z); tap.rim = q.y; P.play?.('crouch_idle', { loop: true, layer: 'full', fadeIn: .5, lock: true }); } /* down by the stone for the whole conversation. The cut to the wide shot hides the half step */ C.enabled = false;
    const s = (i, d) => [STONE.x + INTO.x * i + SIDE.x * d, 0, STONE.z + INTO.z * i + SIDE.z * d], a = s(-3.7, -1.1), b = s(4, -.7), y = STONE.y; a[1] = y + 2.0; b[1] = y + 2.5; const a2 = s(-3.2, -1.0), b2 = s(5, -.5); a2[1] = y + 1.95; b2[1] = y + 2.9;
    cine([{ t: 0, pos: a, look: b, fov: 60 }, { t: 60, pos: a2, look: b2, fov: 58 }], { loop: false, hand: .6, blendOut: 1.6 }); H.contact.cam = true; if (!told.hello) { told.hello = 1; say('All right. Your turn.', 1.1); }
  }
  function knockFx(long, mine) { const s = knockIt.pos; play('knock', { pos: s, vol: mine ? .7 : 1, rate: mine ? 1.25 : long ? .82 : 1 }); if (mine) { pulse(s, .55, 7, .6); water?.ring(STONE.x + INTO.x * 1.6, STONE.z + INTO.z * 1.6, .8); } else { pulse(HEART, long ? 1.5 : .9, long ? 7 : 11, long ? 2.2 : .9); flash = Math.max(flash, long ? 1 : .6); play('neigh_' + (long ? 0 : 1), { pos: HEART, vol: .9 }); } }
  const pick = r => { const a = CALLS[r]; return a[Math.floor(Math.random() * a.length)]; };
  const go = (c, s) => { c.state = s; c.t = 0; };
  function listenCall(c) { // did the answer match? Generous: only a clear tap for a long one, or a clear lean for a short one, counts against you
    if (c.got.length !== c.call.length) return false; if (c.miss >= 4) return true; const lo = c.miss >= 2 ? .18 : .22, hi = c.miss >= 2 ? .75 : .5; return c.call.every((l, i) => l ? c.got[i] > lo : c.got[i] < hi);
  }
  function runContact(dt) {
    const c = H.contact; if (!c) return; c.t += dt; P.faceYaw = c.state === 'finale' ? Math.atan2(HEART.x - P.pos.x, HEART.z - P.pos.z) : Math.atan2(knockIt.pos.x - P.pos.x, knockIt.pos.z - P.pos.z); const inp = C?.input ?? {}, press = !!(inp.interact || mouse); if (!press) c.arm = true; const down = press && c.arm;
    if (c.state !== 'finale' && Math.hypot(inp.move?.x ?? 0, inp.move?.y ?? 0) > .5) { if ((c.walk += dt) > .35) { endContact(); return; } } else c.walk = 0;
    if (c.state === 'turn' && !c.hand) { c.hand = true; P.reach?.(tap, 'R', { lean: 1, palm: .1 }); } else if (c.state !== 'turn' && c.hand) { c.hand = false; P.reach?.(null); } tap.y = damp(tap.y, tap.rim + (c.down >= 0 ? 0 : .2), c.down >= 0 ? 34 : 14, dt);
    const hint = c.miss >= 2; C.prompt = null; for (let i = 0; i < 5; i++) { const b = bud[i], on = c.call && i < c.call.length; b.x = damp(b.x, 0, 7, dt); b.y = damp(b.y, !on ? .10 : c.got[i] != null && c.state === 'turn' ? lerp(.15, .34, ss(.15, .6, c.got[i])) : hint || c.state === 'call' && i <= c.i ? (c.call[i] ? .36 : .15) : .20, 9, dt); b.z = damp(b.z, on && hint && c.state === 'turn' && i === c.got.length ? 1 : on && hint && c.state === 'turn' && i > c.got.length ? .25 : 0, 8, dt); b.w = damp(b.w, c.state === 'good' || c.state === 'turn' && i < c.got.length && !(c.down >= 0 && i === c.got.length) ? 1 : 0, 6, dt); }
    if (c.state === 'hello') { if (c.t > 1.5) { c.call = pick(0); c.i = -1; c.next = .5; go(c, 'call'); } }
    else if (c.state === 'call') { // it knocks
      if (c.t >= c.next) { c.i++; if (c.i >= c.call.length) { c.got = []; c.down = -1; c.arm = !press; c.idle = 0; go(c, 'turn'); if (!told.how) { told.how = 1; say('Tap for short. Hold for long.', .1); } } else { const l = c.call[c.i]; knockFx(l); c.ring = KNOCK[l] * c.slow; c.next = c.t + (KNOCK[l] + GAP) * c.slow; } }
      if (c.i >= 0 && c.i < c.call.length && (c.ring -= dt) > -.02) { bud[c.i].x = 1; flash = Math.max(flash, .55); }
    } else if (c.state === 'turn') { // you knock
      if (down && c.down < 0) { c.down = 0; knockFx(0, true); }
      if (c.down >= 0) { c.down += dt; const b = bud[Math.min(c.got.length, 4)]; b.x = 1; b.y = lerp(.15, .36, ss(.12, .6, c.down)); if (!down || c.down > 1.6) { c.got.push(c.down); if (c.down > 1.6) c.arm = false; if (c.down > .4) play('neigh_2', { pos: knockIt.pos, vol: .25 }); c.down = -1; c.idle = 0; } } else c.idle += dt;
      if (c.got.length && c.down < 0) { const full = c.got.length >= c.call.length; if (full && c.idle > .55 || c.idle > 2.6) { if (listenCall(c)) { go(c, 'good'); play('neigh_2', { pos: HEART }); pulse(HEART, 1.6, 12, 2.4); flash = 1.2; greet = 1; } else { c.miss++; c.slow = Math.min(1.7, 1 + .22 * c.miss); go(c, 'again'); } } } else if (c.idle > 11) { c.idle = 0; go(c, 'again'); }
    } else if (c.state === 'again') { if (c.t > 1.1) { if (c.miss === 1 && !told.miss) { told.miss = 1; say('No. It is being patient with me.'); } if (c.miss === 2 && !told.miss2) { told.miss2 = 1; say('It is showing me. The tall ones are long.'); } c.i = -1; c.next = .45; go(c, 'call'); } }
    else if (c.state === 'good') { if (c.t > 1.7) { c.round++; if (c.round > 2) finale(c); else { c.miss = Math.max(0, c.miss - 2); c.slow = Math.max(1, c.slow - .25); c.call = pick(c.round); c.i = -1; c.next = .3; go(c, 'call'); } } }
    else if (c.state === 'finale') runFinale(c, dt);
  }
  function finale(c) {
    go(c, 'finale'); c.step = 0; c.hand = false; P.reach?.(null); P.stop?.(.9); told.answered = 1; play('neigh_happy', { pos: HEART }); G.audio?.music?.('wonder'); pulse(HEART, 2.4, 6, 3.2); const s = (i, d, y) => [STONE.x + INTO.x * i + SIDE.x * d, STONE.y + y, STONE.z + INTO.z * i + SIDE.z * d];
    cine([{ t: 0, pos: [G.camera.position.x, G.camera.position.y, G.camera.position.z], look: s(5, -.4, 2.9), fov: 58 }, { t: 2.2, pos: s(-3.5, -1.2, 1.5), look: s(12, 0, 5.2), fov: 62 }, { t: 5.6, pos: s(-3.0, .9, 1.15), look: s(10, 0, 7.4), fov: 70 }, { t: 5.61, cut: true, pos: [757.2, -300.4, 470.3], look: [744, -302.2, 465.5], fov: 66 }, { t: 8.6, pos: [755, -300.1, 469.9], look: [738, -302.2, 466], fov: 64 }, { t: 8.61, cut: true, pos: [694.4, -297.5, 474.6], look: [702.5, -298.6, 480.5], fov: 62 }, { t: 11, pos: [693.9, -297.2, 473.9], look: [702, -298.4, 480], fov: 60 }, { t: 11.01, cut: true, pos: s(-7.5, -3.4, 2.6), look: s(6, .5, 4.4), fov: 66 }, { t: 17, pos: s(-6.6, -2.6, 3.4), look: s(7, .2, 5.0), fov: 62 }], { hand: .5, blendOut: 2.2 });
  }
  function runFinale(c, dt) {
    const t = c.t, W = U.uWave.value; mood.wantJoy = t < 15 ? 1 : .35; for (let i = 0; i < 5; i++) bud[i].w = bud[i].x = .7 + .3 * Math.sin(t * 5 - i);
    W.x = t < 5.6 ? lerp(1.05, .8, ss(2, 5.6, t)) : t < 8.6 ? lerp(.72, .42, (t - 5.6) / 3) : lerp(.30, -.2, ss(8.6, 11, t)); W.y = 1.1 * (1 - ss(11, 13, t)); W.z = .08; W.w = .62 * (1 - ss(13, 18, t));
    if (c.step === 0 && t > 2.4) { c.step = 1; pulse(HEART, 2, 5, 3); play('neigh_0', { pos: HEART }); } if (c.step === 1 && t > 3.6) { c.step = 2; pulse(HEART, 1.8, 7, 2.2); play('neigh_2', { pos: HEART }); } if (c.step === 2 && t > 6) { c.step = 3; for (let i = 0; i < 6; i++) step(734 + i * 2.6, 466.5 + Math.sin(i) * 1.5, .9, i * .16); play('glass', { rate: 1.3, vol: .8 }); } if (c.step === 3 && t > 11.2) { c.step = 4; pulse(HEART, 2, 6, 3.4); play('neigh_happy', { pos: HEART, vol: .7 }); G.player?.play?.('wave', { layer: 'upper' }); }
    if (c.step === 4 && t > 12.2) { c.step = 5; spot('neighbour', HEART); } if (t > 17) { C.yaw = Math.atan2(HEART.x - P.pos.x, HEART.z - P.pos.z); C.pitch = -.1; endContact(); }
  }
  function endContact(quick) { const c = H.contact; if (!c) return; H.contact = null; P.faceYaw = null; P.reach?.(null); if (c.state !== 'finale') P.stop?.(.5); if (!film) C.enabled = true; cine(null, {}); mood.want = 0; U.uWave.value.set(2, 0, .05, 0); if (bud) for (const b of bud) b.set(0, .2, 0, 0); if (c.state === 'finale') { mood.wantJoy = .25; spot('neighbour', HEART); emit('hollow', { phase: 'answered' }); } }
  function greetNow(loud) { greet = 1; greetT = U.uTime.value; pulse(HEART, loud ? 1.5 : 1, 8, 2); flash = .9; play(loud ? 'neigh_happy' : 'neigh_1', { pos: HEART, vol: .8 }); mood.joy = Math.max(mood.joy, .6); }

  /* ---------------------------------------------------------------- field notes */
  const seen = new Set(), spot = (id, pos) => { if (seen.has(id) || G.missions?.state?.life?.includes?.(id)) return; seen.add(id); emit('specimen', { id, pos: pos.clone ? pos.clone() : pos }); };
  let si = 0; const step = (x, z, k, delay = 0) => { U.uStep.value[si = (si + 1) % 16].set(x, z, U.uTime.value + delay, k); };
  const plateAt = (x, z) => { if (!cells) return null; let b = null, bd = .62; const i = Math.round(x), j = Math.round(z); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { const q = cells.get((i + u) * 4096 + j + v); if (q) for (const p of q) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; b = p; } } } return b; };
  const SCALE = [.75, .84, 1, 1.12, 1.26, 1.5, 1.68];
  const boot = (pos, k) => { const p = plateAt(pos.x, pos.z); if (!p) return; step(p.x, p.z, clamp(.45 + k * .7, .4, 1.2)); play('glass', { pos, rate: SCALE[Math.floor(p.seed * 7)], vol: clamp(.35 + k * .5, .3, .9) }); };
  G.events.on('footstep', d => { if (H.active && !film) boot(d.pos, d.strength ?? .5); }); G.events.on('land', d => { if (H.active && !film && d.pos) { boot(d.pos, 1.4); } });
  G.events.on('listen', () => { if (H.active && P.pos.distanceTo(HEART) < 60) setTimeout(() => { if (H.active && !H.contact) greetNow(false); }, 900); });

  /* ---------------------------------------------------------------- state from the save */
  let sync = 0, opened = false; const syncFlags = () => { const open = !!flags().holeOpen || opened; if (hole.group.visible !== open) hole.set(open); lid.off = !open; };
  G.events.on('missionsReset', () => { opened = false; seen.clear(); told = {}; if (film) { cine(null, {}); done(); } endContact(true); sync = 0; });
  G.events.on('restored', () => { opened = false; if (P.pos.y < DEEP) { ensure(); if (H.active) release(); silent(true); setView(true); } else { release(); setView(false); } syncFlags(); });
  G.events.on('death', () => { if (film) { cine(null, {}); done(); } endContact(true); });
  Object.assign(H, {
    enter, exit, rock, field, pathAt, spineAt, uniforms: U, scene: cave, hole: H.hole, holeGroup: hole.group,
    /** the floor of the bowl gives way. Called when the sounder is fired. */
    open() { if (hole.group.visible) return; opened = true; hole.open(); lid.off = false; play('collapse', { pos: top, vol: 1 }); emit('hollow', { phase: 'open' }); },
    canAnswer: () => H.active && !film && (H.contact ? H.contact.state !== 'finale' : P.pos.distanceTo(knockIt.pos) < 3.2),
    async warm() { if (flags().holeOpen || P.pos.y < DEEP) { ensure(); precompile(); } },
    mood,
  });
  Object.defineProperty(H, 'drifters', { get: () => drifters }); // not built yet at this point

  /* ---------------------------------------------------------------- frame */
  const tmp = new V3(), dayC = new THREE.Color(), col = new THREE.Color(), TEAL = new THREE.Color(.10, .80, .60), BLUE = new THREE.Color(.14, .48, .72), GOLD = new THREE.Color(1, .62, .30); let wallT = 0;
  H.update = dt => {
    if ((sync -= dt) <= 0) { sync = .5; if (!film) syncFlags(); const p = P.pos, d = Math.hypot(p.x - top.x, p.z - top.z); if (!H.built && G.started !== false && (flags().holeOpen || opened) && d < 250) wallT = 1; }
    if (wallT && !H.built) prepare(G.hidden ? 50 : 4); hole.update(dt);
    if (film) runFilm(dt); else { const away = H.active && (Math.abs(P.pos.x - 725) > 60 || Math.abs(P.pos.z - 492) > 55); if (away) P.pos.y = G.terrain.height(P.pos.x, P.pos.z); /* sent elsewhere by something that only knew x and z */ const deep = P.pos.y < DEEP; if (H.active && G.started === false) release(); else if (deep !== H.active && (G.started !== false || !deep)) silent(deep); else if (!H.active && !lid.off && !hole.playing && G.started && P.enabled && !P.seated && P.pos.y < top.y + 1 && Math.hypot(P.pos.x - top.x, P.pos.z - top.z) < HOLE.r * .6) enter(); } // jumped in
    const camY = G.fixedCam ? G.fixedCam[1] : G.camera.position.y; if (H.built) setView(camY < DEEP); if (!H.active && !view) return;
    if (P.object.parent !== cave && H.active && !P.seated) cave.add(P.object);
    const atm = G.env?.fogUniforms?.uAtm?.value; if (atm && view) { atm[3] = 0; atm[36] = 0; } // no Martian haze down here
    U.uTime.value += dt; const T = U.uTime.value; U.uPx.value = G.renderer.domElement.height * .5 * G.camera.projectionMatrix.elements[5]; const s = pathAt(P.pos.x, P.pos.z), toH = P.pos.distanceTo(HEART);
    runContact(dt); flash = damp(flash, 0, 2.6, dt); greet = damp(greet, 0, .5, dt);
    // what it is paying attention to
    const known = flags().answered || told.answered; const notice = ss(25, 13, toH) * (known ? .85 : .5); mood.att = damp(mood.att, clamp(Math.max(mood.want, notice) + greet * .4, 0, 1.2), .9, dt); if (!H.contact) mood.wantJoy = known ? .10 * ss(26, 12, toH) : 0; mood.joy = damp(mood.joy, mood.wantJoy, mood.wantJoy > mood.joy ? 1.1 : .35, dt); mood.breath += dt * (.75 + .5 * mood.joy); tmp.copy(P.pos); tmp.y += 1.5; focus.lerp(tmp, 1 - Math.exp(-dt * .8)); U.uMood.value.set(mood.att, mood.joy, mood.breath, 1); if (known && !H.contact && toH < 21 && T - greetT > 90) greetNow(false);
    // light sources
    const br = 1 + .10 * Math.sin(mood.breath); U.uFilmC.value.set(.06, .30, .26).multiplyScalar(.95 + .05 * Math.sin(T * .5) + mood.joy * .5); U.uGlassC.value.set(.04, .11, .22);
    col.copy(BLUE).lerp(TEAL, .5 + .3 * Math.sin(T * .13)).lerp(GOLD, clamp(mood.joy * .75 + mood.att * .18, 0, .9)); const np = (.34 * br + flash * .75 + mood.joy * 1.25 + mood.att * .10); U.uNeighC.value.set(col.r * np, col.g * np, col.b * np);
    const e = G.env ?? {}, sun = e.sunColor, day = sun ? clamp((sun.r + sun.g + sun.b) * ss(-.05, .5, Math.sin(G.sun?.elevation ?? .5)) / 6, 0, 2.2) : 1; dayC.setRGB(1, .80, .58).multiplyScalar(day * 2.3); dayC.r += (e.skyColor?.r ?? .1) * .5 + .006; dayC.g += (e.skyColor?.g ?? .1) * .5 + .008; dayC.b += (e.skyColor?.b ?? .1) * .5 + .012; U.uSkyC.value.set(dayC.r, dayC.g, dayC.b); disc.material.color.copy(dayC).multiplyScalar(1.6); beam.visible = s < .25;
    // what lights the suit
    const room = ss(.84, .93, s), ent = ss(.10, .0, s), wv = U.uWave.value, w = wv.y * Math.exp(-(((s - wv.x) / wv.z) ** 2)) + wv.w; col.setRGB(.030 + .006 * room, .042 + .03 * w + .004 * room, .044 + .010 * room).multiplyScalar(1 + mood.joy); col.r += dayC.r * .05 * ent; col.g += dayC.g * .05 * ent; col.b += dayC.b * .05 * ent; hemi.color.copy(col).multiplyScalar(3); hemi.groundColor.copy(col).multiplyScalar(1.7); heart.color.setRGB(U.uNeighC.value.x, U.uNeighC.value.y, U.uNeighC.value.z); heart.intensity = 120 * ss(.7, .86, s);
    const g = drifters.update(dt, P.pos, P.lamps && !P.dead, P.yaw, mood.joy, H.contact?.state === 'finale' ? 1 : 0); near.position.copy(drifters.centre); if (near.position.distanceToSquared(P.pos) > 100) near.position.set(P.pos.x, P.pos.y + 3, P.pos.z); near.color.setRGB(.38, 1, .78); near.intensity = damp(near.intensity, clamp(g * .55, .05, 2.6), 2, dt); water.update(dt, s > .35);
    const lamp = P.lampLight; if (lamp) { lamp.getWorldPosition(U.uLampP.value); lamp.target.getWorldPosition(tmp); U.uLampD.value.subVectors(tmp, U.uLampP.value).normalize(); U.uLampI.value = lamp.intensity; }
    if (dt <= 0 || film || P.dead) return;
    sights.drift = P.lamps && drifters.gathered >= 3 ? sights.drift + dt : 0; if (sights.drift > 1.4) { if (!seen.has('drifter')) play('drifter', { pos: P.pos }); spot('drifter', drifters.centre); }
    if (P.speed > .5 && P.grounded && plateAt(P.pos.x, P.pos.z)) { sights.glass += dt; if (sights.glass > 2.6) spot('glass', P.pos); }
  };
  syncFlags(); return H;
}
