// The astronaut: model, animation state machine, procedural layers, suit effects. API documented in docs/NOTES-player.md
import * as THREE from 'three';
import { Rig, Clip, Inertializer, mixPose, copyPose, qmulTo, qrotTo, san } from './animator.js';
import { upgradeSuit } from './suit.js';

const V3 = THREE.Vector3, TAU = Math.PI * 2, clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const wrapPi = a => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };

// how each action behaves by default. layer: full = whole body & movement locked, upper = can be layered over locomotion
const ACTIONS = {
  idle_look: { layer: 'full', soft: 1 }, wave: { layer: 'upper' }, look_up: { layer: 'upper' }, wrist_check: { layer: 'upper', hold: 1 }, interact: { layer: 'upper' },
  pickup: { layer: 'full' }, pickup_ground: { layer: 'full' }, kneel_work: { layer: 'full' }, plant: { layer: 'full' }, water: { layer: 'full' },
  drill: { layer: 'full' }, hammer: { layer: 'full' }, weld: { layer: 'full' }, push: { layer: 'full' }, stumble: { layer: 'full' }, climb_ledge: { layer: 'full' },
  wake_up: { layer: 'full', fadeIn: 0.001 }, death: { layer: 'full', hold: 1 }, sit_enter: { layer: 'full', hold: 1 }, sit_exit: { layer: 'full' }, sit_idle: { layer: 'full' }, drive: { layer: 'full' },
  land_hard: { layer: 'full' },
};

