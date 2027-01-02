// The surface species. Nothing here exists until the first knock. See docs/DESIGN.md and lore.js (SPECIES, SIGNALS).
// life_kit.js: materials. life_lanterns.js, life_threads.js, life_skimmers.js: shape and behaviour of each.
import * as THREE from 'three';
import { shared, damp, aimLamps, blowWind } from './life_kit.js';
import { createLanterns } from './life_lanterns.js';
import { createThreads } from './life_threads.js';
import { createSkimmers } from './life_skimmers.js';
import { SIGNALS } from './lore.js';

export async function createLife(G) {
  const T = G.terrain, group = new THREE.Group(); group.name = 'life'; G.scene.add(group);
  const Q = { low: 0, medium: 1, high: 2, ultra: 3 }[G.quality] ?? 1, sig = id => SIGNALS.find(s => s.id === id);
  const groundY = (x, z) => T.height(x, z), craterY = (x, z) => G.sites?.splinterHeight?.(x, z) ?? T.height(x, z); // the crater is switched on later, so ask for its shape directly
  const at = (id, o) => { const s = sig(id); return { id, x: s.x, z: s.z, ...o }; };
  const lanterns = createLanterns(G, group, Q, groundY, [
    at('lanterns_0', { n: 32, r: 6.5 }), at('lanterns_1', { n: 26, r: 6 }), at('lanterns_2', { n: 24, r: 6, slope: .5, shift: 9 }),
    ...[[74, -52, 1], [-28, 96, 2], [104, 46, 1], [-118, 22, 3], [32, -128, 1], [66, 118, 1]].map(([x, z, n]) => ({ id: 'lone', lone: 1, x, z, n, r: n > 1 ? 1.3 : .2, shift: 7 })),
  ]);
  const threads = createThreads(G, group, Q, craterY, sig('splinter')), skimmers = createSkimmers(G, group, Q, groundY, sig('skimmers_0'));

  // one or two real lights, always in the scene so no shader is ever rebuilt; they drift to where the glow is
  const lights = Array.from({ length: Q > 1 ? 2 : 1 }, (_, i) => { const l = new THREE.PointLight(0x5cffd8, 0, 8.5, 1.7); l.name = 'lifeLight' + i; l.castShadow = false; G.scene.add(l); return { l, want: new THREE.Vector3(), power: 0, k: 0 }; });
  const COL = { lantern: new THREE.Color(.13, .74, 1), thread: new THREE.Color(.55, .95, .80) }, v = new THREE.Vector3(), none = new THREE.Vector3();

  const alive = () => !!G.missions?.reached?.('knock'), has = id => !!G.missions?.state?.life?.includes?.(id), sent = {}; let on = false, t = 0;
  const record = (id, pos) => { if (has(id) || sent[id] > 0) return; sent[id] = 20; G.events.emit('specimen', { id, pos: { x: pos.x, y: pos.y, z: pos.z } }); };
  const sync = () => { const a = alive() && !G.hollow?.active; if (a !== on) { on = a; if (!a) lanterns.reset(); } };
  for (const e of ['missionsReset', 'restored', 'story']) G.events.on(e, () => { if (e !== 'story') for (const k in sent) sent[k] = 0; sync(); });
  G.events.on('listen', e => { const p = e?.pos ?? G.player?.pos; if (!p || !on) return; lanterns.listen(p); threads.listen(p); skimmers.listen(p); });

  const it = { id: 'life_thread', pos: threads.pos, radius: 1.9, hold: 2.2, anim: 'kneel_work', label: () => (has('thread') || sent.thread > 0 ? '' : 'Look closely'), enabled: () => on && !has('thread') && !(sent.thread > 0), onUse: () => { G.audio?.play?.('thread', { pos: threads.pos }); record('thread', threads.pos); } };
  (G.interactables ??= []).push(it);

  const api = {
    group, lanterns, threads, skimmers, lights, get active() { return on; },
    /** closest member of a species: {x, y, z, d} or null */
    nearest(id, pos = G.player?.pos) { if (!pos) return null; return id === 'lantern' ? lanterns.nearest(pos) : id === 'thread' ? threads.nearest(pos) : id === 'skimmer' ? skimmers.nearest(pos) : null; },
    update(dt) {
      if ((t -= dt) < 0 || dt === 0) { t = .5; sync(); } for (const k in sent) if (sent[k] > 0) sent[k] -= dt;
      const P = G.player; if (!P) return; shared.uT.value += dt; const u = shared.uT.value, H = G.post?.size?.[1] || G.renderer.domElement.height || 720; shared.uPx.value = 2 * Math.tan(G.camera.fov * .00872665) / H;
      { const e = G.env, k = e?.skyColor ? 1 : 0, sun = Math.max(0, G.sun?.dir?.y ?? 0), c = e?.sunColor, f = (a, s, m) => Math.max(.0012, ((k ? a : .01) * (1 + 2.2 * (e?.night ?? 0)) + (c ? s : 0) * sun * .32) * m); shared.uAmb.value.set(f(e?.skyColor?.r, c?.r, .20), f(e?.skyColor?.g, c?.g, .20), f(e?.skyColor?.b, c?.b, .20)); if (c) shared.uSunE.value.copy(c); } // what the ground roughly radiates
      aimLamps(G); blowWind(G, dt); lanterns.update(dt, on, P); threads.update(dt, on, P); skimmers.update(dt, on, P, u); if (dt <= 0) return;
      if (lanterns.progress >= lanterns.L.time) record('lantern', lanterns.nearest(P.pos));
      if (skimmers.progress >= skimmers.K.hold) record('skimmer', skimmers.nearest(P.pos));
      const night = THREE.MathUtils.clamp(.25 - (G.sun?.elevation ?? .5) * 3, 0, 1), fx = P.pos.x + Math.sin(P.yaw) * 1.5, fz = P.pos.z + Math.cos(P.yaw) * 1.5;
      lights.forEach((s, i) => {
        let p = on && night > 0 ? lanterns.spot(fx, fz, v, i ? lights[0].want : null) * .009 : 0, c = COL.lantern; if (p < .0015 && !i) { const q = on ? threads.spot(fx, fz, v) * .003 : 0; if (q > p) { p = q; c = COL.thread; } }
        if (p > 0 && s.want.distanceToSquared(v) > 16 && s.k > .03) p = 0; else if (p > 0) { if (s.k <= .03) { s.want.copy(v); s.l.position.copy(v); s.l.color.copy(c); } else s.want.copy(v); }
        s.power = Math.min(p, .13) * night; s.k = damp(s.k, s.power > 0 ? 1 : 0, s.power > 0 ? 2.2 : 6, dt); s.l.position.lerp(s.want, 1 - Math.exp(-2.5 * dt)); s.l.intensity = damp(s.l.intensity, s.power * s.k, 5, dt); if (s.l.intensity < 1e-4) s.l.intensity = 0;
      });
    },
  };
  return api;
}
