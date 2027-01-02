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
  brush:   { stand: .56, reach: 1, tool: 'brush', build: H => strokes(H, .62), stroke: (u, n, o) => { o[0] = Math.sin(u * n * Math.PI) * .30; o[1] = .09 * u; } },   // side to side, working up the slope
  patch:   { stand: .54, reach: 1, tool: 'patch_roll', build: H => strokes(H, .58), stroke: (u, n, o) => { const a = u * n * Math.PI; o[0] = Math.sin(a) * .085; o[1] = Math.cos(a) * .085; } },   // pressed on, then rubbed down round the edge
  glove:   { face: 0, go: 0, tool: 'patch_roll', fade: [.35, .5], build: H => { const k = H / 1.8; return { seg: [['wrist_check', 0, 1.8, H], ['wrist_check', 1.8, 2.5, .6]], tc: H, ev: [[1.22 * k, 'press'], [H, 'press']] }; } },
  pickup:  { stand: .36, ground: 1, build: H => { const T = Math.max(H, .95); return { seg: [['pickup_ground', .1, 1.32, T], ['pickup_ground', 1.32, 3.05, 1.45]], tc: T, ev: [[T, 'grab']], stow: 1 }; } },
  gather:  { stand: .40, ground: 1, build: H => { const n = Math.max(1, Math.round((H - 1.0) / 1.05)), k = (H - 1.0) / (n * 1.05) || 1, seg = [['pickup_ground', .1, 1.32, 1.0]], ev = [[1.0, 'grab']]; let t = 1.0; for (let i = 0; i < n; i++) { seg.push(['pickup_ground', 1.32, 1.78, .5 * k], ['pickup_ground', .92, 1.32, .55 * k, .2]); t += 1.05 * k; ev.push([t, 'grab']); } seg.push(['pickup_ground', 1.32, 3.05, 1.45]); return { seg, tc: t, ev }; } },
  load:    { stand: .62, reach: 1, build: H => { const k = H / 2.4; return { seg: [['pickup_ground', .1, 1.32, 1.0 * k], ['pickup_ground', 1.32, 2.2, .75 * k], ['shove', 0, .6, .65 * k, .5 * k], ['shove', .6, .7, .15], ['idle', 0, 1, .7, .6]], on: [H - .22, H + .12], tc: H, ev: [[1.0 * k, 'grab'], [H, 'place']] }; } },
  heave:   { stand: .42, ground: 1, build: H => { const k = H / 2.4; return { seg: [['pickup_ground', .1, 1.32, 1.0 * k], ['pickup_ground', 1.32, 2.2, 1.0 * k], ['shove', 0, .3, .4 * k, .32 * k], ['shove', .3, .5, .25], ['idle', 0, 1, .8, .7]], tc: H, ev: [[1.0 * k, 'grab'], [H, 'throw']], turn: [1.05 * k, H] }; } },
  raise:   { stand: .36, build: H => { const k = H / 2.6; return { seg: [['pickup_ground', .1, 1.32, .95 * k], ['pickup_ground', 1.32, 1.9, .55 * k], ['push', 0, 1.1, 1.1 * k, .45 * k], ['push', 1.1, 1.3, .15], ['idle', 0, 1, .8, .6]], tc: H, ev: [[.95 * k, 'lift']], walk: [[.98 * k, 1.55 * k, -.95], [1.75 * k, H, .7]] }; } },
  kneel:   { stand: .50, ground: 1, fade: [.6, .6], build: H => beats('kneel_work', .4, .8, H, .65) },
  tend:    { stand: .50, fade: [.45, .5], build: H => beats('tend', 3.05, 5.2, H, .8) },                                          // a tray at waist height: dig, dig, set the plant
  scoop:   { stand: .50, go: 0, tool: 'scoop', fade: [.6, .6], build: H => { const n = Math.max(1, Math.round((H - .2) / 1.5)), T = (H - .2) / n, seg = [['dig', 0, .1, .2]], ev = []; for (let i = 0; i < n; i++) { seg.push(['dig', .1, 1.75, T, i ? .25 : 0]); ev.push([.2 + i * T + .35 / 1.65 * T, 'dig'], [.2 + i * T + 1.05 / 1.65 * T, 'dig']); } seg.push(['dig', 1.75, 2.2, .6]); return { seg, tc: H, ev }; } },
  drill:   { stand: .60, go: 0, tool: 'drill', fade: [.5, .55], build: H => ({ ...beats('kneel_drill', 2.05, .8, H, .6), ev: [[.45, 'bite'], [H, 'clear']] }) },
  stake:   { stand: .57, ground: 1, tool: 'hammer', fade: [.5, .6], build: H => beats('kneel_hammer', .8, 1.5, H, .75) },             // down on one knee, two honest blows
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
  const SRC = { dig, bench: graft('kneel_work', 'idle'), tend: graft('plant', 'idle'), kneel_hammer: graft('hammer', 'kneel_work', { wrist: .75 }), kneel_drill: graft('drill', 'kneel_work'), rope: graft('climb_ledge', 'idle'), shove: still('push', .1, 0, 1), sway: still('interact', .95, .10, 1.3) };
  const src = n => SRC[n] ?? C[n];

  function stitch(name, b) {
    const S = []; let t = 0; for (const [n, a, z, T, x] of b.seg) { const s = src(n); if (!s) return null; S.push({ s, a, r: (z - a) / T, t0: t, t1: t + T, x: x || 0 }); t += T; }
    const dur = t, at = u => { let i = 0; while (i < S.length - 1 && u >= S[i].t1) i++; return i; }, loc = (g, u) => { const q = g.a + (u - g.t0) * g.r; return g.s.loop ? q : Math.min(q, g.s.dur); };
    let events = (b.ev ?? []).map(([t, name]) => ({ t, name })); if (b.own) { const g = S[0]; for (const e of g.s.events) for (let k = e.t; k <= g.a + (g.t1 - g.t0) * g.r + 1e-3; k += g.s.dur) events.push({ t: Math.max(0, (k - g.a) / g.r), name: e.name }); events.sort((p, q) => p.t - q.t); }
    if (b.walk) for (const g of S) if (g.s === C.push) for (const e of C.push.events) for (let k = e.t; k < g.a + (g.t1 - g.t0) * g.r; k += C.push.dur) if (k >= g.a) events.push({ t: g.t0 + (k - g.a) / g.r, name: e.name });
    return { name, dur, loop: false, speed: 0, events, contacts: [1], x: b.on ? { reach: [[0, 0], [Math.max(.01, b.on[0] * .45, b.on[0] - .6), 0], [b.on[0], 1], [b.on[1], 1], [b.on[1] + .4, 0]] } : {}, __proto__: Object.getPrototypeOf(C.idle),
      sample(u, out) { u = clamp(u, 0, dur); const i = at(u), g = S[i]; g.s.sample(loc(g, u), out); if (i && u < g.t0 + g.x) { const p = S[i - 1]; p.s.sample(loc(p, u), scratch); mixPose(out, scratch, 1 - sst((u - g.t0) / g.x)); } return out; },
      contact(f, p) { const u = clamp(p * dur, 0, dur), g = S[at(u)]; if (!g.s.contacts?.length) return 1; if (g.s === C.pickup_ground) return 1; return g.s.contact(f, (loc(g, u) / g.s.dur) % 1); } };
  }

  const T = { RECIPES };
  T.recipe = (name, hold) => { if (!name) return null; if (name === 'interact') name = hold > .75 ? 'operate' : 'press'; const k = RECIPES[name] ? name : ALIAS[name]; return k ? { name: k, ...RECIPES[k] } : null; };
  /** a clip for this recipe that reaches its last touch `H` seconds from now. Registered under P.clips so the player can run it by name. */
  T.plan = (r, H) => { const b = r.build(H), clip = stitch('task_' + r.name, b); if (!clip) return null; C[clip.name] = clip; return { ...b, clip, name: clip.name }; };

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
