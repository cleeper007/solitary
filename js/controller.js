// Input, movement physics, camera rig and interaction prompts. API documented in docs/NOTES-player.md
import * as THREE from 'three';
import { wrapPi } from './astronaut.js';
import { createTasks } from './tasks.js';

const V3 = THREE.Vector3, clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const GRAVITY = 3.71;
const ROOF = { hab: r => 4.62 - .049 * r * r, green: z => .7 + Math.sqrt(Math.max(0, 8.12 - z * z)), shop: z => 3.35 - Math.max(0, Math.abs(z) - 2.25) * 2.5, lock: x => 3.34, tube: z => 3.13 };
const RADIUS = 0.36, HEIGHT = 1.95, STEP = 0.42;

export async function createController(G) {
  const P = G.player, cam = G.camera, dom = G.renderer.domElement;
  const load = (k, d) => { try { const v = localStorage.getItem('solitary.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const input = { move: { x: 0, y: 0 }, look: { x: 0, y: 0 }, run: false, walk: false, jump: false, jumpHeld: false, crouch: false, interact: false, brake: 0, aim: false, source: 'kbm' };
  const C = { input, invertY: load('invertY', false), sensitivity: load('sensitivity', 1), shake: load('shake', 1), enabled: true, locked: false, mode: 'follow', yaw: 0, pitch: 0.12, shoulder: 1, zoom: 1, focus: null, prompt: null, speedScale: 1 };

  // ================================================================ input
  const keys = new Set(), pressed = new Set();
  const uiOpen = () => G.paused || G.ui?.isOpen?.() || C.uiOpen;
  const EMIT = { KeyF: 'wrist', KeyL: 'lamps', Tab: 'inventory', KeyI: 'inventory', KeyM: 'map', KeyR: 'rover', KeyP: 'photo', Escape: 'pause', KeyH: 'help', KeyJ: 'log', KeyN: 'notes', KeyQ: 'listen', KeyV: 'shoulder', KeyE: 'interact' };
  const isTyping = e => /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || '');
  addEventListener('keydown', e => {
    if (isTyping(e)) return; if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code) && !uiOpen()) e.preventDefault(); if (e.code === 'Tab') e.preventDefault();
    if (e.repeat) return; keys.add(e.code); pressed.add(e.code); input.source = 'kbm';
    const n = EMIT[e.code]; if (n) act(n);
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); drag = null; stick.id = null; stick.x = stick.y = 0; });
  function act(name) {
    G.events.emit('key:' + name);
    if (name === 'lamps') { if (!P.seated && P.enabled) P.setLamps(!P.lamps); }
    else if (name === 'shoulder') C.shoulder *= -1;
    else if (name === 'photo') photo(!C.photoOn);
    else if (name === 'wrist' && !P.busy && !P.seated && P.enabled && !uiOpen()) { if (P.action === 'wrist_check') P.stop(); else P.play('wrist_check'); }
  }
  C.act = act;

  let drag = null, asking = false;
  // Mouse look has two modes. Captured: a click hides the pointer and movement turns the camera without limit.
  // Free (before the first click, or wherever the browser refuses capture): moving the pointer turns the camera, and resting it near an edge keeps turning.
  const ptr = { x: 0, y: 0, in: false, armed: false }; C.pointer = ptr;
  const wantLock = () => { if (C.photoOn || C.locked || asking || !dom.requestPointerLock) return; asking = true; const done = () => { asking = false; }; try { const p = dom.requestPointerLock(); p?.then ? p.then(done, done) : setTimeout(done, 300); } catch { done(); } };
  document.addEventListener('pointerlockchange', () => { asking = false; C.locked = document.pointerLockElement === dom; ptr.in = ptr.armed = false; if (!C.locked) { drag = null; input.aim = false; G.events.emit('pointerunlock'); } });
  document.addEventListener('pointerlockerror', () => { asking = false; });
  dom.addEventListener('contextmenu', e => e.preventDefault());
  dom.addEventListener('mousedown', e => { if (e.button === 2) input.aim = true; if (uiOpen()) return; dom.focus?.(); drag = { x: e.clientX, y: e.clientY, b: e.button }; if (e.button === 0) wantLock(); });
  addEventListener('click', e => { if (e.detail && e.target !== dom) setTimeout(() => { if (G.started && !uiOpen()) wantLock(); }, 0); }); // Resume, New game: straight back to mouse look
  addEventListener('mouseup', e => { if (e.button === 2) input.aim = false; drag = null; });
  document.documentElement.addEventListener('mouseleave', () => { ptr.in = false; });
  addEventListener('mousemove', e => {
    if (C.locked) { if (!uiOpen()) addLook(e.movementX, e.movementY); return; }
    const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y, had = ptr.in; ptr.x = e.clientX; ptr.y = e.clientY; ptr.in = true;
    if (uiOpen() && !C.photoOn) { ptr.armed = false; return; }
    if (Math.abs(ptr.x / innerWidth - .5) < .3 && Math.abs(ptr.y / innerHeight - .5) < .3) ptr.armed = true; // edges only count once the pointer has been in the middle, so a click on a menu button never spins the view
    if (had && (drag || !C.photoOn) && !document.body.classList.contains('touch')) addLook(dx, dy, 1.6);
  });
  function edgeLook(dt) {
    if (C.locked || !ptr.in || !ptr.armed || drag || C.photoOn || uiOpen() || !document.hasFocus()) return;
    const e = (v, w) => { const a = (Math.abs(v - .5) - (.5 - w)) / w; return a > 0 ? Math.sign(v - .5) * Math.min(1, a) ** 1.5 : 0; }, x = e(ptr.x / innerWidth, .16), y = e(ptr.y / innerHeight, .1);
    if (x || y) addLook(x * 650 * dt, y * 320 * dt);
  }
  dom.addEventListener('wheel', e => { e.preventDefault(); if (C.photoOn) C.ph.dist = clamp(C.ph.dist * Math.exp(e.deltaY * .001), .7, 30); else C.zoom = clamp(C.zoom * Math.exp(e.deltaY * .0008), .55, 1.9); }, { passive: false });
  function addLook(dx, dy, k = 1) { if (Math.abs(dx) > 400 || Math.abs(dy) > 400) return; input.look.x += dx * .0023 * C.sensitivity * k; input.look.y += dy * .0021 * C.sensitivity * k * (C.invertY ? -1 : 1); idleLook = 0; }
  C.addLook = addLook;
  // touch: left half = floating stick, right half = look. UI may also call C.press('jump') / C.hold('interact', bool) from drawn buttons.
  const stick = { id: null, x0: 0, y0: 0, x: 0, y: 0, r: 56 }, look = { id: null, x: 0, y: 0 }, held = new Set(); C.stick = stick;
  dom.addEventListener('touchstart', e => { input.source = 'touch'; e.preventDefault(); for (const t of e.changedTouches) { if (t.clientX < innerWidth * .45 && stick.id === null) Object.assign(stick, { id: t.identifier, x0: t.clientX, y0: t.clientY, x: 0, y: 0 }); else if (look.id === null) Object.assign(look, { id: t.identifier, x: t.clientX, y: t.clientY }); } }, { passive: false });
  dom.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) { if (t.identifier === stick.id) { let x = (t.clientX - stick.x0) / stick.r, y = (t.clientY - stick.y0) / stick.r; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.x = x; stick.y = y; } else if (t.identifier === look.id) { addLook(t.clientX - look.x, t.clientY - look.y, 2.2); look.x = t.clientX; look.y = t.clientY; } } }, { passive: false });
  const tEnd = e => { for (const t of e.changedTouches) { if (t.identifier === stick.id) { stick.id = null; stick.x = stick.y = 0; } if (t.identifier === look.id) look.id = null; } };
  dom.addEventListener('touchend', tEnd); dom.addEventListener('touchcancel', tEnd);
  C.press = n => { if (n === 'jump') jumpBuf = .18; else act(n); };
  C.hold = (n, v) => { v ? held.add(n) : held.delete(n); };
  let padPrev = [];
  function gamepad(dt) {
    const gp = navigator.getGamepads?.().find?.(g => g && g.connected && g.mapping === 'standard'); if (!gp) return null;
    const dz = (x, y) => { const l = Math.hypot(x, y); if (l < .16) return [0, 0]; const k = (l - .16) / .84 / l; return [x * k, y * k]; };
    const [lx, ly] = dz(gp.axes[0], gp.axes[1]), [rx, ry] = dz(gp.axes[2], gp.axes[3]), b = i => gp.buttons[i]?.pressed, hit = i => b(i) && !padPrev[i];
    if (lx || ly || rx || ry || gp.buttons.some(x => x.pressed)) input.source = 'pad';
    if (rx || ry) { input.look.x += rx * Math.abs(rx) * 3.1 * dt * C.sensitivity; input.look.y += ry * Math.abs(ry) * 2.1 * dt * C.sensitivity * (C.invertY ? -1 : 1); idleLook = 0; }
    const r = { x: lx, y: -ly, run: b(10) || b(5) || gp.buttons[7]?.value > .3, jump: b(0), jumpHit: hit(0), interact: b(2), crouch: hit(1), aim: gp.buttons[6]?.value > .3 };
    const M = { 2: 'interact', 11: 'listen', 3: 'wrist', 12: 'lamps', 8: 'map', 9: 'pause', 4: 'inventory', 13: 'photo', 14: 'shoulder', 15: 'rover' }; for (const i in M) if (hit(+i)) act(M[i]);
    padPrev = gp.buttons.map(x => x.pressed); return r;
  }

  let jumpBuf = 0, coyote = 0, drive = null, runLatch = false;
  /** scripted input for tests: {forward,right,run,walk,jump,interact,yaw} or null to release */
  C.debugDrive = d => { drive = d; if (d?.yaw != null) C.yaw = d.yaw; };
  function readInput(dt) {
    const m = input.move, k = c => keys.has(c) ? 1 : 0; let x = k('KeyD') - k('KeyA') + k('ArrowRight') - k('ArrowLeft'), y = k('KeyW') - k('KeyS') + k('ArrowUp') - k('ArrowDown');
    const l0 = Math.hypot(x, y); if (l0 > 1) { x /= l0; y /= l0; }
    if (stick.id !== null) { x = stick.x; y = -stick.y; }
    edgeLook(dt);
    const gp = gamepad(dt); if (gp && (gp.x || gp.y)) { x = gp.x; y = gp.y; }
    input.run = !!(k('ShiftLeft') || k('ShiftRight') || gp?.run || held.has('run') || (stick.id !== null && Math.hypot(stick.x, stick.y) > .97)); input.walk = !!(k('AltLeft') || k('CapsLock') || held.has('walk'));
    if (pressed.has('Space') || gp?.jumpHit) jumpBuf = .18; input.jumpHeld = !!(k('Space') || gp?.jump || held.has('jump')); input.jump = input.jumpHeld;
    if (pressed.has('KeyC') || gp?.crouch) input.crouch = !input.crouch; input.interact = !!(k('KeyE') || gp?.interact || held.has('interact')); if (gp) input.aim = gp.aim || (drag?.b === 2);
    if (drive) { x = drive.right || 0; y = drive.forward || 0; input.run = !!drive.run; input.walk = !!drive.walk; if (drive.jump) { jumpBuf = .18; drive.jump = false; } input.interact = !!drive.interact; input.aim = !!drive.aim; input.crouch = !!drive.crouch; input.jumpHeld = input.jump = !!drive.hold; }
    m.x = x; m.y = y; input.brake = input.jumpHeld ? 1 : 0; pressed.clear();
  }

  // ================================================================ things to stand on from above
  // Only matters once something can fly: roofs and the tops of solid things hold her up instead of pushing her out sideways.
  const base = P.groundAt, TOP = { top: true }, roofs = (x, z) => { // the station's outer skin, measured from the model
    let y = -1e9; const r = Math.hypot(x, z); if (r < 5.0) y = ROOF.hab(r); if (x > 6.2 && x < 18.7 && Math.abs(z) < 3.0) y = Math.max(y, ROOF.green(z)); if (x < -5.7 && x > -12.4 && Math.abs(z) < 2.6) y = Math.max(y, ROOF.shop(z)); if (Math.abs(x) < 1.6 && z > 4 && z < 7.85) y = Math.max(y, ROOF.lock(x)); if (Math.abs(x) > 4 && Math.abs(x) < 6.6 && Math.abs(z) < 1.25) y = Math.max(y, ROOF.tube(z)); return y; };
  const topAt = (x, z, yRef) => {
    let y = -1e9; if (Math.abs(x) < 19 && Math.abs(z) < 8 && G.world && !G.hollow?.active) { const r = roofs(x, z); if (r < yRef + 1.1) y = r; }
    for (const c of G.colliders) { const t = c.type === 'box' ? c.max[1] : c.y1; if (c.off || !(t < 1e6) || t > yRef + .3 || t <= y || (c.station && (t > 2.95 || (c.type === 'obb' && c.y0 < -4)))) continue; if (c.type === 'cyl') { if (c.r < .3 || Math.hypot(x - c.x, z - c.z) > c.r + .1) continue; } else if (c.type === 'obb') { const cs = Math.cos(c.yaw || 0), sn = Math.sin(c.yaw || 0), dx = x - c.x, dz = z - c.z; if (Math.abs(dx * cs - dz * sn) > c.hx + .1 || Math.abs(dx * sn + dz * cs) > c.hz + .1) continue; } else if (x < c.min[0] - .1 || x > c.max[0] + .1 || z < c.min[2] - .1 || z > c.max[2] + .1) continue; y = t; }
    return y;
  };
  P.groundAt = (x, z, yRef = P.pos.y, stepUp = .45, out = null) => {
    const y = base(x, z, yRef, stepUp, out); if (yRef - y < .5 || yRef > 1e3 || P.indoors) return y; const t = topAt(x, z, yRef); if (t <= y) return y;
    if (out) { const e = .25, f = (a, b) => { const q = topAt(a, b, yRef); return q > y - .5 ? q : t; }; out.y = t; out.floor = TOP; out.n.set(f(x - e, z) - f(x + e, z), 2 * e, f(x, z - e) - f(x, z + e)).normalize(); } return t;
  };

  // ================================================================ movement
  // Cold gas jets. Thrust beats gravity by a little going up and by a lot coming down, so a tap hovers and a late puff brakes.
  const jet = C.jet = { fuel: 1, on: false, burn: 2.5, refill: 4, push: 5.35, brake: 10.4, top: 3.9, k: 0, used: false, spent: false, wait: 0 };
  function jets(dt, free, wishing) { // airborne only. returns the vertical acceleration
    const can = free && !P.indoors && !P.seated && !P.crouch && (G.missions?.state?.flags?.jet || jet.test); if (!input.jumpHeld) { jet.spent = false; jet.held = false; }
    if (jumpBuf > 0 && can && jet.fuel > .02) { jet.held = true; jumpBuf = 0; } else if (input.jumpHeld && P.vel.y < .5) jet.held = true; // a fresh press fires at once; holding on from the jump fires as she stops rising
    const on = can && input.jumpHeld && jet.held && !jet.spent && jet.fuel > 0; jet.on = on; jet.k = damp(jet.k, on ? 1 : 0, on ? 13 : 20, dt); if (!on) return 0;
    jet.used = true; jet.fuel = Math.max(0, jet.fuel - dt / jet.burn); if (!jet.fuel) jet.spent = true;
    const vy = P.vel.y, load = P.load || P.carrying ? .83 : 1, cap = 1 - sstep(jet.top - 1.1, jet.top, vy) * .42;
    return lerp(jet.push, jet.brake, sstep(-.4, -3.2, -Math.abs(Math.min(0, vy)))) * load * cap * jet.k;
  }
  const wish = new V3(), n = new V3(0, 1, 0), g = { y: 0, n: new V3(0, 1, 0), floor: null }, tmp = new V3(), tmp2 = new V3(); let jumpWind = -1, fallFrom = 0, slideT = 0, idleLook = 9, stuckT = 0;
  C.jumpSpeed = 2.55; // ~0.88 m apex, 1.4 s hang at 3.71 m/s^2
  // the last step or two up to a job is taken by itself: auto = {x, z, v} in world space. The heading eases in and out instead of snapping round.
  let auto = null, yawV = 0;
  function move(dt) {
    const free = P.enabled && C.enabled && !uiOpen() && (!P.busy || (P.softAct && P.softAct === P.action)) && !(P.busyUntil > 0) && !P.dead && !C.cineOn && !C.photoOn, G3 = P.gaits; let mx = free ? input.move.x : 0, my = free ? input.move.y : 0; const mag = Math.min(1, Math.hypot(mx, my));
    if (mag > .1 && P.softAct && P.softAct === P.action) { P.stop(); P.softAct = null; } if (!P.action) P.softAct = null;
    const sy = Math.sin(C.yaw), cy = Math.cos(C.yaw); wish.set(sy * my - cy * mx, 0, cy * my + sy * mx); if (wish.lengthSq() > 1e-6) wish.normalize();
    P.groundAt(P.pos.x, P.pos.z, P.pos.y, STEP, g); n.copy(g.n);
    if (auto) { mx = my = 0; } // steered below
    // target speed by gait
    const storm = P.indoors ? 0 : clamp(((G.env?.dust ?? 0) - .45) / .35, 0, 1) * clamp((G.env?.wind?.length?.() ?? 4) / 5, 0, 1); P.storm = storm; const tired = P.exertion > .92 ? 1 : 0;
    let v; if (P.crouch) v = .7; else if (P.carrying) v = G3.carry; else if (input.aim) v = G3.walk; else if (P.indoors) v = input.run ? lerp(G3.walk, G3.lope, .45) : G3.walk; else if (input.walk) v = G3.walk; else v = input.run ? G3.sprint : G3.lope;
    if (input.source !== 'kbm' && !input.run && mag < .55) v = Math.min(v, G3.walk); v *= mag > .02 ? lerp(.45, 1, mag) : 0; if (P.load) v = Math.min(v, lerp(G3.walk, G3.lope, .75)); v = lerp(v, Math.min(v, G3.storm), storm) * C.speedScale * (P.speedScale ?? 1);
    if (auto) { wish.set(auto.x, 0, auto.z); v = auto.v; }
    const along = g.floor ? 0 : -(n.x * wish.x + n.z * wish.z) / Math.max(.3, n.y); P.slopeDir = damp(P.slopeDir, P.grounded ? clamp(along * (auto ? .5 : mag), -.6, .7) : 0, 6, dt); if (P.grounded) v *= along > 0 ? 1 - .62 * sstep(.12, .75, along) : 1 + .08 * clamp(-along * 2, 0, 1);
    const vel = P.vel, tx = wish.x * v, tz = wish.z * v, slopeDeg = Math.acos(clamp(n.y, -1, 1)) * 57.2958;
    P.sliding = false;
    if (P.grounded) {
      // traction-limited: low gravity means starts and stops take a couple of strides, but turning stays honest
      const sp = Math.hypot(vel.x, vel.z), dxv = tx - vel.x, dzv = tz - vel.z, dl = Math.hypot(dxv, dzv), braking = v < .05, ice = P.indoors ? 1.6 : 1;
      const a = (braking ? lerp(5.5, 4.2, sstep(1.5, 4.5, sp)) : lerp(6.5, 5.2, sstep(1, 4, sp))) * ice * (vel.x * wish.x + vel.z * wish.z < 0 && !braking ? 1.35 : 1), st = Math.min(dl, a * dt); if (dl > 1e-5) { vel.x += dxv / dl * st; vel.z += dzv / dl * st; }
      if (!g.floor && slopeDeg > 36) { const k = sstep(36, 47, slopeDeg), f = GRAVITY * 1.7 * k; vel.x += n.x * n.y * f * dt * 2; vel.z += n.z * n.y * f * dt * 2; const up = -(vel.x * n.x + vel.z * n.z); if (up > 0) { const h = Math.hypot(n.x, n.z) || 1; vel.x += n.x / h * up * k / h * .9; vel.z += n.z / h * up * k / h * .9; } P.sliding = k > .4; if (P.sliding && (slideT += dt) > .12) { slideT = 0; G.fx?.burst?.('dust', P.pos.clone(), { strength: k, scale: .5 }); } }
      coyote = .14; vel.y = 0;
      if (jumpBuf > 0 && free && !P.crouch && jumpWind < 0) { jumpWind = .15; jumpBuf = 0; P.onJump(sp > 1.2); G.events.emit('jump', {}); }
      jet.on = false; jet.used = false; jet.spent = false; jet.held = false; jet.k = 0; if ((jet.wait -= dt) <= 0) jet.fuel = Math.min(1, jet.fuel + dt / jet.refill);
    } else {
      const up = jets(dt, free); jet.wait = .3;
      vel.y += (up - GRAVITY * (input.jumpHeld || vel.y < 0 || drive || jet.used ? 1 : 1.55)) * dt; // hold for the full float
      // under thrust the lean steers; afterwards the speed she built is hers to keep, and steering only bends it
      const fast = jet.used ? lerp(input.run ? 7.4 : 5.6, 2.6, storm) * (P.load || P.carrying ? .62 : 1) * (P.speedScale ?? 1) : 0, hv = Math.hypot(vel.x, vel.z), goal = jet.on ? Math.max(v, fast * mag) : jet.used ? Math.max(v, hv * (wish.x * vel.x + wish.z * vel.z > 0 ? 1 : .4)) : v;
      const dxv = wish.x * goal - vel.x, dzv = wish.z * goal - vel.z, dl = Math.hypot(dxv, dzv), st = Math.min(dl, (jet.on ? 3.4 : jet.used ? 1.9 : 1.3) * mag * dt); if (dl > 1e-5) { vel.x += dxv / dl * st; vel.z += dzv / dl * st; }
      if (jet.used && storm > .02) { const w = G.env.wind; vel.x += w.x * .22 * storm * dt; vel.z += w.z * .22 * storm * dt; }
      coyote -= dt;
    }
    jumpBuf -= dt;
    if (jumpWind >= 0) { jumpWind -= dt; if (jumpWind < 0) { vel.y = C.jumpSpeed * (P.load || P.carrying ? .78 : 1); P.grounded = false; fallFrom = P.pos.y; P.pos.y += .02; G.fx?.burst?.('step', P.pos.clone(), { strength: 1 }); G.audio?.play?.('jump', { pos: P.pos, vol: .5 }); } }
    // integrate with small substeps so fast frames cannot tunnel
    const dist = Math.hypot(vel.x, vel.z) * dt, steps = Math.max(1, Math.ceil(dist / .15)), h = dt / steps, ox = P.pos.x, oz = P.pos.z;
    for (let i = 0; i < steps; i++) {
      const px = P.pos.x, pz = P.pos.z; P.pos.x += vel.x * h; P.pos.z += vel.z * h; P.pos.y += vel.y * h;
      collide(P.pos);
      const gy = P.groundAt(P.pos.x, P.pos.z, P.pos.y, P.grounded ? STEP : .25, g);
      if (P.grounded) {
        const dy = gy - P.pos.y, run = Math.hypot(P.pos.x - px, P.pos.z - pz) + 1e-5;
        if (dy > .05 && dy / run > 2.2 && !g.floor) { P.pos.x = px; P.pos.z = pz; vel.x *= .3; vel.z *= .3; } // terrain wall
        else if (dy < -.45) { P.grounded = false; fallFrom = P.pos.y; P.onFall(); }
        else { C.stepOff = (C.stepOff || 0) - (g.floor && Math.abs(dy) > .06 ? dy : 0); P.pos.y = gy; }
      } else if (gy > P.pos.y + .002 && (vel.y > 0 || gy - P.pos.y > .35)) { // flew into the ground: a slope is skimmed, a cliff stops her
        if (gy - P.pos.y < .3 && g.n.y > .66) P.pos.y = gy; else { P.pos.x = px; P.pos.z = pz; const hl = Math.hypot(g.n.x, g.n.z) || 1, nx = g.n.x / hl, nz_ = g.n.z / hl, d = vel.x * nx + vel.z * nz_; if (d < 0) { vel.x -= nx * d * 1.05; vel.z -= nz_ * d * 1.05; } else { vel.x *= .4; vel.z *= .4; } const g0 = P.groundAt(px, pz, P.pos.y, .25, g); if (P.pos.y < g0) { P.pos.y = g0; if (vel.y < 0) land(-vel.y, mag); } }
      } else if (P.pos.y <= gy && vel.y <= 0) {
        P.pos.y = gy; land(-vel.y, mag);
      }
    }
    if (onSkin(P.pos)) { const k = Math.sign(P.pos.z); vel.z = k * Math.max(vel.z * k, 2.4); }
    if (!P.grounded && G.hollow?.active) { const c = roof(); if (P.pos.y + 2.15 > c) { P.pos.y = Math.max(c - 2.15, P.groundAt(P.pos.x, P.pos.z, P.pos.y, .25)); vel.y = Math.min(vel.y, 0); } }
    // displacement actually achieved drives the animation (no moonwalking against a wall)
    if (dt > 0 && P.grounded) { const ax = (P.pos.x - ox) / dt, az = (P.pos.z - oz) / dt, a = Math.hypot(ax, az), w = Math.hypot(vel.x, vel.z); if (a < w * .8) { vel.x = lerp(vel.x, ax, .5); vel.z = lerp(vel.z, az, .5); } }
    const R = G.playRadius ?? 1950, r = Math.hypot(P.pos.x, P.pos.z); if (r > R) { P.pos.x *= R / r; P.pos.z *= R / r; if (!C._edge) { C._edge = 1; G.events.emit('edge', {}); } } else if (r < R - 20) C._edge = 0;
    // heading
    const sp = Math.hypot(vel.x, vel.z); let want = null, rate = 0; const strafe = input.aim || C.faceCam;
    if (P.faceYaw != null) { // a heavy body turning on purpose: critically damped, so it starts and stops softly
      const d = wrapPi(P.faceYaw - P.yaw), w = 6.2, a = w * w * d - 2 * w * yawV; yawV = clamp(yawV + clamp(a, -22, 22) * dt, -3.4, 3.4); P.yaw = wrapPi(P.yaw + yawV * dt);
    } else {
      if (strafe && free) { want = C.yaw; rate = 7; } else if (mag > .1 && P.grounded) { want = Math.atan2(wish.x, wish.z); rate = lerp(10, 5.5, sstep(1, 4.6, sp)); } else if (mag > .1) { want = Math.atan2(wish.x, wish.z); rate = 1.6; }
      const y0 = P.yaw; if (want != null) { const d = wrapPi(want - P.yaw), maxR = lerp(7.5, 3.8, sstep(1, 4.6, sp)); P.yaw = wrapPi(P.yaw + clamp(d * rate, -maxR, maxR) * dt * (Math.abs(d) < .001 ? 0 : 1)); } yawV = dt > 0 ? wrapPi(P.yaw - y0) / dt : 0;
    }
    if (P.crouch !== (input.crouch && free)) { P.crouch = input.crouch && !P.carrying; if (!free) input.crouch = false; } if (sp > 1.4) input.crouch = false;
    P.move.speed = sp;
  }

  function land(impact, mag) {
    const { vel } = P; P.grounded = true; jet.on = false; vel.y = 0; const hard = P.onLand(impact); C.kick(clamp(impact * .16, .1, 1.2)); if (hard) { vel.x *= .35; vel.z *= .35; } else if (mag < .1) { vel.x *= .72; vel.z *= .72; }
    G.audio?.play?.('land', { pos: P.pos, vol: clamp(impact / 4, .2, 1) });
  }
  const UP1 = new V3(0, 1, 0), roof = () => { const y = G.hollow.ceiling?.(P.pos.x, P.pos.z); return Number.isFinite(y) ? y : P.pos.y + 1 + castCam(tmp.copy(P.pos).setY(P.pos.y + 1), UP1, 12) + (P.grounded ? 0 : .2); };

  const onSkin = p => !P.indoors && p.y > .9 && p.x > 6 && p.x < 18.8 && Math.abs(p.z) > 1.9 && Math.abs(p.z) < 3.4; // the steep side of the greenhouse: nothing to stand on, she slides off it
  function collide(p) {
    const y0 = p.y + STEP, y1 = p.y + HEIGHT, skin = onSkin(p); let hit = false;
    for (const c of G.colliders) {
      if (c.off || (skin && c.station && c.type === 'box')) continue; if (c.type === 'cyl') { if ((c.y1 ?? 1e9) < y0 || (c.y0 ?? -1e9) > y1) continue; const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), r = c.r + RADIUS; if (d < r) { const k = d > 1e-4 ? (r - d) / d : 0; p.x += dx * k; p.z += dz * k; hit = true; } continue; }
      let cx, cz, hx, hz, cs = 1, sn = 0; if (c.type === 'obb') { if ((c.y1 ?? 1e9) < y0 || (c.y0 ?? -1e9) > y1) continue; cx = c.x; cz = c.z; hx = c.hx; hz = c.hz; cs = Math.cos(c.yaw || 0); sn = Math.sin(c.yaw || 0); } else { if (c.max[1] < y0 || c.min[1] > y1) continue; cx = (c.min[0] + c.max[0]) / 2; cz = (c.min[2] + c.max[2]) / 2; hx = (c.max[0] - c.min[0]) / 2; hz = (c.max[2] - c.min[2]) / 2; }
      const dx = p.x - cx, dz = p.z - cz; if (Math.abs(dx) > hx + hz + 1 || Math.abs(dz) > hx + hz + 1) continue; let lx = dx * cs - dz * sn, lz = dx * sn + dz * cs; const qx = clamp(lx, -hx, hx), qz = clamp(lz, -hz, hz), ex = lx - qx, ez = lz - qz, d2 = ex * ex + ez * ez;
      if (d2 >= RADIUS * RADIUS) continue; hit = true;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (RADIUS - d) / d; lx += ex * k; lz += ez * k; } else { const px = hx - Math.abs(lx), pz = hz - Math.abs(lz); if (px < pz) lx = Math.sign(lx || 1) * (hx + RADIUS); else lz = Math.sign(lz || 1) * (hz + RADIUS); }
      p.x = cx + lx * cs + lz * sn; p.z = cz - lx * sn + lz * cs;
    }
    const mule = G.rover?.pos; if (mule && !P.seated && Math.abs(p.y - mule.y) < 2.2 && Math.abs(p.x - mule.x) < 3 && Math.abs(p.z - mule.z) < 3) { const fx = Math.sin(G.rover.yaw), fz = Math.cos(G.rover.yaw); for (const o of [0, 1.05, -1.05]) { const dx = p.x - mule.x - fx * o, dz = p.z - mule.z - fz * o, d = Math.hypot(dx, dz), r = .86 + RADIUS; if (d < r) { const k = d > 1e-3 ? (r - d) / d : 0; p.x += k ? dx * k : fz * r; p.z += k ? dz * k : -fx * r; hit = true; } } }
    if (G.rocks?.collide) { if (G.rocks.collide(p, RADIUS)) hit = true; }
    return hit;
  }

  // ================================================================ interaction
  let cur = null, prog = 0, task = null, tail = null, need = false, lastSent = null; const T = createTasks(G, P); C.tasks = T;
  const itemPos = it => it.pos?.isVector3 ? it.pos : it.pos?.getWorldPosition ? it.pos.getWorldPosition(tmp2) : tmp2.set(...(Array.isArray(it.pos) ? it.pos : [it.pos.x, it.pos.y, it.pos.z]));
  const enabled = it => { const e = it.enabled; try { return typeof e === 'function' ? !!e() : e !== false; } catch { return false; } };
  const live = (it, k, d) => { const v = it[k]; try { return typeof v === 'function' ? v() : v ?? d; } catch { return d; } };
  let kept = null, latch = false, chain = { k: '', n: 0, t: 0 }; const kin = id => /\d$/.test(id) ? id.replace(/_?\d+$/, '') : '';
  // Work is never lost by letting go: it waits a few seconds to be picked up. Long jobs carry on by themselves once started, until the player walks off.
  function letGo(done) {
    latch = false; kept = !done && cur && prog > .04 ? { id: cur.id, p: prog, t: 6 } : done ? null : kept; C.working = false; auto = null; const k = task; task = null; prog = 0; if (!k) return; P.faceYaw = null; T.quiet();
    if (!done && k.shown) { k.shown = false; try { k.it.preview?.(false); } catch (e) { console.warn(e); } } if (!k.h) return;
    if (done) P.softAct = P.action; /* the gesture finishes by itself; moving interrupts it */ else k.h.stop(); tail = k; k.over = 0; k.dropped = !done;
  }
  const vT = new V3(), rub = [0, 0];
  /** the job from first glance to last touch: 'go' (turn, take the step) then 'do' (the clip). What it changes in the world waits for the clip to touch it. */
  const ANIM = { grandad: 'beckon' }, STAND = { grandad: 1.15, grandad_wake: 1.3 }; // things with a body around their marker
  function begin(it, hold) {
    const inst = hold <= .15, name = it.noAutoAnim && inst ? null : ANIM[it.id] || live(it, 'anim', null) || (inst ? null : 'interact'), rec = P.clips[name] || T.RECIPES[name] ? T.recipe(name, hold) : null, k = { it, hold, rec, phase: rec ? 'go' : 'do', t: 0, held: 0, wait: 0, stall: 0, last: 1e9, moving: Math.hypot(input.move.x, input.move.y) > .35, at: new V3(), yaw: P.yaw, rubs: 0, quick: hold < .8, tc: hold, p0: 0 };
    if (kept?.id === it.id) { k.p0 = kept.p; kept = null; } if (!rec) return k;
    const t = live(it, 'touch', null); k.at.copy(t ? vT.set(t.x, t.y, t.z) : itemPos(it)); const dx = P.pos.x - k.at.x, dz = P.pos.z - k.at.z, d = Math.hypot(dx, dz), face = rec.face !== 0 && it.face !== false && d > .15, st = it.stand ?? STAND[it.id] ?? rec.stand ?? .6, spot = live(it, 'spot', null);
    if (face) k.yaw = Math.atan2(-dx, -dz);
    if ((rec.go !== 0 || it.go) && it.go !== false && face) { if (spot) k.goal = { x: spot.x, z: spot.z }; else if (d > st + .07 || d < st - .15) k.goal = { x: k.at.x + dx / d * st, z: k.at.z + dz / d * st }; if (spot) k.yaw = Math.atan2(k.at.x - spot.x, k.at.z - spot.z); }
    return k;
  }
  function walkUp(k, dt) { // true once the boots are down where the hands will meet the work
    k.wait += dt; P.faceYaw = k.yaw; auto = null;
    if (k.goal) {
      let gx = k.goal.x, gz = k.goal.z; const d = Math.hypot(gx - P.pos.x, gz - P.pos.z), r = live(k.it, 'around', null); let clear = true;
      if (r) { const a0 = Math.atan2(P.pos.x - r.x, P.pos.z - r.z), a = wrapPi(Math.atan2(gx - r.x, gz - r.z) - a0); if (Math.abs(a) > .4) { const b = a0 + Math.sign(a) * .55; gx = r.x + Math.sin(b) * r.r; gz = r.z + Math.cos(b) * r.r; clear = false; } } // round the thing, not through it
      const ex = gx - P.pos.x, ez = gz - P.pos.z, l = Math.hypot(ex, ez) || 1; k.stall = clear && d > k.last - .004 - .15 * dt ? k.stall + dt : 0; k.last = d;
      if (d < .05 || (clear && k.stall > .2) || k.wait > (k.quick ? 1.1 : 4)) k.goal = null; else { auto = { x: ex / l, z: ez / l, v: clear ? clamp(d * 3.4 + .1, 0, 1.6) : 1.9 }; if (d > .7 || !clear) P.faceYaw = Math.atan2(ex, ez); return false; }
      k.wait = Math.min(k.wait, 3.6); k.turn = 0;
    }
    k.turn = (k.turn ?? 0) + dt; return k.turn > .7 || (Math.abs(wrapPi(k.yaw - P.yaw)) < .2 && P.speed < .5);
  }
  const grip = k => { try { k.it.grips(k); } catch (e) { console.warn(e); } };
  function work(k) { // start the clip, fitted to what is left of the hold
    k.phase = 'do'; k.t = 0; const plan = k.plan = T.plan(k.rec, Math.max(.05, k.hold * (1 - k.p0))); if (!plan) { k.rec = null; return; } k.tc = plan.tc; const f = k.rec.fade ?? [.25, .35];
    k.h = P.play(plan.name, { layer: 'full', lock: true, loop: false, fadeIn: f[0], fadeOut: f[1], onEvent: nm => { T.touch(k, nm); G.events.emit('interactEvent', { id: k.it.id, event: nm, action: k.rec.name, item: k.it }); } });
    if (!k.rec.reach) return; const g = k.it.grips, low = k.rec.ground;
    if (g) { k.R = k.at.clone(); k.L = k.rec.reach === 2 ? k.at.clone() : null; k.tip = k.rec.tip ? new V3() : null; grip(k); P.reach({ R: k.R, L: k.L }, 'R', { tool: k.tip, palm: low ? .15 : .1, lean: 1 }); return; } // the thing itself says where the hands go, every frame
    if (k.rec.reach === 2) { const w = k.rec.wide; if (!w) return; const x = Math.cos(k.yaw) * w, z = Math.sin(k.yaw) * w; P.reach({ R: k.R = k.at.clone().add(vT.set(-x, 0, z)), L: k.L = k.at.clone().add(vT.set(x, 0, -z)) }, 'R', { palm: .1, lean: 1 }); k.still = true; return; }
    const s = Math.sin(P.yaw), c = Math.cos(P.yaw), d = Math.hypot(k.at.x - P.pos.x, k.at.z - P.pos.z), l = clamp(d, low ? .3 : .42, .66); k.at.x = P.pos.x + s * l; k.at.z = P.pos.z + c * l; k.at.y = low ? P.groundAt(k.at.x, k.at.z, P.pos.y) + .04 : clamp(k.at.y, P.pos.y + .75, P.pos.y + 2.05); k.to = k.at.clone(); P.reach(k.to, 'R', low ? { lean: 1, palm: .15 } : {});
  }
  function interact(dt) {
    const able = P.enabled && C.enabled && !P.seated && !P.dead && P.grounded && !uiOpen() && !C.photoOn && !C.cineOn && (!P.busy || task || P.softAct); let best = null, bs = 1e9;
    if (able) {
      const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw), cx = Math.sin(C.yaw), cz = Math.cos(C.yaw);
      for (const it of G.interactables) { if (!it || !it.pos) continue; const p = itemPos(it), dx = p.x - P.pos.x, dz = p.z - P.pos.z, d = Math.hypot(dx, dz), r = (it.radius ?? 1.6); if (d > r || Math.abs(p.y - P.pos.y) > 3.2 || !enabled(it)) continue; const k = d > .01 ? 1 / d : 0, face = (dx * fx + dz * fz) * k, look_ = (dx * cx + dz * cz) * k; if (d > .7 && face < -.25 && look_ < .3) continue; const s = d * (1.6 - .5 * face - .5 * look_) - (it === cur ? .35 : 0) - (it.priority || 0); if (s < bs) { bs = s; best = it; } }
    }
    if (task && best !== cur) { if (!G.interactables.includes(cur) || !enabled(cur) || !able) letGo(); else best = cur; }
    if (best !== cur) { if (task) letGo(); cur = best; prog = 0; }
    chain.t -= dt; if (kept && (kept.t -= dt) < 0) kept = null; if (tail) { tail.over += dt; tail.t += dt; if (tail.R && !tail.still && !tail.dropped) grip(tail); if (P.action !== tail.plan.name && !tail.dropped || tail.dropped && tail.over > .32) tail = null; }
    if (!input.interact) need = false;
    if (cur && (input.interact || latch) && !need) {
      if (!task) { task = begin(cur, (+live(cur, 'hold', 0) || 0) * (chain.t > 0 && chain.k && kin(cur.id) === chain.k ? 1 - .12 * Math.min(3, chain.n) : 1)); tail = null; }
      const k = task, mv = Math.hypot(input.move.x, input.move.y) > .35; if (!mv) k.moving = false; k.held += dt;
      if (mv && (!k.moving || k.held > .4) && k.held > dt * 1.5) { letGo(); need = true; } // moving cancels, but a stride still in hand when the key went down does not
      else {
        C.working = true; if (k.held > Math.min(.5, k.hold)) latch = true;
        if (k.phase === 'go' && walkUp(k, dt)) work(k);
        else if (k.phase === 'do') {
          k.t += dt; auto = null; const pl = k.plan, tc = Math.max(k.tc, 1e-3); prog = k.hold > .15 ? Math.min(.999, k.p0 + (1 - k.p0) * k.t / Math.max(tc * .98, .05)) : 0;
          if (k.rec) {
            P.faceYaw = k.yaw; if (pl.turn && k.t > pl.turn[0]) P.faceYaw = k.yaw = live(k.it, 'away', k.yaw); if (k.R && !k.still) { grip(k); if (k.walk) auto = k.walk; }
            if (pl.rub && k.to) { const [a, b, n] = pl.rub, u = clamp((k.t - a) / (b - a), 0, 1); rub[0] = rub[1] = 0; if (u > 0) { k.rec.stroke(u, n, rub); const e = Math.min(1, (k.t - a) / .15); rub[0] *= e; rub[1] *= e; const q = Math.floor(u * n) + 1; if (q > k.rubs && q <= n) { k.rubs = q; T.touch(k, 'rub'); } } k.to.set(k.at.x - Math.cos(P.yaw) * rub[0], k.at.y + rub[1], k.at.z + Math.sin(P.yaw) * rub[0]); }
            if (!k.shown && k.it.preview && k.t >= (pl.show ?? tc * (k.it.previewAt ?? .5))) { k.shown = true; k.shownAt = k.t; try { k.it.preview(true); } catch (e) { console.warn(e); } } T.follow();
          }
          if (k.t >= k.tc) { const it = cur; letGo(true); need = true; { const q = kin(it.id); chain = { k: q, n: chain.t > 0 && chain.k === q ? chain.n + 1 : 1, t: 22 }; } try { it.onUse?.(it); } catch (e) { console.error('[use]', it.id, e); } G.events.emit('use', { id: it.id, item: it }); lastSent = null; }
        }
      }
    } else if (task) letGo();
    // prompt: emitted whenever something the UI shows has changed
    const lab = cur ? live(cur, 'label', '') : null, sig = cur ? `${cur.id}|${lab}|${prog.toFixed(2)}|${latch}` : null;
    if (sig !== lastSent) { lastSent = sig; C.prompt = cur ? { item: cur, id: cur.id, label: lab, hold: +live(cur, 'hold', 0) || 0, progress: prog, latched: latch, kept: kept?.id === cur.id ? kept.p : 0, pos: itemPos(cur).clone() } : null; G.events.emit('prompt', C.prompt); }
  }

  /** what is in the working hand right now: out as the arm starts to move, away again when it is back at the belt */
  Object.defineProperties(C, { task: { get: () => task ?? tail }, tool: { get: () => { const k = task ?? tail; if (!k?.rec?.tool || !k.plan || k.phase !== 'do') return null; return k.t > .1 && (k.dropped ? k.over < .3 : k.t < k.plan.clip.dur - .12) ? k.rec.tool : null; } } });

  // ================================================================ camera
  const piv = new V3(), pivS = new V3(), want = new V3(), dirv = new V3(), right = new V3(), look3 = new V3(), prevPiv = new V3(); let dist = 3.4, fov = 55, tr = 0, kickV = 0, kickX = 0, nT = 0, sx = .42, tight = 0, first = true, runK = 0, carK = 0, jetK = 0, breathe = 0;
  // Every knock has a cause and a side. It sets three springs moving (nod, turn, roll) and they ring down; a blow from the left throws the view to the right.
  // Small steady doses (an engine, a landing) add up to a fine vertical tremble instead. Nothing here is random: the same blow always looks the same.
  const sh = { n: 0, nv: 0, y: 0, yv: 0, r: 0, rv: 0 }, vS = new V3(); let gustW = 0;
  const jolt = C.jolt = (k, from = null) => { k *= C.shake; let side = 0, ahead = 1; if (from) { vS.set(from.x - cam.position.x, 0, from.z - cam.position.z); const l = vS.length(); if (l > .01) { const e = cam.matrixWorld.elements; side = (vS.x * e[0] + vS.z * e[2]) / l; ahead = -(vS.x * e[8] + vS.z * e[10]) / l; } } sh.nv += k * (.55 + .25 * Math.max(0, ahead)); sh.yv -= k * .38 * side; sh.rv += k * .34 * side; };
  C.kick = k => { kickV -= 1.1 * k * C.shake; }; C.addTrauma = (k, from) => { if (k < .05) tr = Math.min(1, tr + k * C.shake); else { jolt(k, from); tr = Math.min(1, tr + .35 * k * C.shake); } };
  function shakeCam(dt) { // adds to the camera's own axes
    tr = Math.max(0, tr - 1.5 * dt); const h = Math.min(dt, .05); for (const [p, q, w, z] of SPR) { sh[q] += (-w * w * sh[p] - 2 * z * w * sh[q]) * h; sh[p] += sh[q] * h; }
    const t = tr * tr, buzz = Math.sin(nT * 58) * .0052 * t * (.75 + .25 * Math.sin(nT * 7.3)); cam.rotateX(-sh.n + buzz); cam.rotateY(sh.y); cam.rotateZ(sh.r + Math.sin(nT * 41) * .0024 * t);
  } const SPR = [['n', 'nv', 13, .32], ['y', 'yv', 10, .38], ['r', 'rv', 8.5, .36]];
  const nz = (t, k) => Math.sin(t * 1.07 + k * 1.7) * .6 + Math.sin(t * 1.93 + k * 3.1) * .4; // the slow drift of a camera held by hand, for the staged shots only
  /** how far along dir (unit) from p the camera can go. Terrain, floors' ceilings and colliders; ray vs inflated primitives */
  function castCam(p, d, max) {
    let t = max; const pad = .2;
    for (const c of G.colliders) {
      if (c.off || c.seeThrough) continue; if (c.type === 'cyl') { const ox = p.x - c.x, oz = p.z - c.z, a = d.x * d.x + d.z * d.z, r = c.r + pad, b = ox * d.x + oz * d.z, cc = ox * ox + oz * oz - r * r; if (cc < 0 || a < 1e-6) continue; const D = b * b - a * cc; if (D < 0) continue; const h = (-b - Math.sqrt(D)) / a; if (h > 0 && h < t) { const y = p.y + d.y * h; if (y > (c.y0 ?? -1e9) - pad && y < (c.y1 ?? 1e9) + pad) t = h; } continue; }
      let lo, hi, o = [p.x, p.y, p.z], v = [d.x, d.y, d.z]; if (c.type === 'obb') { const cs = Math.cos(c.yaw || 0), sn = Math.sin(c.yaw || 0), dx = p.x - c.x, dz = p.z - c.z; o = [dx * cs - dz * sn, p.y, dx * sn + dz * cs]; v = [d.x * cs - d.z * sn, d.y, d.x * sn + d.z * cs]; lo = [-c.hx - pad, (c.y0 ?? -1e9) - pad, -c.hz - pad]; hi = [c.hx + pad, (c.y1 ?? 1e9) + pad, c.hz + pad]; } else { lo = [c.min[0] - pad, c.min[1] - pad, c.min[2] - pad]; hi = [c.max[0] + pad, c.max[1] + pad, c.max[2] + pad]; }
      let t0 = 0, t1 = t, ok = true; for (let i = 0; i < 3 && ok; i++) { if (Math.abs(v[i]) < 1e-7) { if (o[i] < lo[i] || o[i] > hi[i]) ok = false; } else { let a = (lo[i] - o[i]) / v[i], b = (hi[i] - o[i]) / v[i]; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) ok = false; } } if (ok && t0 > 0 && t0 < t) t = t0;
    }
    const S = 9; for (let i = 1; i <= S; i++) { const h = max * i / S; if (h > t + .3) break; const x = p.x + d.x * h, y = p.y + d.y * h, z = p.z + d.z * h, gy = P.groundAt(x, z, P.pos.y, 1.2) + .22; if (y < gy) { const h0 = max * (i - 1) / S, y0 = p.y + d.y * h0 - (P.groundAt(p.x + d.x * h0, p.z + d.z * h0, P.pos.y, 1.2) + .22), y1 = y - gy; t = Math.min(t, h0 + (h - h0) * clamp(y0 / Math.max(1e-4, y0 - y1), 0, 1)); break; } }
    // greenhouse: the membrane is a barrel vault, its box colliders only cover the side walls
    if (P.indoors && p.x > 6.5 && p.x < 18.4 && Math.abs(p.z) < 2.3) { const R = 2.35, oy = p.y - .7, A = d.y * d.y + d.z * d.z, B = oy * d.y + p.z * d.z, K = oy * oy + p.z * p.z - R * R; if (K < 0 && A > 1e-5) t = Math.min(t, (-B + Math.sqrt(B * B - A * K)) / A); }
    if (G.hollow?.active) t = Math.min(t, G.hollow.castCam(p, d, t)); // cave walls and ceiling
    return Math.max(P.indoors ? .1 : .35, t);
  }
  C.castCam = castCam;

  function follow(dt) {
    const seat = P.seated && G.rover?.cameraTarget?.active !== false && G.rover ? 1 : 0, ct = G.rover?.cameraTarget;
    idleLook += dt; const lx = input.look.x, ly = input.look.y; input.look.x = input.look.y = 0; if (!C.cineOn) { C.yaw = wrapPi(C.yaw - lx); C.pitch = clamp(C.pitch + ly, -.75, 1.25); }
    const sp = P.speed;
    if (seat && ct) { if (idleLook > 1.4) { C.yaw = wrapPi(C.yaw + wrapPi(ct.yaw - C.yaw) * (1 - Math.exp(-1.9 * dt))); C.pitch = damp(C.pitch, .16 + (ct.pitch || 0) * .4, 1.2, dt); } }
    else if (sp > .8 && idleLook > 1.6 && P.enabled && !input.aim) { // drift back behind the player, stronger when steering sideways
      const d = wrapPi(P.yaw - C.yaw), k = Math.abs(d) > 2.4 ? 0 : .55 * sstep(.8, 3, sp); C.yaw = wrapPi(C.yaw + d * (1 - Math.exp(-k * dt))); const sl = P.slopeDir * .28; C.pitch = damp(C.pitch, .13 - sl, .5 * sstep(.8, 3, sp), dt); }
    P.look.yaw = C.yaw; P.look.pitch = clamp(C.pitch - .1, -.5, .6); P.look.w = P.dead ? 0 : 1;
    tight = damp(tight, P.indoors ? 1 : 0, 3.5, dt); runK = damp(runK, sstep(3, 4.8, sp) * (P.grounded ? 1 : .8), 2.6, dt); carK = damp(carK, seat, 2.5, dt); const aim = C._aim = damp(C._aim ?? 0, input.aim ? 1 : 0, 8, dt), cr = C._cr = damp(C._cr ?? 0, P.crouch || /kneel|scoop|pickup|gather|stake|inspect|heave/.test(P.action || '') ? 1 : 0, 3, dt);
    // pivot: above the shoulder, vertically soft so the lope reads against the frame
    C.stepOff = damp(C.stepOff || 0, 0, 9, dt);
    piv.copy(P.pos); piv.y += lerp(1.46, 1.5, tight) - cr * .38 + (C.stepOff || 0); const h = P.rig.P[P.rig.hips * 3 + 1] - .9; piv.y += clamp(h, -.6, .2) * .22;
    if (seat && ct) piv.copy(ct.pos);
    if (first || prevPiv.distanceTo(piv) > 6) { pivS.copy(piv); first = false; C._snap = 1; } else { const kx = lerp(22, 17, runK); pivS.x = damp(pivS.x, piv.x, kx, dt); pivS.z = damp(pivS.z, piv.z, kx, dt); pivS.y = damp(pivS.y, piv.y, P.grounded ? 12 : 7, dt); pivS.x += (piv.x - prevPiv.x) * .55 * Math.exp(-kx * dt); pivS.z += (piv.z - prevPiv.z) * .55 * Math.exp(-kx * dt); }
    prevPiv.copy(piv);
    const cp = Math.cos(C.pitch), sy = Math.sin(C.yaw), cy = Math.cos(C.yaw); dirv.set(-sy * cp, Math.sin(C.pitch), -cy * cp); right.set(-cy, 0, sy);
    jetK = damp(jetK, !P.grounded && jet.used ? (jet.on ? 1 : .55) : 0, jet.on ? 2.6 : 1.8, dt); const dWant = (lerp(lerp(3.3, 2.0, tight), 2.45, aim) + runK * .15 + jetK * 1.15) * C.zoom, dF = lerp(dWant, (ct?.dist ?? 6.2) * .84 * C.zoom, carK);
    sx = damp(sx, C.shoulder * lerp(lerp(.46, .36, tight), .5, aim) * (1 - carK) * (1 - .35 * runK), 6, dt);
    // shoulder offset itself must not poke through a wall
    const side = Math.sign(sx) || 1; tmp.copy(right).multiplyScalar(side); const sMax = castCam(pivS, tmp, Math.abs(sx) + .15) - .12; const off = side * Math.min(Math.abs(sx), Math.max(0, sMax));
    want.copy(pivS).addScaledVector(right, off); const dMax = castCam(want, dirv, dF); if (dMax < dist) dist = damp(dist, dMax, 26, dt); else dist = damp(dist, dMax, 3.2, dt); if (C._snap) { dist = dMax; C._snap = 0; } dist = Math.min(dist, dMax + .25);
    cam.position.copy(want).addScaledVector(dirv, dist);
    // landing dip, then what moves the view: breath when still, the gait when moving, gusts in a storm
    nT += dt; { const w = 11, z = .5; kickV += (-w * w * kickX - 2 * z * w * kickV) * dt; kickX += kickV * dt; } tr = Math.max(tr, seat ? Math.sqrt((ct?.shake || 0) * .5) : 0);
    cam.position.y += kickX * .22; const gy = P.groundAt(cam.position.x, cam.position.z, P.pos.y, 1.2) + .16; if (cam.position.y < gy) cam.position.y = gy;
    look3.copy(want).addScaledVector(dirv, -6); cam.up.set(0, 1, 0); cam.lookAt(look3);
    breathe += dt * lerp(.22, .5, P.exertion) * 6.283; const gw = (P.gaitWeight || 0) * (P.grounded ? 1 : .3) * (1 - carK), ph = P.phase * 6.283, q = C.shake, e_ = cam.matrixWorld.elements, wd = G.env?.wind, gust = P.storm > .02 && wd ? (wd.x * e_[0] + wd.z * e_[2]) * P.storm : 0; gustW = damp(gustW, gust, 1.8, dt); sh.rv += (gust - gustW) * .012 * q * dt;
    shakeCam(dt); cam.rotateX(kickX * .02 + (Math.sin(breathe) * .0009 * (1 + 1.6 * P.exertion) * (1 - gw) + Math.cos(ph * 2) * .0011 * gw * (.5 + runK)) * q); cam.rotateY(Math.sin(ph) * .0010 * gw * (.4 + runK) * q); cam.rotateZ(Math.sin(ph) * .0011 * gw * (.4 + runK) * q - gustW * .0011 * q + clamp(-P.turnRate * .006, -.016, .016) * runK);
    fov = damp(fov, lerp(lerp(51, 58, tight), 45, aim) + runK * 6 + jetK * 5 + carK * (2 + 8 * (ct?.speed01 || 0)), 4, dt); setFov(fov + C.fovAdd);
    // fade out the suit when the camera is squeezed against it
    const near = cam.position.distanceTo(tmp.copy(pivS)) ; P.object.visible = !(near < .55 && !P.seated);
  }
  C.fovAdd = 0; C.setFov = f => { fov = f; };
  function setFov(f) { const a = cam.aspect < 1 ? lerp(1, 1.35, clamp((1 - cam.aspect) / .5, 0, 1)) : 1; f = Math.min(95, f * a); if (Math.abs(cam.fov - f) > .01) { cam.fov = f; cam.updateProjectionMatrix(); } }

  // ---------- cinematic camera: keys [{t,pos:[x,y,z],look:[x,y,z],fov,rel:'player'|Object3D|undefined,cut}] ; null returns to gameplay with a blend
  let cine = null, back = null;
  const toW = (a, rel, o) => { const v = a?.isVector3 ? o.copy(a) : a?.isObject3D ? a.getWorldPosition(o) : o.set(...a); if (rel === 'player') { const s = Math.sin(P.yaw), c = Math.cos(P.yaw), x = v.x, z = v.z; v.set(P.pos.x + x * c + z * s, P.pos.y + v.y, P.pos.z - x * s + z * c); } else if (rel?.isObject3D) rel.localToWorld(v); else if (rel === 'ground') v.y += P.groundAt(v.x, v.z, 1e4); return v; };
  C.cine = (ks, { loop = false, onDone = null, blendOut = 1.4, hand = 1, ease = true } = {}) => {
    if (!ks) { if (cine) { const d = cine.onDone; back = { t: 0, T: cine.blendOut, p: cam.position.clone(), q: cam.quaternion.clone(), f: cam.fov }; cine = null; C.cineOn = false; first = back.T <= 0; d?.(false); G.events.emit('cine', false); } return Promise.resolve(); }
    back = null; C.cineOn = true; G.events.emit('cine', true); return new Promise(r => { cine = { ks, t: 0, loop, blendOut, hand, ease, onDone: v => { onDone?.(v); r(v); } }; });
  };
  const cr1 = (a, b, c, d, u) => .5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u), kp = [0, 0, 0, 0].map(() => new V3()), kl = [0, 0, 0, 0].map(() => new V3());
  function cineUpdate(dt) {
    const c = cine, K = c.ks; c.t += dt; const T = K.at(-1).t; if (c.t >= T && T > 0) { if (c.loop) c.t %= T; else if (!c.fin) { c.fin = true; const d = c.onDone; c.onDone = null; if (!c.hold) { c.onDone = d; C.cine(null); return follow(dt); } } }
    let i = 0; while (i < K.length - 2 && c.t >= K[i + 1].t) i++; const a = K[i], b = K[Math.min(i + 1, K.length - 1)]; let u = b.t > a.t ? clamp((c.t - a.t) / (b.t - a.t), 0, 1) : 0; const A = i > 0 && !a.cut ? K[i - 1] : a, B = i + 2 < K.length && !K[i + 2].cut ? K[i + 2] : b; if (b.cut) u = 0; if (c.ease && K.length === 2) u = u * u * (3 - 2 * u);
    [A, a, b, B].forEach((k, j) => { toW(k.pos, k.rel, kp[j]); toW(k.look, k.lookRel ?? k.rel, kl[j]); });
    for (const e of ['x', 'y', 'z']) { cam.position[e] = cr1(kp[0][e], kp[1][e], kp[2][e], kp[3][e], u); look3[e] = cr1(kl[0][e], kl[1][e], kl[2][e], kl[3][e], u); }
    cam.up.set(0, 1, 0); cam.lookAt(look3); nT += dt; const hh = .0026 * c.hand * C.shake; shakeCam(dt); cam.rotateX(nz(nT * .8, 1) * hh); cam.rotateY(nz(nT * .7, 2) * hh); cam.rotateZ((a.roll ?? 0) * (1 - u) + (b.roll ?? 0) * u + nz(nT * .6, 3) * hh * .6);
    const f = lerp(a.fov ?? 45, b.fov ?? a.fov ?? 45, u); setFov(f); P.object.visible = cam.position.distanceToSquared(P.pos) < 62500; if (a.dof || b.dof) G.post?.set?.({ dof: { on: true, focus: cam.position.distanceTo(look3), aperture: a.dof ?? b.dof } });
  }

  // ---------- photo mode
  C.ph = { yaw: 0, pitch: .1, dist: 3.2, fov: 40, roll: 0, off: new V3(), focus: 0, aperture: 0, hour: null };
  function photo(on) {
    on = !!on; if (on === !!C.photoOn || (on && (C.cineOn || P.dead))) return; C.photoOn = on; const ph = C.ph;
    if (on) { Object.assign(ph, { yaw: C.yaw, pitch: C.pitch, dist: Math.max(1.6, dist), fov: cam.fov, roll: 0, hour0: G.time.hour, scale0: G.time.scale, aperture: .35 }); ph.off.set(0, 0, 0); G.time.scale = 0; if (C.locked) document.exitPointerLock?.(); }
    else { G.time.scale = ph.scale0 ?? 1; G.time.hour = ph.hour0 ?? G.time.hour; G.post?.set?.({ dof: { on: false, focus: 10, aperture: 0 } }); first = true; }
    document.body.classList.toggle('photo', on); G.events.emit('photo', on);
  }
  C.photo = photo;
  function photoUpdate(dt) { // drag orbits, WASD/QE slide, wheel dollies, [ ] time of day, - = fov, , . focus, Z X roll
    const ph = C.ph, k = c => keys.has(c) ? 1 : 0; ph.yaw -= input.look.x; ph.pitch = clamp(ph.pitch + input.look.y, -1.2, 1.4); input.look.x = input.look.y = 0;
    ph.fov = clamp(ph.fov + (k('Equal') - k('Minus')) * -24 * dt, 12, 90); ph.roll += (k('KeyX') - k('KeyZ')) * .5 * dt; G.time.hour = ((G.time.hour + (k('BracketRight') - k('BracketLeft')) * 2.4 * dt) % 24 + 24) % 24; if (ph.hour != null) { G.time.hour = ph.hour; ph.hour = null; }
    const sy = Math.sin(ph.yaw), cy = Math.cos(ph.yaw), cp = Math.cos(ph.pitch), v = 1.6 * dt * Math.max(1, ph.dist * .4), f = input.move.y * v, s = input.move.x * v; ph.off.x += sy * f - cy * s; ph.off.z += cy * f + sy * s; ph.off.y += (k('KeyE') - k('KeyQ')) * v; if (ph.off.length() > 14) ph.off.setLength(14);
    piv.copy(P.pos).add(ph.off); piv.y += 1.25; dirv.set(-sy * cp, Math.sin(ph.pitch), -cy * cp); const d = castCam(piv, dirv, ph.dist); cam.position.copy(piv).addScaledVector(dirv, d); const gy = P.groundAt(cam.position.x, cam.position.z, P.pos.y, 2) + .12; if (cam.position.y < gy) cam.position.y = gy; cam.up.set(0, 1, 0); cam.lookAt(piv); cam.rotateZ(ph.roll); setFov(ph.fov); ph.focus = clamp(ph.focus + (k('Period') - k('Comma')) * 3 * dt, -.9 * d, 60); G.post?.set?.({ dof: { on: ph.aperture > .01, focus: Math.max(.3, d + ph.focus), aperture: ph.aperture } }); P.object.visible = true;
  }

  // ================================================================ frame
  const bp = new V3(), bq = new THREE.Quaternion();
  C.update = dt => {
    readInput(Math.max(dt, G.time.dt));
    if (dt > 0 && !C.photoOn) { if (!P.seated) move(dt); else { P.vel.set(0, 0, 0); P.speed = 0; } interact(dt); P.animate(dt); }
    else if (C.photoOn) { interact(0); P.animate(0); }
    const cd = C.photoOn ? G.time.dt : dt; if (G.fixedCam) { input.look.x = input.look.y = 0; return; }
    if (C.photoOn) photoUpdate(cd); else if (cine) cineUpdate(dt); else {
      if (dt <= 0 && !first) { input.look.x = input.look.y = 0; return; } follow(dt);
      if (back) { back.t += dt; const u = sstep(0, back.T, back.t); if (u >= 1) back = null; else { bp.copy(cam.position); bq.copy(cam.quaternion); cam.position.lerpVectors(back.p, bp, u); cam.quaternion.slerpQuaternions(back.q, bq, u); setFov(lerp(back.f, fov, u)); } }
    }
    cam.updateMatrixWorld();
  };
  C.keys = keys; C.reset = () => { first = true; };
  C.yaw = P.yaw; if (G.params.has('camyaw')) C.yaw = +G.params.get('camyaw') * Math.PI / 180; if (G.params.has('campitch')) C.pitch = +G.params.get('campitch') * Math.PI / 180;
  G.events.on('teleport', () => { letGo(); tail = kept = null; prog = 0; first = true; C.yaw = P.yaw; }); // a job does not follow the player to another place
  if (G.params.has('fwd')) C.debugDrive({ forward: +G.params.get('fwd'), run: G.params.has('run'), walk: G.params.has('walk') });
  return C;
}
