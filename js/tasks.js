// What Rodney's body does for each job: which clips, in what order, at what pace, with which tool, and what the job looks and sounds like at each touch.
// An interactable names a recipe in `anim` (a raw clip name still works). controller.js walks up, asks for a plan that fits the hold, and plays it.
// A plan is one clip stitched from pieces of the baked ones, so a gesture is never cut, restarted or looped through standing.
import * as THREE from 'three';
import { mixPose, qmulTo } from './animator.js';

const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, TAU = Math.PI * 2, sst = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };

// seg: [source, from, to, seconds, crossfade]. tc: when the job is done. stand: how far the boots stop from the thing. h: override of the contact height.
// reach 1: the right glove is led onto the thing. y: -1 ground work, 0 standing.
export const RECIPES = {
  press:   { stand: .60, reach: 1, build: H => { const T = clamp(H, .45, .7); return { seg: [['interact', .2, .8, T], ['interact', 1.28, 2.3, .8, .12]], on: [T - .12, T + .06], tc: T, ev: [[T, 'press']] }; } },
  knock:   { stand: .58, reach: 1, build: H => { const T = Math.max(H, .65); return { seg: [['interact', .25, 1.28, T], ['interact', 1.28, 2.3, .85]], on: [T * .45, T + .05], tc: T }; } },
  touch:   { stand: .60, reach: 1, build: H => { const T = Math.max(H, .6); return { seg: [['interact', .2, .8, T], ['interact', .8, .98, .7], ['interact', 1.45, 2.3, .85, .2]], on: [T - .1, T + .75], tc: T }; } },
  operate: { stand: .50, fade: [.45, .45], build: H => beats('bench', .4, .8, H, .55) },                                         // two hands on a fitting, standing
  draw:    { stand: .50, reach: 2, wide: .12, fade: [.45, .45], build: H => ({ ...beats('bench', .4, .8, H, .6), on: [.5, H + .05] }) },   // a hand on each side of a thing that has to come out of its seat
  rap:     { stand: .56, reach: 1, fade: [.3, .45], build: H => { const T = Math.max(H, .65); return { seg: [['crouch_idle', 0, T + .9, T + .9]], on: [T * .5, T + .15], tc: T }; } },   // down to something knee high
  beckon:  { go: 0, fade: [.2, .4], build: H => { const T = Math.max(H, .45); return { seg: [['wave', .1, .75, T], ['wave', .75, 2.1, 1.1], ['wave', 2.6, 3.4, .6, .2]], tc: T }; } },   // he has wheels and may be leaving: call, do not touch
  brush:   { stand: .56, reach: 1, tool: 'brush', build: H => strokes(H, .62), stroke: (u, n, o) => { o[0] = Math.sin(u * n * Math.PI) * .30; o[1] = .09 * u; } },   // side to side, working up the slope
  patch:   { stand: .54, reach: 1, tool: 'patch_roll', build: H => strokes(H, .58), stroke: (u, n, o) => { const a = u * n * Math.PI; o[0] = Math.sin(a) * .085; o[1] = Math.cos(a) * .085; } },   // pressed on, then rubbed down round the edge
  glove:   { face: 0, go: 0, tool: 'patch_roll', fade: [.35, .5], build: H => { const k = H / 1.8; return { seg: [['wrist_check', 0, 1.8, H], ['wrist_check', 1.8, 2.5, .6]], tc: H, ev: [[1.22 * k, 'press'], [H, 'press']] }; } },
  pickup:  { stand: .34, ground: 1, reach: 1, build: H => { const T = Math.max(H, .95); return { on: [T - .04, T + .06], seg: [['pickup_ground', .1, 1.32, T], ['pickup_ground', 1.32, 3.05, 1.45]], tc: T, ev: [[T, 'grab']], stow: 1 }; } },
  gather:  { stand: .44, ground: 1, reach: 1, build: H => { const n = Math.max(1, Math.round((H - 1.0) / 1.05)), k = (H - 1.0) / (n * 1.05) || 1, seg = [['pickup_ground', .1, 1.32, 1.0]], ev = [[1.0, 'grab']]; let t = 1.0; for (let i = 0; i < n; i++) { seg.push(['pickup_ground', 1.32, 1.78, .5 * k], ['pickup_ground', .92, 1.32, .55 * k, .2]); t += 1.05 * k; ev.push([t, 'grab']); } seg.push(['pickup_ground', 1.32, 3.05, 1.45]); return { seg, tc: t, ev, peak: ['grab', .5, .07, .36], rF: 3 }; } },
  load:    { stand: .62, reach: 1, build: H => { const k = H / 2.4; return { seg: [['pickup_ground', .1, 1.32, 1.0 * k], ['pickup_ground', 1.32, 2.2, .75 * k], ['shove', 0, .6, .65 * k, .5 * k], ['shove', .6, .7, .15], ['idle', 0, 1, .7, .6]], on: [H - .22, H + .12], tc: H, ev: [[1.0 * k, 'grab'], [H, 'place']] }; } },
  heave:   { stand: .64, ground: 1, reach: 2, build: H => { const k = H / 2.4; return { on: [1.0 * k - .12, H + .04], rF: 3.2, seg: [['pickup_ground', .1, 1.32, 1.0 * k], ['pickup_ground', 1.32, 2.2, 1.0 * k], ['shove', 0, .3, .4 * k, .32 * k], ['shove', .3, .5, .25], ['idle', 0, 1, .8, .7]], tc: H, ev: [[1.0 * k, 'grab'], [H, 'throw']], turn: [1.05 * k, H] }; } },
  raise:   { stand: .5, reach: 2, build: H => { const D = Math.max(H, 2.6); return { seg: [['lift', 0, 1.95, 1.95], ['push', 0, .5, D - 1.95, .4], ['push', .5, .62, .2], ['idle', 0, 1, .85, .65]], on: [.58, D + .06], rF: 3.2, tc: D, show: .74, ev: [[.74, 'lift']] }; } }, // both hands on one edge from the ground until it is home
  kneel:   { stand: .50, ground: 1, fade: [.6, .6], build: H => beats('kneel_work', .4, .8, H, .65) },
  tend:    { stand: .50, fade: [.45, .5], build: H => beats('tend', 3.05, 5.2, H, .8) },                                          // a tray at waist height: dig, dig, set the plant
  scoop:   { stand: .50, go: 0, tool: 'scoop', fade: [.6, .6], build: H => { const n = Math.max(1, Math.round((H - .2) / 1.5)), T = (H - .2) / n, seg = [['dig', 0, .1, .2]], ev = []; for (let i = 0; i < n; i++) { seg.push(['dig', .1, 1.75, T, i ? .25 : 0]); ev.push([.2 + i * T + .35 / 1.65 * T, 'dig'], [.2 + i * T + 1.05 / 1.65 * T, 'dig']); } seg.push(['dig', 1.75, 2.2, .6]); return { seg, tc: H, ev }; } },
  drill:   { stand: .60, go: 0, tool: 'drill', fade: [.5, .55], build: H => ({ ...beats('kneel_drill', 2.05, .8, H, .6), ev: [[.45, 'bite'], [H, 'clear']] }) },
  stake:   { stand: .60, ground: 1, reach: 1, tip: 1, tool: 'hammer', fade: [.5, .6], build: H => ({ ...beats('kneel_hammer', .8, 1.5, H, .75), peak: ['hit', .2, .1, .26], rF: 5 }) },             // down on one knee, two honest blows
  weld:    { stand: .58, tool: 'welder', fade: [.45, .45], build: H => { const k = H / 3.6; return { seg: [['weld', 0, 3.6, H], ['weld', 3.6, 4.3, .6]], tc: H, ev: [[.35 * k, 'arc'], [H, 'arc_off']] }; } },
  climb:   { face: 0, go: 0, fade: [.3, .4], build: H => ({ seg: [['rope', .1, 1.5, H], ['rope', 1.5, 1.7, .45]], tc: H, ev: [[H * .3, 'grab']] }) },
  inspect: { stand: .95, fade: [.6, .6], build: H => { const T = Math.max(H, .6); return { seg: [['crouch_idle', 0, T + 1.1, T + 1.1]], tc: T }; } },
};
RECIPES.look_up = { face: 1, go: 0, build: H => ({ seg: [['look_up', .1, 1.1, .8], ['look_up', 1.1, 2.9, 1.6], ['look_up', 2.9, 4.2, 1]], tc: Math.max(H, .8) }) };
const ALIAS = { kneel_work: 'kneel', plant: 'scoop', hammer: 'stake', push: 'raise', pickup_ground: 'pickup', pickup: 'pickup' };