export async function createPlayer(G) {
  const anims = await G.assets.gltf('models/anims.glb');
  let model = null, isFallback = false;
  try { model = (await G.assets.gltf('models/astronaut.glb')).scene; if (!findRoot(model)) throw new Error('no DEF rig in astronaut.glb'); } catch (e) { console.warn('[player] using stand-in suit:', e.message); }
  if (!model) { model = fallbackSuit(anims.scene); isFallback = true; }

  const object = new THREE.Group(); object.name = 'player'; object.add(model); G.scene.add(object);
  const rig = new Rig(findRoot(model)), clips = {};
  for (const a of anims.animations) clips[a.name] = new Clip(rig, a);
  model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
  let suit = null; if (!isFallback) try { suit = upgradeSuit(model, { quality: G.quality, aniso: G.quality === 'low' ? 2 : 8 }); } catch (e) { console.warn('[player] suit materials:', e.message); }
  // suit.js makes LOD1 the only shadow caster; here we just swap the visible level with distance (hysteresis so it never flickers)
  let farLod = false; const setLod = far => { if (suit && far !== farLod) { farLod = far; suit.lod(far); } };

  // ---------- masks
  const isUnder = (k, r) => { for (; k >= 0; k = rig.parent[k]) if (k === r) return true; return false; };
  const B = {}; for (const n of ['hips', 'spine.001', 'spine.002', 'spine.003', 'neck', 'head', 'shoulder.L', 'shoulder.R', 'upper_arm.L', 'upper_arm.R', 'forearm.L', 'forearm.R', 'hand.L', 'hand.R', 'thigh.L', 'thigh.R', 'shin.L', 'shin.R', 'foot.L', 'foot.R', 'toe.L', 'toe.R']) B[n] = rig.i(n);
  const mk = fn => { const m = new Float32Array(rig.n); for (let k = 0; k < rig.n; k++) m[k] = fn(k); return m; };
  const maskUpper = mk(k => k === B['spine.001'] ? .35 : k === B['spine.002'] ? .7 : isUnder(k, B['spine.003']) ? 1 : 0); maskUpper.hips = 0;
  const maskArms = mk(k => isUnder(k, B['shoulder.L']) || isUnder(k, B['shoulder.R']) ? 1 : k === B['spine.003'] ? .5 : 0); maskArms.hips = 0;

  // ---------- pose buffers
  const pose = rig.pose(), tmp = rig.pose(), loco = rig.pose(), act = rig.pose();
  const inert = new Inertializer(rig.n); // works on the finished clip mix, so any change of source is covered

  const P = {
    object, model, rig, clips, isFallback,
    pos: new V3(), vel: new V3(), yaw: 0, speed: 0, state: 'idle', grounded: true, enabled: true, indoors: false, crouch: false,
    accel: new V3(), turnRate: 0, exertion: 0, move: { fwd: 0, side: 0, speed: 0 }, look: { yaw: 0, pitch: 0, w: 0 }, storm: 0, carrying: false,
    phase: 0, lamps: false, seated: null, dead: false, action: null, busy: false, slopeDir: 0, vertical: 0,
  };

  // ---------- ground query shared with controller: terrain + station floors/ramps
  const _n = new V3();
  P.groundAt = (x, z, yRef = P.pos.y, stepUp = 0.45, out = null) => {
    const over = G.groundOverride?.(x, z, yRef); if (over != null) { if (out) { const e = .3; out.floor = null; out.y = over; out.n.set((G.groundOverride(x - e, z, yRef) ?? over) - (G.groundOverride(x + e, z, yRef) ?? over), 2 * e, (G.groundOverride(x, z - e, yRef) ?? over) - (G.groundOverride(x, z + e, yRef) ?? over)).normalize(); } return over; } // the Hollow
    let y = G.terrain?.height ? G.terrain.height(x, z) : 0, floor = null;
    for (const f of G.floors) {
      const r = f.ramp; let fy;
      if (r) { if (x < Math.min(r.x0, r.x1) || x > Math.max(r.x0, r.x1) || z < Math.min(r.z0, r.z1) || z > Math.max(r.z0, r.z1)) continue; fy = r.axis === 'x' ? lerp(r.y0, r.y1, (x - r.x0) / (r.x1 - r.x0)) : lerp(r.y0, r.y1, (z - r.z0) / (r.z1 - r.z0)); }
      else { if (x < f.min[0] || x > f.max[0] || z < f.min[1] || z > f.max[1]) continue; fy = f.y; }
      if (fy <= yRef + stepUp && fy > y - 0.02) { y = fy; floor = f; }
    }
    if (out) { out.floor = floor; out.y = y; if (floor) { const r = floor.ramp; if (r) { const s = r.axis === 'x' ? (r.y1 - r.y0) / (r.x1 - r.x0) : (r.y1 - r.y0) / (r.z1 - r.z0); out.n.set(r.axis === 'x' ? -s : 0, 1, r.axis === 'x' ? 0 : -s).normalize(); } else out.n.set(0, 1, 0); } else if (G.terrain?.normal) out.n.copy(G.terrain.normal(x, z, _n) || _n); else out.n.set(0, 1, 0); }
    return y;
  };
  P.surfaceAt = (x, z) => { const o = _gs; P.groundAt(x, z, P.pos.y, .45, o); return o.floor ? 'metal' : (G.terrain?.surface?.(x, z) ?? 'sand'); };
  const _gs = { y: 0, n: new V3(), floor: null };

  // ---------- sockets
  const sockets = {}; const findNode = re => { let r = null; model.traverse(o => { if (!r && re.test(o.name) && !o.isMesh) r = o; }); return r; };
  function socket(name, boneName, pos, basis) { // pos in rest model space, basis = [x,y,z] axes in rest model space
    const k = B[boneName], s = new THREE.Group(); s.name = 'socket_' + name;
    const qw = new THREE.Quaternion().fromArray(rig.W0, k * 4), qi = qw.clone().invert(), bp = new V3().fromArray(rig.P0, k * 3);
    s.position.copy(pos).sub(bp).applyQuaternion(qi);
    s.quaternion.copy(qi); if (basis) s.quaternion.multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(...basis)));
    rig.bones[k].add(s); sockets[name] = s; return s;
  }
  const handP = s => new V3().fromArray(rig.P0, B['hand.' + s] * 3);
  // hand sockets: +Y = along a gripped handle toward the thumb, +Z = away from the forearm, X = Y x Z
  { const y = new V3(0, 0, 1), z = new V3(-1, 0, 0); socket('handR', 'hand.R', handP('R').add(new V3(-0.085, -0.035, 0.0)), [new V3().crossVectors(y, z), y, z]); }
  { const y = new V3(0, 0, 1), z = new V3(1, 0, 0); socket('handL', 'hand.L', handP('L').add(new V3(0.085, -0.035, 0.0)), [new V3().crossVectors(y, z), y, z]); }
  const packZ = measureBack(model, rig, isFallback);
  socket('back', 'spine.003', new V3(0, 1.32, packZ - 0.02)); // upright: +Y up, +Z forward; object origin touches the rear of the backpack
  socket('chest', 'spine.003', new V3(0, 1.12, 0.42));        // two-handed carry
  socket('head', 'head', new V3(0, 1.68, 0.02));
  P.sockets = sockets;
  const attached = new Map();
  P.attach = (o, slot = 'handR', { pos, rot, scale, quat } = {}) => {
    P.detach(o); const s = sockets[slot]; if (!s) { console.warn('[player] unknown slot', slot); return () => {}; }
    attached.set(o, { parent: o.parent, slot }); s.add(o);
    o.position.set(...(pos ? (pos.toArray?.() ?? pos) : [0, 0, 0])); if (quat) o.quaternion.copy(quat); else o.rotation.set(...(rot ? (rot.toArray?.().slice(0, 3) ?? rot) : [0, 0, 0])); if (scale) o.scale.setScalar(scale);
    if (slot === 'chest') P.setCarry(true); if (slot === 'back') P.load = 1;
    return () => P.detach(o);
  };
  /** detach keeps the world transform; pass a parent to re-home it (default: the scene) */
  P.detach = (o, parent = G.scene) => { const a = attached.get(o); if (!a) return; attached.delete(o); (parent || G.scene).attach(o); if (a.slot === 'chest') P.setCarry(false); if (a.slot === 'back') P.load = 0; };
  P.setCarry = v => { P.carrying = !!v; };
  P.load = 0;
  P.bone = name => { const k = rig.i(name); return k >= 0 ? rig.bones[k] : (sockets[name] ?? null); };
  P.teleport = (x, y, z, yaw = P.yaw) => {
    P.pos.set(x, y ?? P.groundAt(x, z, 1e4), z); P.vel.set(0, 0, 0); P.yaw = yaw; P.grounded = true; for (const f of feet) resetFoot(f); pel.x = pel.v = 0; vis.yaw = yaw; vis.x = vis.v = vis.lag = 0; lastY = null; gz.cam = null; vit = null;
    object.position.copy(P.pos); object.rotation.y = yaw; object.updateMatrixWorld(true); G.events.emit('teleport', P.pos);
  };
  P.setIndoors = v => { v = !!v; if (v === P.indoors) return; P.indoors = v; G.events.emit('indoors', v); };

  // ---------- actions
  let actClip = null, actT = 0, actW = 0, actOpt = null, actEv = 0, actEnding = false, reachLean = 0, reachTwist = 0; const arms = ['R', 'L'].map(hand => ({ hand, p: null, off: true, w: 0, s: { x: 0, v: 0 }, tool: null, palm: .12, lean: 0 }));
  P.play = (name, o = {}) => {
    const c = clips[name]; if (!c) { console.warn('[player] no clip', name); queueMicrotask(() => o.onDone?.(false)); return { stop() {} }; }
    const def = ACTIONS[name] || { layer: 'full' };
    if (actOpt) finish(false);
    // a big change of posture takes longer than a small one: nobody kneels in a fifth of a second
    c.sample(o.start ?? 0, tmp); const need = Math.min(travel(tmp, actW > .02 ? act : loco), o.fadeIn ?? (c.loop ? 9 : c.dur * .4));
    if (actW > 0.02) inert.start(o.fadeIn ?? Math.max(.34, need * 1.3));
    actClip = c; actT = o.start ?? 0; actEv = 0; actEnding = false;
    actOpt = { name, layer: o.layer ?? (def.layer === 'upper' && !o.full ? 'upper' : def.layer), loop: o.loop ?? c.loop, rate: o.speed ?? 1, hold: o.hold ?? !!def.hold, fadeIn: o.fadeIn ?? def.fadeIn ?? Math.max(.24, need), auto: !!o.auto, fadeOut: o.fadeOut ?? 0.32, soft: def.soft, until: o.duration ?? Infinity, age: 0, onEvent: o.onEvent, onDone: o.onDone, lock: o.lock ?? (def.layer === 'full' && !def.soft) };
    if (o.duration && !actOpt.loop && o.fit) actOpt.rate = c.dur / o.duration;
    if (o.target) P.reach(o.target, o.hand); P.action = name; P.busy = actOpt.lock;
    const token = actOpt; return { name, stop: () => { if (actOpt === token) P.stop(); }, get done() { return actOpt !== token; } };
  };
  function finish(ok) { const o = actOpt; actOpt = null; P.action = null; P.busy = false; P.reach(null); o?.onDone?.(ok); }
  const fadeFor = o => Math.max(o.fadeOut, actW > .3 ? travel(act, loco) : 0);
  P.stop = (fade) => { if (actOpt) { lastFade = fade || fadeFor(actOpt); finish(false); } };
  /** seconds a careful person in a heavy suit needs between two poses: mostly hip height, then the largest joint angle */
  function travel(a, b) { let m = 1; for (let i = 0; i < bodyN * 4; i += 4) { const k = bodyK[i >> 2] * 4, d = Math.abs(a.q[k] * b.q[k] + a.q[k + 1] * b.q[k + 1] + a.q[k + 2] * b.q[k + 2] + a.q[k + 3] * b.q[k + 3]); if (d < m) m = d; } return Math.min(.85, Math.abs(a.h[2] - b.h[2]) * 1.15 + 2 * Math.acos(Math.min(1, m)) * .15); }
  const bodyK = Object.values(B), bodyN = bodyK.length;
  /** lead a glove onto a world point: reach(V3), reach(V3, 'L'), or both at once with reach({ L, R }). Vectors are followed if they move. reach(null) lets go.
   *  tool: a point in the hand bone's own space that should touch instead of the palm (a hammer head). lean: 1 lets the waist bend when the arms are too short, standing or kneeling. */
  P.reach = (target, hand = 'R', { tool = null, palm = .12, lean = 0 } = {}) => { const two = target && !target.isVector3 && !Array.isArray(target); for (const a of arms) { const t = two ? target[a.hand] : target && a.hand === hand ? target : null; a.off = !t; if (t) { a.p = t.isVector3 ? t : new V3(...t); a.tool = tool; a.palm = palm; a.lean = lean; } } };
  let lastFade = 0.3;

  // ---------- seat
  P.seat = (anchor, { enter = false, clip = 'drive' } = {}) => {
    if (anchor) {
      P.seated = anchor; P.vel.set(0, 0, 0); P.state = 'seated'; anchor.add(object); findYoke(anchor); object.position.set(0, 0, 0); object.rotation.set(0, 0, 0); P.play(clip, { loop: true, fadeIn: 0.001, lock: true });
    } else if (P.seated) {
      G.scene.attach(object); const e = new THREE.Euler().setFromQuaternion(object.quaternion, 'YXZ'); P.seated = null; object.quaternion.identity(); P.stop(0.4);
      const w = object.position; P.teleport(w.x, null, w.z, e.y);
    }
  };
  P.drive = { steer: 0, throttle: 0 }; // rover.js may feed these for hands/lean

  // ---------- locomotion
  const gait = (n, v) => ({ c: clips[n], v });
  const FWD = [gait('walk', 0), gait('lope', 0), gait('sprint', 0)]; for (const g of FWD) g.v = Math.abs(g.c?.speed) || 1;
  P.gaits = { walk: clips.walk?.speed, lope: clips.lope?.speed, sprint: clips.sprint?.speed, back: Math.abs(clips.walk_back?.speed || 1), strafe: Math.abs(clips.strafe_l?.speed || 1), storm: clips.walk_storm?.speed || 1, carry: clips.carry_walk?.speed || 1 };
  const W = new Map(); // clip -> weight
  let idleName = 'idle', dominant = null, lastPhase = 0, airT = 0, air = null, landT = 9, landClip = null, landK = 0, crouchW = 0, loadW = 0;
  const moveW = { f: 0, b: 0, l: 0, r: 0, sp: 0, carry: 0, storm: 0 };

  function gaitWeights(dt) {
    W.clear(); const sp = Math.hypot(P.vel.x, P.vel.z), s = Math.sin(P.yaw), c = Math.cos(P.yaw), vf = P.vel.x * s + P.vel.z * c, vs = P.vel.x * c - P.vel.z * s; // +vs = character's left
    P.speed = sp; moveW.sp = damp(moveW.sp, sp, 14, dt); const k = Math.max(sp, 1e-3);
    const tf = sp > .05 ? Math.max(0, vf / k) : 0, tb = sp > .05 ? Math.max(0, -vf / k) : 0, tl = sp > .05 ? Math.max(0, vs / k) : 0, tr = sp > .05 ? Math.max(0, -vs / k) : 0, q = 9;
    // when quick, the body turns to face travel so strafing only matters near walking pace
    const slow = 1 - sstep(1.6, 2.6, sp); moveW.f = damp(moveW.f, Math.max(tf, (1 - slow)), q, dt); moveW.b = damp(moveW.b, tb * slow, q, dt); moveW.l = damp(moveW.l, tl * slow, q, dt); moveW.r = damp(moveW.r, tr * slow, q, dt);
    moveW.carry = damp(moveW.carry, P.carrying ? 1 : 0, 6, dt); moveW.storm = damp(moveW.storm, P.indoors ? 0 : P.storm, 3, dt);
    const sum = moveW.f + moveW.b + moveW.l + moveW.r || 1, S = moveW.sp; let L = 0, tot = 0; // L = blended stride length per cycle
    const add = (clip, w, v) => { if (!clip || w < .002) return; W.set(clip, (W.get(clip) || 0) + w); L += w * v * clip.dur; tot += w; };
    const f = moveW.f / sum;
    if (f > 0) { // idle -> walk -> lope -> sprint
      const [a, b, d] = FWD; let wi = 0, wa = 0, wb = 0, wd = 0;
      if (S <= a.v) { const u = S / a.v; wa = u * lerp(1, u * (3 - 2 * u), .7); wi = 1 - wa; } else if (S <= b.v) { wb = sstep(a.v, b.v, S) * .5 + .5 * (S - a.v) / (b.v - a.v); wa = 1 - wb; } else { wd = clamp((S - b.v) / (d.v - b.v), 0, 1); wb = 1 - wd; }
      const alt = Math.min(1, moveW.carry + moveW.storm); const keep = 1 - alt;
      add(a.c, f * wa * keep, a.v); add(b.c, f * wb * keep, b.v); add(d.c, f * wd * keep, d.v);
      if (alt > .002) { const m = (wa + wb + wd) * f; add(clips.carry_walk, m * moveW.carry / Math.max(1, moveW.carry + moveW.storm), P.gaits.carry); add(clips.walk_storm, m * moveW.storm * (1 - moveW.carry) / Math.max(1, moveW.carry + moveW.storm), P.gaits.storm); }
    }
    for (const [w, n, v] of [[moveW.b, 'walk_back', P.gaits.back], [moveW.l, 'strafe_l', P.gaits.strafe], [moveW.r, 'strafe_r', P.gaits.strafe]]) { const m = w / sum * Math.min(1, S / v); if (m > .002) add(clips[n], m, v); }
    return { L, idle: Math.max(0, 1 - tot), sp: S };
  }

  function sampleGround(dt) {
    const g = gaitWeights(dt); const f = g.L > .02 ? clamp(g.sp / g.L, 0.3, 1.7) : 0;
    lastPhase = P.phase; if (g.sp > .06) { if (still) { still = false; lastPhase = P.phase = trailing() === 'R' ? .1 : .6; } P.phase = (P.phase + f * dt) % 1; } else if (g.idle > .97) still = true; // the boot left behind swings first, the other is already under the body
    // idles run on the breathing clock, so chest, hips and arms all move for the same reason
    const want = P.crouch ? 'crouch_idle' : P.carrying ? 'carry_idle' : P.exertion > .62 || (idleName === 'idle_tired' && P.exertion > .35) ? 'idle_tired' : 'idle';
    if (want !== idleName && clips[want]) { if (g.idle > .05) inert.start(want === 'idle_tired' || idleName === 'idle_tired' ? 1.3 : .8); idleName = want; }
    clips[idleName].sample((breath + (idleName === 'idle_tired' ? .12 : 0)) * clips[idleName].dur, loco);
    // moving clips, all phase locked: left heel strike at phase 0, right at 0.5
    let acc = g.idle, best = 0; dominant = null;
    for (const [c, w] of W) { acc += w; c.sample(P.phase * c.dur, tmp); mixPose(loco, tmp, w / acc); if (w > best) { best = w; dominant = c; } }
    P.gaitWeight = 1 - g.idle;
    if (dominant && g.sp > .25 && P.grounded) for (const e of dominant.events) { const p = e.p ?? e.t / dominant.dur, crossed = lastPhase <= P.phase ? (p > lastPhase && p <= P.phase) : (p > lastPhase || p <= P.phase); if (crossed && /^step/.test(e.name)) footstep(e.name.endsWith('L') ? 'L' : 'R', clamp(g.sp / 4.5, .15, 1.2)); }
  }
  let still = true; const trailing = () => { const s = Math.sin(P.yaw), c = Math.cos(P.yaw), i = B['toe.L'] * 3, j = B['toe.R'] * 3, dx = rig.P[i] - rig.P[j], dz = rig.P[i + 2] - rig.P[j + 2]; return (dx * c + dz * s) * P.vel.x + (dz * c - dx * s) * P.vel.z >= 0 ? 'R' : 'L'; };

  function footstep(foot, k) {
    const f = feet[foot === 'L' ? 0 : 1], x = f.wx, z = f.wz, s = P.surfaceAt(x, z), dx = Math.sin(P.yaw), dz = Math.cos(P.yaw), pos = new V3(x, P.groundAt(x, z), z);
    if (s !== 'metal') { G.terrain?.addTrack?.(x, z, dx, dz, foot === 'L' ? 'bootL' : 'bootR'); G.fx?.burst?.('step', pos, { strength: k, dir: new V3(dx, 0, dz), surface: s }); }
    G.events.emit('footstep', { foot, surface: s, strength: k, speed: P.speed, pos });
  }

  // ---------- jumping (physics lives in controller.js; it calls these)
  P.onJump = (running) => { air = clips[running ? 'jump_loop' : 'jump_loop']; airStart = clips.jump_start; airT = 0; inert.start(0.24); };
  P.onFall = () => { airStart = null; airT = 0; air = clips.jump_loop; inert.start(0.6); };
  P.onLand = (v) => { // v = impact speed m/s
    const hard = v > 5.2; landClip = hard ? clips.land_hard : clips.land; landT = 0; landK = hard ? 1 : clamp(.35 + v * .16, .35, 1); airT = 0; air = null; inert.start(0.3); ikW = P.noIK ? ikW : 1; pel.v = -Math.min(v, 3.6); hop.x = hop.v = 0; if (P.speed > 1) P.phase = lastPhase = rig.P[B['toe.L'] * 3 + 2] > rig.P[B['toe.R'] * 3 + 2] ? .01 : .51; // the leading foot is the one that comes down
    const p = P.pos.clone(); if (P.surfaceAt(p.x, p.z) !== 'metal') { G.fx?.burst?.('land', p, { strength: clamp(v / 4, .3, 2) }); for (const f of feet) G.terrain?.addTrack?.(f.wx, f.wz, Math.sin(P.yaw), Math.cos(P.yaw), f.s === 'L' ? 'bootL' : 'bootR'); }
    G.events.emit('land', { speed: v, hard, pos: p }); if (hard && P.speed < 2.5) P.busyUntil = landClip.dur * .7; return hard;
  };
  let airStart = null; P.busyUntil = 0;

  // ---------- feet
  // Each boot has its own world position. It is either free (follows the clip), planted (fixed to the ground) or stepping (lifted and put down
  // where the body is going to be). Whatever it was doing before, its leftover position and speed fade out, so a change of mode never shows.
  const FREE = 0, PLANT = 1, STEP = 2;
  const STANCE = { P: rig.P0 }; if (clips.idle) { rig.fk(clips.idle.sample(0, tmp)); STANCE.P = rig.P.slice(); } // where the boots stand at rest
  const mkFoot = s => ({ s, sg: s === 'L' ? 1 : -1, thigh: B['thigh.' + s], shin: B['shin.' + s], foot: B['foot.' + s], toe: B['toe.' + s], m: FREE, live: false, x: 0, z: 0, vx: 0, vz: 0, ax: 0, az: 0, ex: 0, ez: 0, ux: 0, uz: 0, w: 14, lx: 0, lz: 0, ly: 0, ry: 0, r0: 0, ox: 0, oz: 0, wx: 0, wz: 0, u: 0, T: .3, H: .05, brake: 0, far: 0, hx: STANCE.P[B['toe.' + s] * 3], hz: STANCE.P[B['toe.' + s] * 3 + 2], h0: STANCE.P[B['toe.' + s] * 3 + 1], py: 0, hs: { x: 0, v: 0 }, lift: 0, d: null, n: new V3(0, 1, 0), c: 0, get step() { return this.m === STEP ? this.u : 0; } });
  const feet = [mkFoot('L'), mkFoot('R')], pel = { x: 0, v: 0 }, vis = { yaw: 0, x: 0, v: 0, lag: 0 }; let ikW = 1, tilt = 0, lastY = null;
  const resetFoot = f => { f.m = FREE; f.live = false; f.ex = f.ez = f.ux = f.uz = f.ox = f.oz = f.ry = f.lift = f.py = f.hs.x = f.hs.v = f.vx = f.vz = 0; f.d = null; };
  const setMode = (f, m, tx, tz, tvx, tvz, w) => { f.m = m; f.w = w; f.ex = f.x - tx; f.ez = f.z - tz; f.ux = f.vx - tvx; f.uz = f.vz - tvz; };
  let spd = 0, lastSp = 0, stretch = 0; const isBusy = () => actOpt && actOpt.layer === 'full', dist3 = (a, b) => Math.hypot(rig.P0[a * 3] - rig.P0[b * 3], rig.P0[a * 3 + 1] - rig.P0[b * 3 + 1], rig.P0[a * 3 + 2] - rig.P0[b * 3 + 2]), legL = dist3(B['thigh.L'], B['shin.L']) + dist3(B['shin.L'], B['foot.L']);
  const ankleH = rig.P0[B['foot.L'] * 3 + 1];
  const qa = new Float32Array(4), qb = new Float32Array(4), va = new Float32Array(3);
  const qT = new THREE.Quaternion(), qT2 = new THREE.Quaternion(), v1 = new V3(), v2 = new V3(), v3 = new V3(), v4 = new V3(), v5 = new V3(), UP = new V3(0, 1, 0);

  // per-frame scratch pools: the IK code asks for temporaries freely without feeding the garbage collector
  const vPool = [], qPool = [], qc = new Float32Array(4); let vi = 0, qi_ = 0;
  const V = (x = 0, y = 0, z = 0) => (vPool[vi] ??= new V3(), vPool[vi++].set(x, y, z)), Q = () => (qPool[qi_] ??= new THREE.Quaternion(), qPool[qi_++].identity());

  /** two-bone IK in model space. a,b,c bone indices, target (V3), pole hint (V3), keeps c's model rotation unless given */
  function ik2(a, b, c, target, hint, hintK, soften = 0) {
    const H = v1.fromArray(rig.P, a * 3), K = v2.fromArray(rig.P, b * 3), A = v3.fromArray(rig.P, c * 3); const la = H.distanceTo(K), lb = K.distanceTo(A);
    const dir = v4.copy(target).sub(H); let d = dir.length(); const full = la + lb, soft = full * .98, lo = Math.abs(la - lb) + .02, hard = clamp(d, lo, full * .9985), dm = soften > 0 && d > soft ? lerp(hard, soft + full * .0185 * (1 - Math.exp((soft - d) / (full * .0185))), soften) : hard; /* the last of the reach comes slowly, so a knee never snaps straight */ dir.divideScalar(d || 1); d = dm;
    const was = V().copy(A).sub(H).normalize(), pole = v5.copy(K).sub(H).addScaledVector(hint, hintK); pole.addScaledVector(was, -pole.dot(was)); if (pole.lengthSq() < 1e-8) pole.copy(hint).addScaledVector(was, -hint.dot(was)); pole.normalize().applyQuaternion(qT.setFromUnitVectors(was, dir)); // the limb keeps the bend it had in the clip, swung over to the new direction: it can never flip
    const x = (la * la - lb * lb + d * d) / (2 * d), h = Math.sqrt(Math.max(0, la * la - x * x));
    const nk = V().copy(H).addScaledVector(dir, x).addScaledVector(pole, h), na = V().copy(H).addScaledVector(dir, d);
    for (let e = 0; e < 4; e++) qc[e] = rig.W[c * 4 + e];
    qT.setFromUnitVectors(V().copy(K).sub(H).normalize(), V().copy(nk).sub(H).normalize()).toArray(qa); rig.rotModel(pose, a, qa);
    // shin: its model rotation becomes q2 * q1 * W
    const kA = V().copy(A).sub(K).applyQuaternion(qT).normalize(); qT2.setFromUnitVectors(kA, V().copy(na).sub(nk).normalize());
    const wb = Q().copy(qT2).multiply(qT).multiply(Q().fromArray(rig.W, b * 4));
    rig.fkOne(pose, a); wb.toArray(qb); rig.setModel(pose, b, qb); rig.fkOne(pose, b); rig.setModel(pose, c, qc); rig.fkOne(pose, c);
    return na;
  }
  rig.fkOne = (p, k) => { const a = rig.parent[k]; qmulTo(rig.W, k * 4, rig.W, a * 4, p.q, k * 4); const t = rig.t0, i = k * 3; if (k === rig.hips) qrotTo(rig.P, i, rig.W, a * 4, p.h[0], p.h[1], p.h[2]); else qrotTo(rig.P, i, rig.W, a * 4, t[i], t[i + 1], t[i + 2]); for (let e = 0; e < 3; e++) rig.P[i + e] += rig.P[a * 3 + e]; };

  function footIK(dt) {
    const s = Math.sin(P.yaw), c = Math.cos(P.yaw), on = P.grounded && !P.seated && !P.noIK ? 1 - tilt : 0; ikW = damp(ikW, on, on > ikW ? 16 : 9, dt);
    const world = f => { const i = f.toe * 3; f.wx = P.pos.x + rig.P[i] * c + rig.P[i + 2] * s; f.wz = P.pos.z - rig.P[i] * s + rig.P[i + 2] * c; };
    if (ikW < .02) { for (const f of feet) { resetFoot(f); world(f); } spring(pel, 0, 1.6, .8, dt); return; }
    spd = damp(spd, (P.speed - lastSp) / dt, 20, dt); lastSp = P.speed; const go = spd > .4 && !isBusy() ? sstep(.03, .2, P.speed) : 0; // setting off: the gait decides at once which boot is free
    let low = 9; const isAct = actClip && !actMask ? sstep(0, 1, actW) : 0, slow = P.speed < 1.1, ahead = Math.min(P.speed * .11, .4 / Math.max(.1, P.speed)); // ahead: seconds of travel a braking body has left, halved
    // where the heading will be in a moment, so a boot lands where it is needed
    const turn = P.faceYaw != null && !P.seated ? clamp(wrapPi(P.faceYaw - vis.yaw), -.7, .7) : clamp(P.turnRate * .14, -.6, .6);
    for (const f of feet) {
      const px = f.ax, pz = f.az; world(f); f.ax = f.wx; f.az = f.wz; f.live ? 0 : (f.x = f.wx, f.z = f.wz, f.vx = P.vel.x, f.vz = P.vel.z);
      let ct = 0, tw = 0; for (const [cl, w] of W) { ct += w * cl.contact(f.s, P.phase); tw += w; } ct = go > 0 && tw > .01 ? lerp(ct + Math.max(0, 1 - tw), ct / tw, go) : ct + Math.max(0, 1 - tw); // no clip weight left = standing
      if (isAct > 0) ct = lerp(ct, actClip.contacts.length ? actClip.contact(f.s, actT / actClip.dur % 1.00001) : (rig.P[f.toe * 3 + 1] < .06 ? 1 : 0), isAct);
      f.c = damp(f.c, ct, 30, dt);
      const avx = f.live ? (f.wx - px) / dt : f.vx, avz = f.live ? (f.wz - pz) / dt : f.vz; f.live = true;
      if (f.m === FREE && ct > .5) { // coming down. Braking mid stride: carry the step through to where the body is going to stop. Otherwise plant it a hair ahead so it eases to rest
        if (isAct < .5 && spd < -.5 && (rig.P[f.toe * 3 + 1] > .05 || Math.hypot(f.vx, f.vz) > .7)) { beginStep(f, .25, .012); f.brake = 1; } else { const w = 30 + 12 * P.speed; f.lx = f.x + f.vx / w; f.lz = f.z + f.vz / w; f.ly = vis.yaw + f.ry; setMode(f, PLANT, f.lx, f.lz, 0, 0, w); }
      } else if (ct <= .5 && (f.m === PLANT || (f.m === STEP && P.gaitWeight > .4 && (go > .5 || f.u >= 1)))) setMode(f, FREE, f.wx - avx * dt, f.wz - avz * dt, avx, avz, 13);
    }
    // A planted boot that no longer suits the stance is picked up and put back under the body. One at a time, worst first, the inside foot leading a turn.
    { const [L_, R_] = feet; if (L_.m !== STEP && R_.m !== STEP) { let b = null, bk = 1; const moving = P.gaitWeight > .5 || go > .3;
      for (const f of feet) { if (f.m !== PLANT) continue; const o = f === L_ ? R_ : L_; if (o.m !== PLANT && moving) continue; const e = Math.hypot(f.lx - f.wx, f.lz - f.wz), a = Math.abs(wrapPi(f.ly - vis.yaw)), k = (e / (moving ? .2 + .07 * P.speed : isAct ? .045 : .085) + a / (moving ? 1.2 : .34)) * (turn * f.sg > .05 ? 1.25 : 1); if (k > bk) { bk = k; b = f; } }
      if (b) beginStep(b, lerp(Math.abs(P.turnRate) > 1.5 ? .25 : .36, .27, clamp(Math.hypot(b.lx - b.wx, b.lz - b.wz) * 2.6 + P.speed / 2, 0, 1)), clamp(Math.hypot(b.lx - b.wx, b.lz - b.wz) * .22 + Math.abs(wrapPi(b.ly - vis.yaw)) * .05, .025, .075)); } }
    for (const f of feet) {
      let tx, tz, down = 0; f.lift = 0;
      if (f.m === STEP) {
        f.u = Math.min(1, f.u + dt / f.T); const u = f.u, q = u * u * u * (u * (u * 6 - 15) + 10), r = 1 - u, ang = turn * r, dx = f.wx - P.pos.x, dz = f.wz - P.pos.z, ca = Math.cos(ang) - 1, sa = Math.sin(ang), look = spd < 0 ? ahead : 0, k = f.brake ? 1 - isAct : 0, vs = Math.sin(vis.yaw), vc = Math.cos(vis.yaw), hx = lerp(f.wx, P.pos.x + f.hx * vc + f.hz * vs, k), hz = lerp(f.wz, P.pos.z - f.hx * vs + f.hz * vc, k); // ahead of the stance by the turn and the slide still to come
        tx = lerp(f.lx, hx + dx * ca + dz * sa + P.vel.x * look, q); tz = lerp(f.lz, hz + dz * ca - dx * sa + P.vel.z * look, q); f.lift = Math.sin(Math.PI * Math.min(1, u * 1.04)) ** 2 * f.H; f.ry = f.r0 * (1 - q) + ang * q * .8; down = q;
        if (u >= 1) { f.lift = 0; f.lx = tx; f.lz = tz; f.ly = vis.yaw + f.ry; setMode(f, PLANT, tx, tz, 0, 0, 30); if (P.gaitWeight < .5 && f.far > .09 && P.grounded) footstep(f.s, .16); }
      } else if (f.m === PLANT) { down = 1; // never let a leg be torn off: past half a metre, or too much twist, the sole slips
        const ex = f.lx - f.wx, ez = f.lz - f.wz, e = Math.hypot(ex, ez), m = isAct ? .62 : .5; if (e > m) { f.lx = f.wx + ex * m / e; f.lz = f.wz + ez * m / e; } tx = f.lx; tz = f.lz; const a = wrapPi(f.ly - vis.yaw); f.ry = .8 * Math.tanh(a / .8);
      } else { tx = f.wx; tz = f.wz; f.ry = damp(f.ry, 0, 9, dt); }
      f.py = spring(f.hs, down * (1 - isAct) * clamp(f.h0 - rig.P[f.toe * 3 + 1], -.12, .04), 4, 1, dt); // whatever the blended clips say, a boot that is down is down
      { const w = f.w, e = Math.exp(-w * dt), jx = f.ux + w * f.ex, jz = f.uz + w * f.ez; f.ex = (f.ex + jx * dt) * e; f.ux = (f.ux - w * jx * dt) * e; f.ez = (f.ez + jz * dt) * e; f.uz = (f.uz - w * jz * dt) * e; }
      const nx = tx + f.ex, nz_ = tz + f.ez; f.vx = (nx - f.x) / dt; f.vz = (nz_ - f.z) / dt; f.x = nx; f.z = nz_; f.ox = nx - f.wx; f.oz = nz_ - f.wz; f.wx = nx; f.wz = nz_;
      P.groundAt(nx, nz_, P.pos.y, .45, _gs); const d = clamp(_gs.y - P.pos.y, -.55, .55); f.d = f.d == null ? d : damp(f.d, d, 20, dt); f.n.lerp(_gs.n, 1 - Math.exp(-14 * dt)).normalize();
      low = Math.min(low, f.d * lerp(.45, 1, f.c));
    }
    crouchW = damp(crouchW, P.crouch ? P.gaitWeight : 0, 7, dt); loadW = damp(loadW, P.load && !P.seated ? 1 : 0, 4, dt);
    spring(pel, (air && P.grounded ? -.11 : 0) - stretch + clamp(low, -.42, .12) - .24 * crouchW - .022 * loadW, 1.9, .9, dt); pel.x = clamp(pel.x, -.5, .14);
    const h = pose.h, dy = pel.x * ikW; // hips translation lives in root space (z up)
    h[2] += dy; rig.fk(pose, rig.hips);
    stretch = 0;
    for (const f of feet) {
      const i = f.foot * 3, lx = f.ox * c - f.oz * s, lz = f.ox * s + f.oz * c; const tgt = V(rig.P[i] + lx * ikW, rig.P[i + 1] - dy + (f.d + f.lift + f.py) * ikW, rig.P[i + 2] + lz * ikW);
      const ry = f.ry * ikW, qY = Q().setFromAxisAngle(UP, ry); { const t = f.toe * 3, v = V(rig.P[t] - rig.P[i], 0, rig.P[t + 2] - rig.P[i + 2]); tgt.add(v); tgt.sub(V().copy(v).applyQuaternion(qY)); } // a planted boot keeps its heading, pivoting about the ball
      // align sole to the ground under it
      const nl = V(f.n.x * c - f.n.z * s, f.n.y, f.n.x * s + f.n.z * c), al = ikW * lerp(.35, 1, f.c), qAl = Q().slerp(Q().setFromUnitVectors(UP, nl), al);
      const up = V(0, clamp(rig.P[i + 1] - dy, 0, .3), 0); tgt.add(V().copy(up).applyQuaternion(qAl)).sub(up);
      const fw = Q().copy(qAl).multiply(qY).multiply(Q().fromArray(rig.W, f.foot * 4));
      { const t = f.thigh * 3, over = Math.hypot(tgt.x - rig.P[t], tgt.y - rig.P[t + 1], tgt.z - rig.P[t + 2]) - legL * .992; if (over > 0 && f.m !== FREE) stretch = Math.max(stretch, Math.min(.12, over)); } // a boot left far behind pulls the hips down instead of hanging in the air
      ik2(f.thigh, f.shin, f.foot, tgt, FWDV, .05, ikW); fw.toArray(qa); rig.setModel(pose, f.foot, qa); rig.fkOne(pose, f.foot); rig.fkOne(pose, f.toe);
    }
  }
  function beginStep(f, T, H) { f.far = Math.hypot(f.x - f.wx, f.z - f.wz); f.lx = f.x; f.lz = f.z; f.r0 = f.ry; f.u = 0; f.brake = 0; f.T = T; f.H = H; setMode(f, STEP, f.x, f.z, 0, 0, 16); }
  const FWDV = new V3(0, 0, 1);

  // gloves stay on the steering yoke: grip points are captured in the yoke's neutral frame, then follow it
  let yoke = null; const mI = new THREE.Matrix4(), mY = new THREE.Matrix4();
  function findYoke(anchor) { yoke = null; let r = anchor; while (r.parent && r.parent !== G.scene) r = r.parent; r.traverse(o => { if (!yoke && o.name === 'yoke') yoke = { o, grips: null }; }); }
  function yokeIK() {
    if (!yoke || !P.seated || P.action !== 'drive' || actW < .98) return; const o = yoke.o; o.updateWorldMatrix(true, false); object.updateWorldMatrix(true, false);
    if (!yoke.grips) { if (actT < .8) return; const q = o.quaternion.clone(); o.quaternion.identity(); o.updateMatrixWorld(true); mI.copy(o.matrixWorld).invert().multiply(object.matrixWorld); yoke.grips = ['L', 'R'].map(S => { const h = B['hand.' + S]; return { S, p: new V3().fromArray(rig.P, h * 3).applyMatrix4(mI) }; }); yoke.base = object.matrixWorld.clone().invert().multiply(o.matrixWorld); o.quaternion.copy(q); o.updateMatrixWorld(true); }
    mY.copy(object.matrixWorld).invert().multiply(o.matrixWorld); const qd = Q().setFromRotationMatrix(mY).multiply(Q().setFromRotationMatrix(yoke.base).invert());
    for (const g of yoke.grips) { const S = g.S, h = B['hand.' + S], qh = Q().copy(qd).multiply(Q().fromArray(rig.W, h * 4)); ik2(B['upper_arm.' + S], B['forearm.' + S], h, V().copy(g.p).applyMatrix4(mY), V(S === 'R' ? -.6 : .6, -.8, -.2), .1); qh.toArray(qa); rig.setModel(pose, h, qa); }
    rig.fk(pose, 1);
  }
  function handIK(dt) {
    yokeIK();
    const x = actClip?.x; let on = 0, need = 0, side = 0;
    for (const a of arms) { const cv = x && (x['reach' + a.hand] ?? x.reach), want = a.off || !a.p ? 0 : cv ? curve(cv, actT) : 1; a.w = clamp(spring(a.s, want, x?.reachF ?? 1.7, 1, dt), 0, 1); if (a.w > .002 && a.p) { on++; const n = aim(a) * a.lean; need = Math.max(need, n); side += a.hand === 'L' ? -n : n; } }
    reachLean = damp(reachLean, clamp(need / .36, 0, .42), 11, dt); reachTwist = damp(reachTwist, clamp(side / .36, -.55, .55), 11, dt); if (!on && reachLean < .003 && Math.abs(reachTwist) < .003) return;
    if (reachLean > .003 || Math.abs(reachTwist) > .003) { for (const n of SPINE) rig.rotModel(pose, n, eq(reachLean * .34, reachTwist * .34, 0)); rig.rotModel(pose, B.neck, eq(-reachLean * .6, -reachTwist * .8, 0)); rig.fk(pose); } // arms too short: bend at the waist, the far shoulder coming round, eyes still on the work
    for (const a of arms) { if (a.w < .002 || !a.p) continue; aim(a); if (a.k < .002) continue; const S = a.hand; ik2(B['upper_arm.' + S], B['forearm.' + S], B['hand.' + S], V().fromArray(rig.P, B['hand.' + S] * 3).lerp(aimT, a.k), V(S === 'R' ? -.6 : .6, -.8, -.2), .15 * a.k); rig.fk(pose, B['forearm.' + S]); }
  }
  // where the wrist has to be for this arm, in model space, and by how much the arm alone falls short of it
  const aimT = new V3(), SPINE = ['spine.001', 'spine.002', 'spine.003'].map(n => B[n]);
  function aim(a) {
    const S = a.hand, t = aimT; if (P.seated) object.worldToLocal(t.copy(a.p)); else { const s = Math.sin(P.yaw), c = Math.cos(P.yaw), dx = a.p.x - P.pos.x, dz = a.p.z - P.pos.z; t.set(dx * c - dz * s, a.p.y - P.pos.y - hop.x, dx * s + dz * c); }
    a.k = a.w * sstep(-.05, .12, t.z); const sh = V().fromArray(rig.P, B['upper_arm.' + S] * 3); if (a.tool) { t.sub(V().copy(a.tool).applyQuaternion(Q().fromArray(rig.W, B['hand.' + S] * 4))); return Math.max(0, t.distanceTo(sh) - (a.lean ? .555 : .53)) * a.k; }
    const dir = V().copy(t).sub(sh), L = dir.length() || 1, far = L - a.palm; t.copy(sh).addScaledVector(dir, Math.min(far, (a.lean ? .555 : .53)) / L); return Math.max(0, far - (a.lean ? .555 : .53)) * a.k;
  }
  const curve = (k, t) => { if (t <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (t < k[i][0]) return lerp(k[i - 1][1], k[i][1], sstep(k[i - 1][0], k[i][0], t)); return k.at(-1)[1]; };

  // ---------- procedural body: lean, look, breath, noise, springs
  const spr = () => ({ x: 0, v: 0 }), S = { leanP: spr(), leanR: spr(), headP: spr(), headR: spr(), gazeY: spr(), gazeP: spr(), torso: spr(), swayX: spr(), swayR: spr() };
  const spring = (s, target, f, z, dt) => { const w = TAU * f, n = Math.max(1, Math.ceil(dt / .012)), h = dt / n; for (let i = 0; i < n; i++) { s.v += (w * w * (target - s.x) - 2 * z * w * s.v) * h; s.x += s.v * h; } return s.x; };
  let breath = .5, cold = 0, hunch = 0, prevHip = null, prevVy = 0; const E = new THREE.Euler();
  const gz = { yaw: 0, pitch: 0, gy: 0, gp: 0, intent: false, k: 0, cam: null, camP: 0 }; // where the visor is meant to point: world yaw and pitch, then eased
  const eq = (p, y, r) => { E.set(p, y, r, 'YXZ'); return qT.setFromEuler(E).toArray(qa); };
  function body(dt) {
    const full = actOpt && actOpt.layer === 'full' ? actW : 0, free = 1 - full, s = Math.sin(P.yaw), c = Math.cos(P.yaw);
    const af = P.accel.x * s + P.accel.z * c, as = P.accel.x * c - P.accel.z * s, air_ = P.grounded ? 1 : .35;
    const lp = spring(S.leanP, clamp(af * 1.5, -9, 11) * free * air_ + (P.slopeDir * 9 + crouchW * 26 + loadW * 9) * free, 1.6, .75, dt), lr = spring(S.leanR, clamp(-as * 1.15, -11, 11) * free * air_, 1.5, .72, dt), R = Math.PI / 180;
    breath = (breath + dt * lerp(.24, .62, P.exertion) * (1 + cold * .25)) % 1000; const br = Math.sin(breath * TAU), ba = lerp(.6, 2.1, P.exertion) * (P.dead ? 0 : 1), stand = free * (1 - P.gaitWeight) * (P.grounded ? 1 : 0);
    // Turning starts at the visor: the head reaches the new direction first, the chest follows, the hips come last and the boots step round when they must.
    const wy = gazeYaw(), rel = wrapPi(wy - vis.yaw), far = Math.abs(rel), ty = clamp(rel, -1.3, 1.3) * (gz.intent ? 1 : 1 - sstep(1.75, 2.45, far)) * P.look.w * free * (P.action === 'wrist_check' || P.action === 'look_up' ? .15 : 1); // behind: give up and face front, smoothly, whichever side the camera passes
    gz.k = damp(gz.k, gz.intent ? 1 : 0, 12, dt); gz.gy = damp(gz.gy, ty, 11 + 15 * gz.k, dt); gz.gp = damp(gz.gp, P.look.w * free * clamp(gz.pitch, -.55, .5), 11, dt);
    const gy = spring(S.gazeY, gz.gy, 1.5 + 1.9 * gz.k, 1, dt), lookP = spring(S.gazeP, gz.gp, 1.4, 1, dt), to = spring(S.torso, clamp(gz.gy, -.95, .95), .62 + 1.1 * gz.k, 1, dt), twist = to * (.3 + .06 * stand), head = clamp(gy * .84 - twist, -1, 1);
    // weight goes over the leg on the side being looked at, or over the standing leg during a step
    const one = (feet[0].m === STEP ? -1 : 0) + (feet[1].m === STEP ? 1 : 0), sx = spring(S.swayX, (to * .03 + one * .028) * stand, 1.3, .9, dt), sr = spring(S.swayR, (to * 2.6 + one * 1.6) * stand, 1.3, .9, dt);
    // the helmet is heavy: it nods a beat after the chest is pushed up or down
    const hip = pose.h[2] + pel.x * ikW, vy = prevHip == null ? 0 : clamp((hip - prevHip) / dt, -2, 2), ay = prevHip == null ? 0 : (vy - prevVy) / dt; prevHip = hip; prevVy = damp(prevVy, vy, 30, dt);
    const nod = spring(S.headP, clamp(ay * .32 - P.vertical * .8, -5, 5) + af * -.35, 2.0, .5, dt), hr = spring(S.headR, as * .5, 2, .5, dt);
    // weather: shoulders up, chin down, arms in, a lean into the wind. Shivers come with the out breath, and only when really cold
    const sv = G.survival?.s, out = !P.indoors && !P.seated, chill = sv && !P.dead ? 1 - sstep(22, 42, sv.warmth) : 0, wind = G.env?.wind, wl = wind ? Math.hypot(wind.x, wind.z) || 1 : 1, st = out ? P.storm : 0;
    cold = damp(cold, chill, .8, dt); hunch = damp(hunch, Math.max(st * .9, chill * .8) * free * (1 - P.gaitWeight * .7) * (idleName === 'idle_tired' ? .2 : 1), 1.6, dt);
    const wf = wind ? -(wind.x * s + wind.z * c) / wl * st * hunch * 7 : 0, ws = wind ? (wind.x * c - wind.z * s) / wl * st * hunch * 6 : 0, sh = cold * free * sstep(.1, .8, -Math.sin(breath * Math.PI)) * Math.sin(breathT() * 52) * .55;
    rig.fk(pose); pose.h[0] += sx;
    rig.rotModel(pose, B.hips, eq((lp * .45 + wf * .3) * R, vis.lag + to * .07 * stand, (lr * .55 + sr + ws * .3) * R));
    rig.rotModel(pose, B['spine.001'], eq((lp * .2 + hunch * 3 + wf * .3) * R, twist * .28, (lr * .15 - sr * .5 + ws * .3) * R));
    rig.rotModel(pose, B['spine.002'], eq((lp * .2 + br * ba * .2 + hunch * 4 + wf * .2) * R, twist * .36, (lr * .1 - sr * .3) * R));
    rig.rotModel(pose, B['spine.003'], eq((lp * .15 - br * ba * .7 + hunch * 4 + sh) * R + lookP * .14, twist * .36, (lr * .1 - sr * .2) * R));
    rig.rotModel(pose, B.neck, eq(lookP * .34 + (br * ba * .3 - lp * .35 + nod * .4 + hunch * 2) * R, head * .46, (-lr * .3 + hr * .5) * R));
    rig.rotModel(pose, B.head, eq(lookP * .4 + (br * ba * .2 + nod * .6 - lp * .25 + hunch * 2 + sh * .8) * R, head * .54, (-lr * .35 + hr * .5) * R));
    for (let i = 0; i < 2; i++) { const sg = i ? -1 : 1, A = ARMS[i]; rig.rotModel(pose, A[0], eq(0, 0, sg * (br * ba * .5 + hunch * 5) * R)); rig.rotModel(pose, A[1], eq((-hunch * 13 + sh * 1.2) * R, 0, sg * (br * ba * .35 - hunch * 7) * R)); rig.rotModel(pose, A[2], eq((-hunch * 16 + sh) * R, 0, sg * -hunch * 8 * R)); }
    rig.fk(pose);
  }
  const ARMS = ['L', 'R'].map(s => [B['shoulder.' + s], B['upper_arm.' + s], B['forearm.' + s]]), breathT = () => G.time.elapsed % 1000;

  // ---------- attention: what the visor is aimed at, and why
  // Order: whatever the body is about to do, then the player's own camera, then (after standing a moment with no input) something that matters nearby.
  const at = { t: 0, left: 0, rest: 0, quiet: 0, k: '', p: new V3(), live: null, yaw: 0, pitch: 0, cd: {}, dust: null }; P.attention = at;
  function gazeYaw() {
    gz.intent = true; if (P.faceYaw != null && !P.seated) return P.faceYaw; const m = G.controller?.input?.move, cy = G.controller?.yaw; if (at.left > 0) return at.yaw;
    if (m && cy != null && P.grounded && !G.controller.input.aim && Math.hypot(m.x, m.y) > .1 && P.enabled && !P.busy) { const w = Math.atan2(Math.sin(cy) * m.y - Math.cos(cy) * m.x, Math.cos(cy) * m.y + Math.sin(cy) * m.x), d = wrapPi(w - P.yaw); if (Math.abs(d) > .12) return P.yaw + clamp(d, -1.3, 1.3); } // setting off: look where the next step goes
    gz.intent = false; return gz.yaw;
  }
  const aimAt = (x, y, z) => { const dx = x - P.pos.x, dz = z - P.pos.z, d = Math.hypot(dx, dz); at.yaw = Math.atan2(dx, dz); at.pitch = clamp(-Math.atan2(y - P.pos.y - 1.65, Math.max(.3, d)), -.5, .5); return d; };
  const inView = (x, z, a) => Math.abs(wrapPi(Math.atan2(x - P.pos.x, z - P.pos.z) - P.yaw)) < a;
  const num = v => Number.isFinite(v), itemAt = it => { const p = it?.pos; if (!p) return null; if (p.isVector3) return p; if (p.getWorldPosition) return p.getWorldPosition(v5); return Array.isArray(p) ? v5.set(p[0], p[1], p[2]) : num(p.x) ? p : null; };
  const look = (k, hold, cool, p, live = null) => { at.k = k; at.left = hold; at.cd[k] = hold + cool; at.live = live; if (p) { at.p.set(p.x, num(p.y) ? p.y : P.groundAt(p.x, p.z, 1e4) + 1, p.z); aimAt(at.p.x, at.p.y, at.p.z); } return true; };
  const ready = k => !(at.cd[k] > 0);
  const LIFE = ['skimmer', 'lantern', 'thread'], CREATURE = LIFE.map(k => p => { const q = G.life?.nearest?.(k); if (q) p.set(q.x, q.y + .2, q.z); return q ? q.d : 99; }), ROVER = p => { const q = G.rover?.pos; if (q) p.set(q.x, q.y + 1, q.z); return 0; }, MATE = p => { const q = G.companion?.pos; if (q) p.set(q.x, q.y + 1.6, q.z); return 0; };
  function notice() { // one reason at a time, most pressing first
    const e = G.env, w = e?.wind, out = !P.indoors && !G.hollow?.active, dust = e?.dust ?? 0;
    if (out && w && ready('storm') && dust > .12 && dust - (at.dust ?? dust) > .03 && P.storm < .6) { const l = Math.hypot(w.x, w.z) || 1; look('storm', 4.5, 40); at.yaw = Math.atan2(-w.x / l, -w.z / l); at.pitch = -.12; return true; } // a wall of dust comes from upwind
    if (out && P.storm > .6) return false; // head down, nothing to see
    if (out && ready('creature') && G.life?.active) for (let i = 0; i < 3; i++) if (CREATURE[i](v4) < (i === 1 ? 6 : 12) && inView(v4.x, v4.z, 1.9)) return look('creature', 4, 7, v4, CREATURE[i]);
    if (out && ready('mate') && G.companion?.awake && G.companion.pos && Math.abs(G.companion.speed || 0) > .05 && P.pos.distanceTo(G.companion.pos) < 14 && inView(G.companion.pos.x, G.companion.pos.z, 1.8)) return look('mate', 4, 16, G.companion.pos, MATE);
    const pr = G.controller?.prompt?.item; if (ready('hand')) { let b = null, bd = 4.5; if (pr) b = pr; else for (const it of G.interactables) { const p = itemAt(it); if (!p || Math.abs(p.y - P.pos.y) > 3) continue; const d = Math.hypot(p.x - P.pos.x, p.z - P.pos.z); if (d < bd && d > .5 && inView(p.x, p.z, 1.15)) { try { if (typeof it.enabled === 'function' ? !it.enabled() : it.enabled === false) continue; if (typeof it.label === 'function' && !it.label()) continue; } catch { continue; } bd = d; b = it; } }
      const p = b && itemAt(b); if (p) return look('hand', 2.6, 22, p); }
    if (out && ready('sun') && dust < .4 && G.sun?.dir && Math.abs(G.sun.dir.y - .05) < .11) { const a = Math.atan2(G.sun.dir.x, G.sun.dir.z); if (Math.abs(wrapPi(a - P.yaw)) < 1.7) { look('sun', 6.5, 50); at.yaw = a; at.pitch = -Math.asin(G.sun.dir.y); return true; } }
    if (ready('goal')) { let o = null; try { o = G.missions?.objective?.()?.pos; } catch { /* no mission yet */ } if (o && num(o.x) && Math.hypot(o.x - P.pos.x, o.z - P.pos.z) > 4 && inView(o.x, o.z, 1.7)) return look('goal', 3, 26, o); at.cd.goal = 4; }
    const rv = G.rover?.pos; if (out && rv && ready('rover')) { const d = P.pos.distanceTo(rv); if (d > 3 && d < 30 && inView(rv.x, rv.z, 1.5)) return look('rover', 2.4, 48, rv, ROVER); }
    return false;
  }
  // gauges that deserve a look at the wrist, once per step down. Refills and loaded saves only move the marks
  let vit = null; const MARK = { o2: [50, 25, 10], power: [50, 25, 10], warmth: [40, 15] }, KEYS = Object.keys(MARK), rank = (k, v) => { let n = 0; for (const m of MARK[k]) if (v < m) n++; return n; };
  function gauges() { const s = G.survival?.s; if (!s) return false; if (!vit) { vit = {}; for (const k of KEYS) vit[k] = rank(k, s[k]); return false; } let due = false; for (const k of KEYS) { const r = rank(k, s[k]); if (r > vit[k]) due = true; else if (r < vit[k] && s[k] > MARK[k][r] + 4) vit[k] = r; } return due; }
  function attend(dt) {
    const C = G.controller, cy = P.look.yaw, cp = P.look.pitch, i = C?.input; for (const k in at.cd) if (at.cd[k] > 0) at.cd[k] -= dt;
    { const d = G.env?.dust ?? 0; at.dust = at.dust == null ? d : damp(at.dust, d, .12, dt); }
    // the camera: small movements are ignored, larger ones pull the gaze along by their edge
    if (gz.cam == null) { gz.cam = cy; gz.camP = cp; gz.yaw = cy; gz.pitch = cp; } const moved = Math.abs(wrapPi(cy - gz.cam)) + Math.abs(cp - gz.camP) > .0012; gz.cam = cy; gz.camP = cp;
    const dz = P.speed > .5 ? .05 : .12, d = wrapPi(cy - gz.yaw); if (Math.abs(d) > dz) gz.yaw = wrapPi(cy - Math.sign(d) * dz);
    const pitch = at.left > 0 ? at.pitch : clamp(cp, -.5, .5), e = pitch - gz.pitch, dp = at.left > 0 ? 0 : .06; if (Math.abs(e) > dp) gz.pitch = pitch - Math.sign(e) * dp;
    const input = moved || P.speed > .15 || Math.abs(P.turnRate) > .2 || (i && (Math.hypot(i.move.x, i.move.y) > .08 || i.jump || i.interact || i.aim)), calm = !input && P.grounded && P.enabled && !P.busy && !P.seated && !P.dead && !P.crouch && !C?.working && !C?.cineOn && !C?.photoOn && !(G.ui?.isOpen?.());
    if (!calm || (actOpt && !actOpt.auto)) { at.quiet = 0; at.left = 0; at.k = ''; if (actOpt?.auto && (input || !P.grounded)) P.stop(.4); if (calm === false) at.rest = 0; return; }
    at.quiet += dt; if (actOpt) return;
    if (at.left > 0) { at.left -= dt; if (at.live) { at.live(v3); at.p.lerp(v3, 1 - Math.exp(-8 * dt)); aimAt(at.p.x, at.p.y, at.p.z); } if (at.left <= 0) { at.k = ''; at.rest = 2.2; } return; }
    if ((at.rest -= dt) > 0 || at.quiet < 1.3 || (at.t -= dt) > 0) return; at.t = .3;
    if (gauges()) { const s = G.survival.s; for (const k of KEYS) vit[k] = rank(k, s[k]); if (!P.indoors && !P.carrying) { P.play('wrist_check', { auto: true, hold: false, lock: false, fadeIn: .4, fadeOut: .5 }); at.rest = 3; return; } }
    if (idleName !== 'idle_tired') notice();
  }

  // ---------- dynamic extras on the suit model (hoses, antenna, pack), if present
  const dyn = []; model.traverse(o => { if (!o.isMesh && /hose|antenna|dyn_|whip|strap|tether/i.test(o.name) && !/^DEF/.test(o.name)) dyn.push({ o, q0: o.quaternion.clone(), x: spr(), z: spr(), k: /antenna|whip/i.test(o.name) ? 1.6 : 1 }); });
  function dynamics(dt) { if (!dyn.length) return; const ay = S.headP.v * .02; for (const d of dyn) { const a = spring(d.x, clamp(-S.leanP.v * .15 + ay * 10 - S.headP.v * .06, -14, 14) * d.k, 2.6, .22, dt), b = spring(d.z, clamp(-S.leanR.v * .15, -12, 12) * d.k, 2.4, .22, dt); d.o.quaternion.copy(d.q0).multiply(qT.setFromEuler(E.set(a * .0174, 0, b * .0174, 'XYZ'))); } }

  // ---------- suit electronics
  const mats = {}; model.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) mats[m.name] = m; });
  P.materials = mats; const lime = new THREE.Color(0xd7e04a), amber = new THREE.Color(0xff8a2a), red = new THREE.Color(0xff2f1c); let o2 = 1;
  const bars = [0, 1, 2, 3, 4].map(i => mats['status_' + i]).filter(Boolean); for (const m of bars) { m.emissive ??= new THREE.Color(); m.toneMapped = true; }
  P.suit = suit;
  P.setStatus = f => { o2 = clamp(f, 0, 1); };
  function statusLights() { const col = o2 > .5 ? lime : o2 > .22 ? amber : red, blink = o2 < .15 ? .5 + .5 * Math.sin(G.time.elapsed * 9) : 1; bars.forEach((m, i) => { const on = clamp(o2 * bars.length - i, 0, 1); m.emissive.copy(col); m.emissiveIntensity = (on > .02 ? .4 + 2.2 * on : .02) * blink; }); }
  // helmet lamps
  const lampRig = new THREE.Group(); { const n = findNode(/lamp/i); const k = B.head, qi = new THREE.Quaternion().fromArray(rig.W0, k * 4).invert(); lampRig.quaternion.copy(qi); lampRig.position.copy(new V3(0, 1.80, 0.17).sub(new V3().fromArray(rig.P0, k * 3)).applyQuaternion(qi)); rig.bones[k].add(lampRig); P.lampNode = n; }
  const spot = new THREE.SpotLight(0xfff1dc, 0, 46, .52, .75, 1.6); spot.position.set(0, .02, .12); spot.target.position.set(0, -.42, 3); lampRig.add(spot, spot.target); spot.castShadow = false; P.lampLight = spot;
  const lampMats = Object.values(mats).filter(m => /lamp/i.test(m.name)); let lampI = 0;
  P.setLamps = v => { v = !!v; if (v === P.lamps) return; P.lamps = v; G.events.emit('lamps', v); G.audio?.play?.('click', { pos: P.pos, vol: .4 }); };
  P.lampPower = 90;
  // dust build-up on the suit: shared uniform injected into every opaque suit material
  const dirt = { value: .25 }, dirtCol = { value: suit ? new THREE.Color(.36, .15, .07) : new THREE.Color(0x9a5f3c) }, footY = { value: 0 }; P.dirtUniform = dirt; P.setDirt = v => { dirt.value = clamp(v, 0, 1); suit?.setDust(dirt.value * .35); };
  // quantised skinned meshes keep their scale in the inverse bind matrices; recover it so the dust noise has metric size
  const dirtScale = new Map(); model.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (!dirtScale.has(m)) dirtScale.set(m, (o.isSkinnedMesh ? new THREE.Matrix4().multiplyMatrices(o.skeleton.boneInverses[0], o.bindMatrix).getMaxScaleOnAxis() : o.getWorldScale(new V3()).x) || 1); });
  for (const m of new Set(Object.values(mats))) {
    if (/visor|glass|status|lamp|screen/i.test(m.name) || m.transparent || !m.isMeshStandardMaterial) continue;
    const prev = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => {
      prev?.call(m, sh, r); sh.uniforms.uDirt = dirt; sh.uniforms.uDirtCol = dirtCol; sh.uniforms.uFootY = footY;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDirtW; varying vec3 vDirtN; varying vec3 vDirtP; uniform float uDirtS;').replace('#include <project_vertex>', '#include <project_vertex>\nvDirtW=(modelMatrix*vec4(transformed,1.)).xyz;\nvDirtP=position*uDirtS;\nvDirtN=inverseTransformDirection(transformedNormal,viewMatrix);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float uDirt,uFootY; uniform vec3 uDirtCol; varying vec3 vDirtW; varying vec3 vDirtN; varying vec3 vDirtP;
float dh(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float dn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(dh(i),dh(i+vec3(1,0,0)),f.x),mix(dh(i+vec3(0,1,0)),dh(i+vec3(1,1,0)),f.x),f.y),mix(mix(dh(i+vec3(0,0,1)),dh(i+vec3(1,0,1)),f.x),mix(dh(i+vec3(0,1,1)),dh(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
vec3 dq=vDirtP; float hgt=vDirtW.y-uFootY; float dm=.55*dn(dq*7.)+.3*dn(dq*23.)+.15*dn(dq*61.);
float dA=smoothstep(.95-uDirt*.9,1.25-uDirt*.5,dm+.75*exp(-hgt*2.6)+.22*max(vDirtN.y,0.))*min(1.,.25+uDirt);
diffuseColor.rgb=mix(diffuseColor.rgb,uDirtCol*(.75+.5*dm),dA*.82); roughnessFactor=mix(roughnessFactor,.96,dA);`);
      sh.uniforms.uDirtS = { value: dirtScale.get(m) ?? 1 };
    }; m.customProgramCacheKey = () => 'suit-dirt:' + m.name; m.needsUpdate = true;
  }
  // wrist screen
  const wristMat = Object.values(mats).find(m => /wrist|screen/i.test(m.name)); let wctx = null, wrT = 0; if (wristMat) { const cv = document.createElement('canvas'); cv.width = 256; cv.height = 160; wctx = cv.getContext('2d'); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; wristMat.emissiveMap = t; wristMat.emissive = new THREE.Color(1, 1, 1); wristMat.emissiveIntensity = 1.4; wristMat.needsUpdate = true; P.wristTex = t; }
  P.wristData = { o2: 1, power: 1, heading: 0, text: 'CAIRN' };
  function drawWrist(dt) { if (!wctx || (wrT -= dt) > 0) return; wrT = .5; const c = wctx, d = P.wristData; c.fillStyle = '#050a14'; c.fillRect(0, 0, 256, 160); c.fillStyle = '#10265a'; c.fillRect(0, 0, 256, 42); c.fillStyle = '#a3222d'; c.fillRect(0, 42, 256, 4); c.fillStyle = '#c9ccd2'; c.font = '700 26px B612, system-ui'; c.fillText(d.text, 14, 31); c.textAlign = 'right'; c.font = '700 18px B612, system-ui'; c.fillText('NASA', 242, 29); c.textAlign = 'left'; c.font = '500 20px B612, system-ui'; [['O2', o2], ['PWR', d.power]].forEach(([l, v], i) => { c.fillStyle = '#9db4dc'; c.fillText(l, 14, 76 + i * 32); c.fillStyle = '#16233f'; c.fillRect(74, 61 + i * 32, 168, 17); c.fillStyle = v > .25 ? '#7f9bd0' : '#ff5a3a'; c.fillRect(74, 61 + i * 32, 168 * clamp(v, 0, 1), 17); }); const h = ((180 - P.yaw * 57.2958) % 360 + 360) % 360; c.fillStyle = '#e2b457'; c.fillText(`HDG ${String(Math.round(h)).padStart(3, '0')}`, 14, 146); P.wristTex.needsUpdate = true; }

  // ---------- main update
  const dbg = { clip: G.params.get('anim'), t: G.params.has('t') ? +G.params.get('t') : null, clock: 0 };
  P.debug = dbg; P.useProcedural = true; let prevVel = new V3(), prevYaw = 0;
  P.animate = dt => {
    vi = qi_ = 0;
    if (dt <= 0) { object.position.copy(P.seated ? _zero : P.pos); return; }
    if (dbg.clip && clips[dbg.clip]) { // frozen inspection mode
      dbg.clock += dt; clips[dbg.clip].sample(dbg.t ?? dbg.clock, pose); rig.write(pose); object.position.copy(P.pos); object.rotation.y = P.yaw; rig.fk(pose); object.updateMatrixWorld(true); fxUpdate(dt); return;
    }
    v1.copy(P.vel).sub(prevVel).divideScalar(dt); v1.y = 0; if (v1.length() > 30) v1.set(0, 0, 0); P.accel.lerp(v1, 1 - Math.exp(-9 * dt)); prevVel.copy(P.vel);
    let tr = wrapPi(P.yaw - prevYaw) / dt; { // the body comes round a little after the heading, without a jolt at either end
      if (P.seated || Math.abs(tr) > 20) vis.x = vis.v = tr = 0; else { const w = 13, n = Math.ceil(dt / .012), h = dt / n; vis.x -= tr * dt; for (let i = 0; i < n; i++) { vis.v += (-w * w * vis.x - 2 * w * vis.v) * h; vis.x += vis.v * h; } } const m = lerp(.55, .32, sstep(.5, 2.5, P.speed)); vis.lag = m * Math.tanh(vis.x / m); vis.yaw = wrapPi(P.yaw + vis.lag); }
    prevYaw = P.yaw; P.turnRate = damp(P.turnRate, Math.abs(tr) > 20 ? 0 : tr, 12, dt); P.vertical = damp(P.vertical, P.grounded ? 0 : P.vel.y, 8, dt);
    const work = clamp((P.speed / 4.8) ** 2 * .8 + Math.max(0, P.slopeDir) * P.speed * .35 + (P.busy && /drill|hammer|push|climb/.test(P.action || '') ? .55 : 0) + (P.load ? .15 : 0), 0, 1); P.exertion = damp(P.exertion, work, work > P.exertion ? .09 : .045, dt);
    if (P.busyUntil > 0) P.busyUntil -= dt;
    if (!P.grounded && wasUp === false && P.vel.y > 1) { hop.x = -.02; hop.v = -P.vel.y; } wasUp = !P.grounded; spring(hop, 0, 3.2, 1, dt); // the push-off takes a moment: the body leaves the ground without a jerk
    // base layer
    attend(dt); sampleGround(dt); copyPose(pose, loco);
    if (air) { airT += dt; const as = airStart; if (as && airT < as.dur) { as.sample(airT, pose); const u = sstep(as.dur - .28, as.dur, airT); if (u > 0) { air.sample(airT, tmp); mixPose(pose, tmp, u); } } else air.sample(airT, pose);
      if (P.vel.y < 0) { const hgt = P.pos.y - P.groundAt(P.pos.x + P.vel.x * .2, P.pos.z + P.vel.z * .2, P.pos.y), ttg = (P.vel.y + Math.sqrt(P.vel.y * P.vel.y + 2 * 3.71 * Math.max(0, hgt))) / 3.71, w = .85 * (1 - sstep(.08, .42, ttg)); if (w > .01) { clips.land.sample(0, tmp); mixPose(pose, tmp, w); } } } // legs reach for the ground
    else if (landClip) { landT += dt; const run = sstep(1.2, 2.6, P.speed), D = landClip.dur * lerp(1, .55, run); landClip.sample(landT * lerp(1, 1.5, run), tmp); const w = landK * (1 - sstep(D * .45, D, landT)) * lerp(1, .55, run); mixPose(pose, tmp, w); if (landT > D) landClip = null; }
    // action layer
    if (actOpt) {
      const o = actOpt, c = actClip, prev = actT; actT += dt * o.rate; o.age += dt; actW = o.fadeIn < .01 ? 1 : Math.min(1, actW + dt / o.fadeIn);
      for (const e of c.events) { const lo = o.loop ? prev % c.dur : prev, hi = o.loop ? actT % c.dur : actT; if (lo <= hi ? (e.t > lo && e.t <= hi) || (prev === 0 && e.t === 0) : e.t > lo || e.t <= hi) { o.onEvent?.(e.name, e); G.events.emit('anim', { action: o.name, event: e.name }); if (/^step/.test(e.name)) footstep(e.name.endsWith('L') ? 'L' : 'R', .4); } if (actOpt !== o) break; }
      if (actOpt === o) { c.sample(o.loop && !c.loop ? actT % c.dur : actT, act); if (!o.loop && actT >= c.dur - (o.hold ? 0 : o.fadeOut * .8) && !o.done) { o.done = true; if (!o.hold) { lastFade = fadeFor(o); finish(true); } else o.onDone?.(true), o.onDone = null; } else if (o.age >= o.until && !o.done) { lastFade = fadeFor(o); finish(true); } }
      actMask = o.layer === 'full' ? null : o.layer === 'arms' ? maskArms : maskUpper;
    } else if (actW > 0) { actW = Math.max(0, actW - dt / lastFade); actT += dt; if (actClip) actClip.sample(actClip.loop ? actT : Math.min(actT, actClip.dur), act); if (actW === 0) actClip = null; }
    if (actW > 0 && actClip) mixPose(pose, act, sstep(0, 1, actW), actMask);
    inert.apply(pose, dt);
    tilt = actW > 0 && actClip?.x.tilt ? curve(actClip.x.tilt, actT) * actW : 0; // lying poses follow the slope of the ground
    if (P.useProcedural) body(dt); else rig.fk(pose);
    footIK(dt); handIK(dt); rig.write(pose); dynamics(dt);
    if (!P.seated) { object.position.copy(P.pos); object.position.y += hop.x; object.rotation.set(0, P.yaw, 0); if (tilt > .001) { P.groundAt(P.pos.x, P.pos.z, P.pos.y, .45, _gs); object.quaternion.premultiply(qT2.identity().slerp(qT.setFromUnitVectors(UP, _gs.n), tilt)); } } else { object.getWorldPosition(P.pos); const e = object.matrixWorld.elements; P.yaw = prevYaw = Math.atan2(e[8], e[10]); }
    object.updateMatrixWorld(true); fxUpdate(dt);
    P.state = P.dead ? 'dead' : P.seated ? 'seated' : !P.grounded ? (P.vel.y > 0 ? 'jump' : 'fall') : P.busy ? 'action' : landClip && landT < .25 ? 'land' : P.speed < .12 ? (P.crouch ? 'crouch' : 'idle') : P.speed < (FWD[0].v + FWD[1].v) / 2 ? 'walk' : P.speed < (FWD[1].v + FWD[2].v) / 2 ? 'lope' : 'sprint';
  };
  let actMask = null, wasUp = null; const hop = spr(); const _zero = new V3();
  function fxUpdate(dt) { const cd2 = G.camera.position.distanceToSquared(P.pos); setLod(G.quality === 'low' || cd2 > (farLod ? 121 : 156)); lampI = damp(lampI, P.lamps ? 1 : 0, 14, dt); spot.intensity = lampI * P.lampPower; for (const m of lampMats) if (m.emissive) { m.emissive.setHex(0xfff1dc); m.emissiveIntensity = lampI * 6; } footY.value = P.pos.y; statusLights(); drawWrist(dt); }
  P.update = dt => { if (!G.controller) P.animate(dt); };
  P.pose = pose; P.feet = feet;

  G.colliders ??= []; G.floors ??= [];
  const x = +(G.params.get('x') ?? 3), z = +(G.params.get('z') ?? 14), yaw = +(G.params.get('yaw') ?? 0) * (Math.abs(+(G.params.get('yaw') ?? 0)) > 6.3 ? Math.PI / 180 : 1);
  P.teleport(x, null, z, yaw); prevYaw = yaw;
  return P;
}

function findRoot(m) { let r = null, h = null; m.traverse(o => { if (o.name === 'root' && !o.isMesh) r ??= o; if (san(o.name) === 'DEF-hips') h ??= o; }); return r ?? h?.parent ?? null; }

function measureBack(model, rig, fb) { // rearmost suit surface between waist and shoulders, in rest model space
  if (fb) return -0.44; let zmin = -0.2; const v = new V3(); model.updateMatrixWorld(true); const inv = model.matrixWorld.clone().invert();
  model.traverse(o => { if (!o.isMesh) return; const a = o.geometry.attributes.position; const m = inv.clone().multiply(o.matrixWorld); for (let i = 0; i < a.count; i += 7) { v.fromBufferAttribute(a, i).applyMatrix4(m); if (v.y > 1.05 && v.y < 1.6 && Math.abs(v.x) < .16) zmin = Math.min(zmin, v.z); } });
  return clamp(zmin, -0.75, -0.2);
}

// Stand-in suit: rigid capsules on the rig, bulky enough to judge the animation before the real suit exists
function fallbackSuit(scene) {
  const g = scene; g.updateMatrixWorld(true); const W = new THREE.MeshStandardMaterial({ color: 0xe6e3da, roughness: .8, name: 'suit_white' }), D = new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: .6, name: 'suit_dark' }), T = new THREE.MeshStandardMaterial({ color: 0x99202c, roughness: .7, name: 'suit_red' }), V = new THREE.MeshPhysicalMaterial({ color: 0x3a2410, metalness: .9, roughness: .08, name: 'visor' });
  const bone = n => { let r = null; g.traverse(o => { if (san(o.name) === san(n)) r ??= o; }); return r; };
  const cap = (n, r, len, m, y = 0, off = [0, 0]) => { const b = bone(n); if (!b) return; const k = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(.01, len), 6, 16), m); k.position.set(off[0], y + len / 2, off[1]); b.add(k); return k; };
  const world = (n, geo, m, p, s) => { const b = bone(n), k = new THREE.Mesh(geo, m); k.position.set(...p); if (s) k.scale.set(...s); g.add(k); g.updateMatrixWorld(true); b.attach(k); };
  for (const s of ['L', 'R']) {
    const q = s === 'L' ? 1 : -1;
    cap('DEF-upper_arm.' + s, .085, .2, W, .03); cap('DEF-forearm.' + s, .078, .17, W, .05); cap('DEF-hand.' + s, .052, .06, D, .03);
    cap('DEF-forearm.' + s, .088, .02, T, .2); cap('DEF-thigh.' + s, .115, .27, W, .06); cap('DEF-shin.' + s, .1, .26, W, .05); cap('DEF-shin.' + s, .112, .03, T, .02);
    world('DEF-foot.' + s, new THREE.BoxGeometry(.14, .13, .2), D, [.089 * q, .067, -.03]); world('DEF-toe.' + s, new THREE.BoxGeometry(.145, .09, .1), D, [.089 * q, .046, .15]);
    world('DEF-shoulder.' + s, new THREE.SphereGeometry(.12, 20, 14), T, [.2 * q, 1.44, -.05]);
  }
  world('DEF-hips', new THREE.SphereGeometry(.2, 24, 16), W, [0, .95, -.01], [1, .75, .85]); world('DEF-spine.001', new THREE.SphereGeometry(.2, 24, 16), W, [0, 1.12, -.01], [1, .7, .85]);
  world('DEF-spine.003', new THREE.CapsuleGeometry(.2, .16, 8, 24), W, [0, 1.32, 0], [1, 1, .85]); world('DEF-spine.003', new THREE.BoxGeometry(.4, .62, .2), D, [0, 1.3, -.28]); world('DEF-spine.003', new THREE.TorusGeometry(.14, .03, 10, 28), T, [0, 1(a.lean ? .555 : .53), 0]);
  world('DEF-spine.003', new THREE.BoxGeometry(.2, .12, .08), D, [0, 1.3, .18]);
  world('DEF-head', new THREE.SphereGeometry(.185, 32, 24), W, [0, 1.71, 0]); world('DEF-head', new THREE.SphereGeometry(.165, 32, 24), V, [0, 1.71, .04]);
  return g;
}