// a source with its own beat (a click, a blow, a stroke of the drill): the pace is nudged so the job ends exactly on one
function beats(src, t0, every, H, tail) { // tail: how long it carries on past the last beat while the body gets up
  const k = Math.max(0, Math.round((H - t0) / every)), end = t0 + k * every, pace = end / H; return { seg: [[src, 0, end, H], [src, end, end + tail * pace, tail]], tc: H, own: 1 };
}
// the arm comes up, the glove is led over the surface an exact number of times, the arm goes down
function strokes(H, each) { const a = .5, n = Math.max(2, Math.round((H - a) / each)); return { seg: [['interact', .2, .8, a], ['sway', 0, H - a, H - a], ['interact', 1.45, 2.35, .8, .15]], on: [a * .85, H + .05], tc: H, rub: [a, H, n] }; }

export function createTasks(G, P) {
  const rig = P.rig, C = P.clips, scratch = rig.pose(), scr2 = rig.pose();
  const isUnder = (k, r) => { for (; k >= 0; k = rig.parent[k]) if (k === r) return true; return false; }, mask = n => { const r = rig.i(n), m = new Float32Array(rig.n); for (let k = 0; k < rig.n; k++) m[k] = isUnder(k, r) ? 1 : 0; m.hips = 0; return m; };
  const upper = mask('spine.001');
  // wrist: bends the working hand forward about the grip's own cross axis, so a blow comes down instead of along
  const hR = rig.i('hand.R'), tq = new Float32Array(4), qs = new Float32Array(4), ax = new THREE.Vector3(1, 0, 0).applyQuaternion(P.sockets?.handR?.quaternion ?? new THREE.Quaternion());
  const bend = (out, a) => { const k = Math.sin(a / 2), i = hR * 4; if (hR < 0) return; qs[0] = ax.x * k; qs[1] = ax.y * k; qs[2] = ax.z * k; qs[3] = Math.cos(a / 2); qmulTo(tq, 0, out.q, i, qs, 0); for (let e = 0; e < 4; e++) out.q[i + e] = tq[e]; };
  // upper half of one clip on the legs of another
  const graft = (top, legs, { legRate = 1, wrist = 0 } = {}) => { const a = C[top], b = C[legs]; if (!a || !b) return null; return { dur: a.dur, events: a.events, loop: a.loop, contacts: b.contacts, contact: (f, p) => b.contact(f, (p * a.dur * legRate / b.dur) % 1), sample(t, out) { b.sample(t * legRate, out); a.sample(t, scr2); mixPose(out, scr2, 1, upper); if (wrist) bend(out, wrist); } }; };
  const still = (n, t0, amp, per) => { const a = C[n]; return a && { dur: 99, events: [], contacts: a.contacts, contact: f => a.contact(f, t0 / a.dur), sample(t, out) { a.sample(t0 + amp * Math.sin(t / per * TAU), out); } }; }; // a pose that breathes
  const dig = C.plant && { ...C.plant, dur: C.plant.dur, events: C.plant.events, loop: true, contacts: C.plant.contacts, contact: (f, p) => C.plant.contact(f, p), sample(t, out) { C.plant.sample(t, out); bend(out, .42 * Math.cos((t - .45) / .7 * TAU)); } }; // the blade bites on the beat and comes back full
  const lift = C.pickup_ground && { dur: 99, events: [], contacts: [1], contact: () => 1, sample(t, out) { C.pickup_ground.sample(lerp(2.4, 1.32, sst((.98 - T.h) / .86)), out); } }; // bent just as far as what is in the hands is low
  const SRC = { dig, lift, bench: graft('kneel_work', 'idle'), tend: graft('plant', 'idle'), kneel_hammer: graft('hammer', 'kneel_work', { wrist: .75 }), kneel_drill: graft('drill', 'kneel_work'), rope: graft('climb_ledge', 'idle'), shove: still('push', .1, 0, 1), sway: still('interact', .95, .10, 1.3) };
  const src = n => SRC[n] ?? C[n];

  function stitch(name, b) {
    const S = []; let t = 0; for (const [n, a, z, T, x] of b.seg) { const s = src(n); if (!s) return null; S.push({ s, a, r: (z - a) / T, t0: t, t1: t + T, x: x || 0 }); t += T; }
    const dur = t, at = u => { let i = 0; while (i < S.length - 1 && u >= S[i].t1) i++; return i; }, loc = (g, u) => { const q = g.a + (u - g.t0) * g.r; return g.s.loop ? q : Math.min(q, g.s.dur); };
    let events = (b.ev ?? []).map(([t, name]) => ({ t, name })); if (b.own) { const g = S[0]; for (const e of g.s.events) for (let k = e.t; k <= g.a + (g.t1 - g.t0) * g.r + 1e-3; k += g.s.dur) events.push({ t: Math.max(0, (k - g.a) / g.r), name: e.name }); events.sort((p, q) => p.t - q.t); }
    if (b.walk) for (const g of S) if (g.s === C.push) for (const e of C.push.events) for (let k = e.t; k < g.a + (g.t1 - g.t0) * g.r; k += C.push.dur) if (k >= g.a) events.push({ t: g.t0 + (k - g.a) / g.r, name: e.name });
    return { name, dur, loop: false, speed: 0, events, contacts: [1], x: b.peak ? { reach: peaks(events, b.peak), reachF: b.rF } : b.on ? { reach: [[0, 0], [Math.max(.01, b.on[0] * .45, b.on[0] - .6), 0], [b.on[0], 1], [b.on[1], 1], [b.on[1] + .4, 0]], reachF: b.rF } : {}, __proto__: Object.getPrototypeOf(C.idle),
      sample(u, out) { u = clamp(u, 0, dur); const i = at(u), g = S[i]; g.s.sample(loc(g, u), out); if (i && u < g.t0 + g.x) { const p = S[i - 1]; p.s.sample(loc(p, u), scratch); mixPose(out, scratch, 1 - sst((u - g.t0) / g.x)); } return out; },
      contact(f, p) { const u = clamp(p * dur, 0, dur), g = S[at(u)]; if (!g.s.contacts?.length) return 1; if (g.s === C.pickup_ground) return 1; return g.s.contact(f, (loc(g, u) / g.s.dur) % 1); } };
  }

  const peaks = (ev, [n, a, h, z]) => { const r = [[0, 0]]; for (const e of ev) if (e.name === n) { const t0 = Math.max(r.at(-1)[0] + .01, e.t - a); r.push([t0, r.length > 1 && t0 > e.t - a ? .3 : 0], [Math.max(t0 + .02, e.t - .04), 1], [e.t + h, 1], [e.t + h + z, 0]); } return r; }; // the hand is led in for each touch and let go again between
  const T = { RECIPES, h: 1.1 };
  T.recipe = (name, hold) => { if (!name) return null; if (name === 'interact') name = hold > .75 ? 'operate' : 'press'; const k = RECIPES[name] ? name : ALIAS[name]; return k ? { name: k, ...RECIPES[k] } : null; };
  /** a clip for this recipe that reaches its last touch `H` seconds from now. Registered under P.clips so the player can run it by name. */
  T.plan = (r, H) => { const b = r.build(H), clip = stitch('task_' + r.name, b); if (!clip) return null; C[clip.name] = clip; return { ...b, clip, name: clip.name }; };

  // ---------------------------------------------------------------- a fallen solar panel: one edge is taken at the ground and kept in both hands until the frame stands
  // The boots keep half a metre outside that edge the whole way, so the panel can never pass through the legs. Which edge: every one is tried against the path the panel will take.
  const V3 = THREE.Vector3, UPS = new V3(0, 1.01, -1.9).normalize(), EDGE = [[new V3(0, 1.45, -.95), new V3(1, 0, 0), 1.35, UPS.clone().negate()], [new V3(0, .46, .97), new V3(1, 0, 0), 1.35, UPS], [new V3(1.8, .97, 0), UPS, .6, new V3(-1, 0, 0)], [new V3(-1.8, .97, 0), UPS, .6, new V3(1, 0, 0)]], MID = new V3(0, .97, 0), RISE = 1.85;
  const fr = { a: new V3(), d: new V3(), w: new V3() }, c0 = new V3(), g0 = new V3(), m0 = new THREE.Matrix4(), mesh = () => G.scene.getObjectByName('panels_solid') ?? null, ground = (x, z) => G.terrain?.height?.(x, z) ?? 0;
  const OFF = y => lerp(.68, .47, sst(y / .9)); // a bent body needs more room in front of it
  const frame = (e, m) => { fr.a.copy(e[0]).applyMatrix4(m); fr.d.copy(e[1]).transformDirection(m); fr.w.copy(e[3]).transformDirection(m); return fr; };
  const out = (e, m, o) => { o.copy(e[0]).applyMatrix4(m).sub(c0.copy(MID).applyMatrix4(m)).setY(0); return o.normalize(); };
  const hold = (f, s, gy, g) => { g.copy(f.a).addScaledVector(f.d, s); const low = gy + .1 - g.y; if (low > 0 && f.w.y > .05) g.addScaledVector(f.w, low / f.w.y); return g; }; // an edge sunk in the sand is taken where the panel meets it
  const slide = (e, f, s, x, z) => { const l = f.d.x * f.d.x + f.d.z * f.d.z; return l < .2 ? s : clamp(((x - f.a.x) * f.d.x + (z - f.a.z) * f.d.z) / l, -e[2], e[2]); };
  T.panelPlan = (i, ok) => {
    const im = mesh(); if (!im) return null; const A = new THREE.Matrix4(), p0 = new V3(), q0 = new THREE.Quaternion(), s1 = new V3(), p1 = new V3(ok.x, ground(ok.x, ok.z), ok.z), q1 = new THREE.Quaternion(); im.getMatrixAt(i, A); A.decompose(p0, q0, s1); const gy = ground(p0.x, p0.z), N = 50, path = [];
    for (let n = 0; n <= N + 5; n++) { const k = Math.min(1, n / N), t = k * k * (3 - 2 * k), p = new V3().lerpVectors(p0, p1, t); p.y += Math.sin(t * Math.PI) * .35; path.push(new THREE.Matrix4().compose(p, new THREE.Quaternion().slerpQuaternions(q0, q1, t), s1)); }
    const inv = path.map(m => m.clone().invert()), tp = new V3(), NRM = new V3(0, 1.9, 1.01).normalize(), toe = (n, x, z, y = .09) => { tp.set(x, gy + y, z).applyMatrix4(inv[n]).sub(MID); return Math.hypot(Math.max(0, Math.abs(tp.x) - 1.8), Math.max(0, Math.abs(tp.dot(UPS)) - 1.08), Math.max(0, Math.abs(tp.dot(NRM)) - .05)); };
    let best = null; const o = new V3(), o4 = new V3(), g = new V3(), dt = RISE / N;
    for (const e of EDGE) for (const q of [-1, -.5, 0, .5, 1]) {
      out(e, path[Math.round(N * .4)], o4); let s = q * e[2], f = frame(e, path[0]), x, z, vx = 0, vz = 0, far = 0, near = 9, hi = 0, kick = 9; hold(f, s, gy, g); const y0 = g.y - gy, at = { x: g.x, y: g.y, z: g.z }; x = g.x + o4.x * OFF(y0); z = g.z + o4.z * OFF(y0); const spot = { x, z };
      for (let n = 0; n < path.length; n++) { f = frame(e, path[n]); s = slide(e, f, s, x, z); hold(f, s, gy, g); far = Math.max(far, Math.hypot(g.x - x, g.z - z)); kick = Math.min(kick, toe(n, x - o4.x * .36, z - o4.z * .36), toe(n, x - o4.x * .28, z - o4.z * .28, .45)); /* boot and knee */ const nn = Math.min(path.length - 1, n + 7); f = frame(e, path[nn]); if (nn > N * .4) out(e, path[nn], o); else o.copy(o4); hold(f, s, gy, g); const F = OFF(g.y - gy); let ux = (g.x + o.x * F - x) * 9, uz = (g.z + o.z * F - z) * 9; const l = Math.hypot(ux, uz); if (l > 2.2) { ux *= 2.2 / l; uz *= 2.2 / l; } vx += (ux - vx) * .3; vz += (uz - vz) * .3; x += vx * dt; z += vz * dt; near = Math.min(near, (x - g.x) * o.x + (z - g.z) * o.z); hi = Math.max(hi, g.y - gy); }
      const cost = far + 2 * Math.max(0, .45 - near) + Math.max(0, hi - 1.5) + .25 * Math.max(0, y0 - .5) + 2 * Math.max(0, .02 - y0) + 4 * Math.max(0, .14 - kick); if (!best || cost < best.cost) best = { cost, e, s, s0: q * e[2], spot, at, o4: o4.clone(), gy, kick, r: 2.3, x: p0.x, y: at.y, z: p0.z, far, near };
    }
    best.path = path; return best; };
  const oN = new V3(), oF = new V3(), g1 = new V3();
  T.panelGrip = (i, L, k) => { // each frame of the job: where the gloves go, where the boots go, how far to bend
    const im = mesh(); if (!im || !L) return; im.getMatrixAt(i, m0); const e = L.e, f = frame(e, m0), u = (k.t - (k.shownAt ?? k.plan?.show ?? .74)) / RISE; if (k.s == null) { k.s = L.s0; k.flip = 0; } if (u > .4) out(e, m0, oN); else oN.copy(L.o4);
    const want = slide(e, f, k.s, P.pos.x, P.pos.z), lim = k.shown ? .05 : 0; k.s += clamp(want - k.s, -lim, lim); hold(f, k.s, L.gy, g0);
    const fx = -oN.x, fz = -oN.z, side = f.d.x * -fz + f.d.z * fx, flat = Math.hypot(f.d.x, f.d.z); if (!k.flip || Math.abs(side) > .35) k.flip = side < 0 ? -1 : 1; const w = k.flip * lerp(.13, .25, sst((flat - .3) / .5)); // right hand on the right
    k.R.copy(g0).addScaledVector(f.d, w); k.L.copy(g0).addScaledVector(f.d, -w); const y = g0.y - L.gy; T.h = lerp(1.1, y, sst(k.t / .66));
    { const n = Math.min(L.path.length - 1, Math.max(0, Math.round((u + .15) * 50))), pm = L.path[n]; hold(frame(e, pm), k.s, L.gy, g1); if (n > 20) out(e, pm, oF); else oF.copy(L.o4); } // the boots go where the edge is about to be
    const F = OFF(g1.y - L.gy), dx = g1.x + oF.x * F - P.pos.x, dz = g1.z + oF.z * F - P.pos.z, l = Math.hypot(dx, dz); k.yaw = Math.atan2(g0.x - P.pos.x, g0.z - P.pos.z); k.walk = u > -.1 && l > .035 ? { x: dx / l, z: dz / l, v: Math.min(2.3, l * 9) } : null; };
  T.panelGhost = ok => { for (const c of G.colliders) if (c.type === 'obb' && Math.abs(c.x - ok.x) < .02 && Math.abs(c.z - ok.z) < .02) c.hx = c.hz = .01; }; // while it moves it is in the hands, not in the way

  // ---------------------------------------------------------------- what the job throws up, on the beat of the gesture
  const em = {}, v = new THREE.Vector3(), d = new THREE.Vector3(), sfx = (n, o) => { try { G.audio?.play?.(n, o); } catch { /* optional */ } }, loop = (n, on, o) => { try { G.audio?.loop?.(n, on, o); } catch { /* optional */ } }, fx = (k, p, o) => { try { G.fx?.burst?.(k, p, o); } catch { /* optional */ } };
  const tip = (fwd, y) => v.set(P.pos.x + Math.sin(P.yaw) * fwd, 0, P.pos.z + Math.cos(P.yaw) * fwd).setY(y == null ? P.groundAt(v.x, v.z, P.pos.y) + .02 : P.pos.y + y);
  const hand = (len, down) => { const b = P.sockets?.handR; if (!b) return tip(.6, 1); b.getWorldPosition(v); v.x += Math.sin(P.yaw) * len; v.z += Math.cos(P.yaw) * len; v.y -= down; return v; };
  function emit(k, kind, o) { let e = em[k]; if (!e) { try { e = em[k] = G.fx?.emitter?.(kind, { ...o, pos: v }) ?? null; } catch { e = null; } } if (e) { e.on = true; e.pos.copy(v); } return e; }
  /** a touch: called with the recipe and the event name as the clip crosses it */
  T.touch = (task, name) => {
    const r = task.rec.name, p = P.pos, back = d.set(-Math.sin(P.yaw) * .5, 1, -Math.cos(P.yaw) * .5);
    if (r === 'drill') { if (name === 'bite') { tip(.62); emit('drill', 'drill', { dir: back, rate: .4, scale: .45 }); loop('drill', true, { pos: p, vol: .6 }); } if (name === 'clear') T.quiet(); }
    else if (r === 'weld') { if (name === 'arc') { hand(.24, .02); const e = emit('weld', 'sparks', { dir: back, rate: 1.1, scale: .6, count: 9 }); if (e) e.dir.copy(back); loop('weld', true, { pos: p, vol: .5 }); } if (name === 'arc_off') T.quiet(); }
    else if (r === 'scoop' && name === 'dig') { fx('drill', tip(.52), { scale: .55, dir: back }); sfx('plant', { pos: p, vol: .45 }); }
    else if (r === 'tend' && (name === 'dig' || name === 'pat')) sfx('plant', { pos: p, vol: .35 });
    else if (r === 'stake' && name === 'hit') { fx('step', tip(.57), { strength: .5 }); G.controller?.jolt?.(.22); }
    else if (r === 'operate' || r === 'kneel') { if (name === 'click') sfx('click', { pos: p, vol: .55 }); }
    else if (r === 'brush' && name === 'rub') { fx('sift', task.at, { scale: .55, dir: d.set(Math.sin(P.yaw), -.3, Math.cos(P.yaw)) }); if (task.rubs % 2) sfx('clean', { pos: p, vol: .7 }); }
    else if (r === 'patch' && name === 'rub') { if (task.rubs === 1) sfx('patch', { pos: p }); }
    else if (r === 'glove' && name === 'press') sfx('click', { pos: p, vol: .4 });
    else if ((r === 'pickup' || r === 'gather') && name === 'grab') sfx(r === 'gather' ? 'place' : 'pickup', { pos: p, vol: .5 });
  };
  T.follow = () => { if (em.weld?.on) { hand(.24, .02); em.weld.pos.copy(v); } };
  T.quiet = () => { for (const k in em) if (em[k]) em[k].on = false; loop('drill', false); loop('weld', false); };
  return T;
}
