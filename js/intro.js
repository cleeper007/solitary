// The opening: who Rodney is, why Rodney is alone, who is coming, what just fell and what is at stake. About 75 seconds, five beats.
// A beat is a list of shots. Each shot sets up everything it needs in start(), so any beat can be jumped to and the whole thing can be dropped at any moment:
// finish() is the only way out and always leaves the same playable state. Time runs on the game clock, so a hidden tab simply waits.
import * as THREE from 'three';

// ------------------------------------------------------------------ all the words
const TEXT = {
  premise: 'The ship could only lift three, so you stayed on Mars; five more people are on their way, and if nobody answers the radio by Sol 224 they fly past.',
  ill: 'There were four of us. Then Ruiz fell ill, and the only surgery was in orbit.',
  three: 'The Heron was built to lift four. By that winter it could lift three.',
  stay: 'So I stayed. It was not brave. It was subtraction.',
  heron: ['Heron', 'Someone is already on the way to you, Rodney. Eighty six sols.'],
  light: ['Rodney', 'I will leave a light on.'],
  panels: 'I kept the panels clean.',
  lit: 'I kept the light on.',
  cairn: 'House rule: a stone on the cairn before you leave. I put one there for staying.',
  mast: 'That mast is the only ear I have.',
  kettle: ['Wayfarer', 'Cairn, Wayfarer. Five of us, fourteen sols out. Put the kettle on, Rodney.'],
  cups: ['Rodney', 'It has been on since Sol 140. How do you all take it?'],
  lag: 'Half a minute later: thirteen seconds there, thirteen back', // they are 3.8 million kilometres out
  snores: ['Wayfarer', 'Hot. I should warn you, Haddad snores and Brandt sings, and we are all so looking forw'],
  ow: 'Ow. Right. Start with the noise.',
  glove: 'Glove seal. That hiss is my air, leaving.',
  down: 'And the mast is down. No mast, no radio.',
  stakes: 'If they have not heard from me by Sol 224, they fly past. Twelve sols, then.',
  gist: ['Sol 212', 'Seventy two sols ago the last ship home could lift three, so Rodney stayed behind to mind Cairn Station alone.',
    'Five more are on their way, but something has just come apart in the sky: the mast is down and the radio is dead. If they hear nothing by Sol 224, they fly past.'],
  next: ['Space: next', 'Tap: next'], all: ['Hold to skip', 'Hold to skip'], go: ['Space to begin', 'Tap to begin'],
};

const CSS = `
.intro{position:absolute;inset:0;z-index:30;overflow:hidden;--bar:clamp(34px,9vh,96px)}
.intro .bar{position:absolute;left:0;right:0;height:var(--bar);background:rgb(12,8,5);transition:transform 1.2s cubic-bezier(.3,0,.2,1)}
.intro .bar.t{top:0;transform:translateY(-100%)}.intro .bar.b{bottom:0;transform:translateY(100%)}
.intro.on .bar{transform:none}
.intro .sol{position:absolute;left:clamp(20px,5vw,84px);top:calc(var(--bar) + clamp(14px,4vh,44px));font:300 clamp(40px,7.4vh,82px)/1 var(--book);letter-spacing:-.035em;text-shadow:0 2px 30px rgba(var(--shade),.55),0 1px 3px rgba(var(--shade),.6);transition:opacity .7s}
.intro .sol small{display:block;font:400 clamp(14px,2.1vh,19px)/1.4 var(--book);letter-spacing:0;margin-top:.5em;color:rgba(241,234,220,.9)}
.intro .sol.gone,.intro .sub.gone{opacity:0}
.intro .sub{position:absolute;left:50%;bottom:calc(var(--bar) + clamp(8px,2.4vh,26px));transform:translateX(-50%);width:max-content;max-width:min(760px,90vw);text-align:center;text-wrap:balance;font:400 calc(clamp(18px,2.9vh,27px)*var(--ts)*var(--sub,1))/1.42 var(--book);padding:12px 44px;text-shadow:0 1px 2px rgba(var(--shade),1),0 0 14px rgba(var(--shade),.9);transition:opacity .22s}
.intro .sub::before{content:"";position:absolute;inset:-18px -30px;z-index:-1;background:radial-gradient(ellipse closest-side,rgba(var(--shade),.56),rgba(var(--shade),.4) 45%,rgba(var(--shade),.14) 78%,transparent)}
.intro .sub b{display:block;font:400 calc(clamp(13px,1.9vh,16px)*var(--ts)*var(--sub,1))/1.5 var(--ui);color:var(--teal)}
.intro .sub.us b{color:var(--lime)}
.intro .sub i{color:rgba(241,234,220,.45);letter-spacing:.06em}
.intro .hint{position:absolute;right:clamp(16px,3vw,44px);bottom:0;height:var(--bar);display:flex;align-items:center;gap:16px;font-size:14px;color:rgba(241,234,220,.72)}
.intro .hint span+span{position:relative;padding:4px 0}
.intro .hint u{position:absolute;left:0;right:0;bottom:0;height:2px;background:var(--lime);transform:scaleX(0);transform-origin:0 0}
.intro .gist{position:absolute;inset:0;display:grid;align-content:center;padding:0 clamp(24px,10vw,170px);background:rgb(14,9,6);transition:opacity .5s}
.intro .gist.gone{opacity:0;pointer-events:none}
.intro .gist h2{font:300 clamp(40px,8vh,84px)/1 var(--book);letter-spacing:-.035em;margin-bottom:.45em}
.intro .gist p{font:400 calc(clamp(18px,3vh,24px)*var(--ts))/1.55 var(--book);max-width:34em;text-wrap:pretty}
.intro .gist p+p{margin-top:.8em}
.intro .gist .go{margin-top:1.8em;font:400 14px/1.4 var(--ui);color:rgba(241,234,220,.65)}
@media (max-width:620px){.intro .sub{padding:10px 20px;width:94vw}}
@media (max-height:640px){.title .cairn{width:34px;margin-bottom:8px}#ui .title h1{font-size:clamp(56px,15vh,92px);margin-bottom:.16em}.title .say{font-size:calc(16px*var(--ts));margin-bottom:12px;max-width:36em}.title nav{min-height:0}.title .lnk{padding:5px 0;min-height:40px}}
`;

let DECK = 3.1; // height of the launch deck; taken from js/sites.js when its stage is there
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const SITE = { x: 170, z: 70 }, SPAWN = { x: -11, z: 34, yaw: Math.atan2(11, -25) }, SPLINTER = { x: 250, z: -110 };

export function createIntro(G, U, { sync = () => {} } = {}) {
  const I = { busy: false, phase: null, TEXT };
  const M = () => G.missions, gy = (x, z) => G.terrain?.height?.(x, z) ?? 0, at = (x, h, z) => [x, gy(x, z) + h, z];
  const quiet = (f, what = '') => { try { return f(); } catch (e) { console.warn('[intro]', what, e); } }; // nothing decorative may stop the story
  const sfx = (n, o) => quiet(() => G.audio?.play?.(n, o)), W = (k, v) => quiet(() => G.world?.setState?.(k, v)), post = o => G.post?.set?.(o), shake = k => G.controller?.addTrauma?.(k);
  const has = (kind, n) => !!G.audio?.names?.[kind]?.includes?.(n), pl = () => G.player;
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);

  // ------------------------------------------------------------------ overlay
  const h = U.h, isTouch = () => +document.body.classList.contains('touch');
  const el = { sol: h('div.sol.gone'), sub: h('div.sub.gone', { 'aria-live': 'polite' }), hint: h('div.hint'), gist: h('div.gist.gone') };
  const root = h('div.intro', h('div.bar.t'), h('div.bar.b'), el.sol, el.sub, el.hint, el.gist); const fill = h('u');
  let solT = 0, subT = 0;
  const title = (a, b, d = 3.4) => { el.sol.replaceChildren(a, b ? h('small', b) : ''); el.sol.classList.remove('gone'); solT = d; };
  const say = (k, d = 9) => { if (!U.settings.subtitles && k !== 'stakes') return; const t = TEXT[k], who = Array.isArray(t) ? t[0] : null; el.sub.replaceChildren(who ? h('b', who) : '', who ? t[1] : t); el.sub.classList.toggle('us', who === 'Rodney'); el.sub.classList.remove('gone'); subT = d; };
  const hush = () => { subT = solT = 0; el.sub.classList.add('gone'); el.sol.classList.add('gone'); };
  const voice = (sec, vol = 1) => { if (has('play', 'voice')) sfx('voice', { len: sec, vol }); else sfx('transmission', { vol }); };

  // ------------------------------------------------------------------ models: only what nobody else builds, all removed at the end
  const group = new THREE.Group(); group.name = 'intro'; const trash = [];
  const keep = o => (trash.push(o), o), std = (c, r = .7, m = 0, x = {}) => keep(new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...x }));
  const mesh = (g, m, x, y, z, par) => { const o = new THREE.Mesh(keep(g), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; par.add(o); return o; };
  const cyl = (a, b, l, n = 20) => new THREE.CylinderGeometry(a, b, l, n), box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
  const strut = (a, b, r, m, par) => { const o = mesh(cyl(r, r, a.distanceTo(b), 8), m, 0, 0, 0, par); o.position.copy(a).lerp(b, .5); o.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); return o; };
  let ship = null, stone = null, trail = null;

  function skin() { // panel lines, teal bands, a name and some winter
    const c = document.createElement('canvas'); c.width = 2048; c.height = 512; const x = c.getContext('2d'); let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
    x.fillStyle = '#cdc4b2'; x.fillRect(0, 0, 2048, 512); for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { const v = 196 + r() * 16; x.fillStyle = `rgb(${v + 6},${v - 2},${v - 20})`; x.fillRect(i * 128 + 2, j * 128 + 2, 124, 124); }
    x.fillStyle = '#1b2c5c'; x.fillRect(0, 372, 2048, 46); x.fillRect(0, 430, 2048, 8); x.fillStyle = '#2b2d30'; x.fillRect(0, 478, 2048, 34);
    x.fillStyle = 'rgba(40,30,22,.5)'; for (let i = 0; i < 16; i++) for (let k = 0; k < 9; k++) { x.fillRect(i * 128 + 8, k * 56 + 10, 3, 3); x.fillRect(i * 128 + 118, k * 56 + 10, 3, 3); } x.fillStyle = 'rgba(30,22,16,.62)'; for (let i = 0; i < 16; i++) x.fillRect(i * 128, 0, 2, 512); for (let j = 1; j < 4; j++) x.fillRect(0, j * 128, 2048, 2);
    x.fillStyle = '#26282b'; x.font = '700 104px B612, sans-serif'; x.textAlign = 'center'; for (const k of [512, 1536]) { x.fillText('HERON', k, 330); } x.font = '700 30px B612, sans-serif'; for (const k of [90, 1110]) x.fillText('CAIRN TWO', k + 40, 468);
    { const X = 1746, Y = 246, H = 100, W = 150, cw = W * .4; x.font = '700 58px B612, sans-serif'; x.fillText('NASA', X + W / 2, 228); // the flag: the cabin is wider per pixel than it is tall, so 1.5 here reads as 1.9
      for (let i = 0; i < 13; i++) { x.fillStyle = i % 2 ? '#e6e3da' : '#99202c'; x.fillRect(X, Y + i * H / 13, W, H / 13 + .5); } x.fillStyle = '#1b2c5c'; x.fillRect(X, Y, cw, H * 7 / 13);
      x.fillStyle = '#e6e3da'; for (let j = 0; j < 9; j++) for (let i = j % 2; i < 11; i += 2) { x.beginPath(); x.arc(X + cw * (i + 1) / 12, Y + H * 7 / 13 * (j + 1) / 10, 1.7, 0, 7); x.fill(); } }
    for (let i = 0; i < 90; i++) { const X = r() * 2048, Y = r() * 380, L = 40 + r() * 190, g = x.createLinearGradient(0, Y, 0, Y + L); g.addColorStop(0, `rgba(122,76,46,${.08 + r() * .2})`); g.addColorStop(1, 'rgba(122,76,46,0)'); x.fillStyle = g; x.fillRect(X, Y, 3 + r() * 16, L); }
    const t = keep(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = THREE.RepeatWrapping; return t;
  }
  function buildShip() { // the top half of the Heron: cabin, a ring of tanks with one missing, one engine. Origin at the deck it stands on
    const g = new THREE.Group(), bone = std(0xc9c0ae, .62), dark = std(0x2b2d30, .6, .2), teal = std(0x1b2c5c, .55), alu = std(0x9a9890, .4, .85), foil = std(0xa88a58, .34, .9), glass = std(0x0b0d10, .12, .4, { emissive: 0xffcf94, emissiveIntensity: 1.1 });
    const wrap = std(0xffffff, .62, .04, { map: skin() });
    mesh(cyl(1.62, 1.78, 2.1, 40).translate(0, 0, 0), wrap, 0, 2.55, 0, g); // cabin
    const nose = [[1.62, 0], [1.56, .2], [1.36, .46], [1.02, .7], [.62, .84], [.58, .86]].map(p => new THREE.Vector2(...p)); mesh(new THREE.LatheGeometry(nose, 40), bone, 0, 3.6, 0, g);
    mesh(cyl(.56, .6, .3, 28), dark, 0, 4.58, 0, g); mesh(new THREE.TorusGeometry(.5, .06, 10, 28).rotateX(Math.PI / 2), alu, 0, 4.74, 0, g); mesh(cyl(1.8, 1.86, .16, 40), dark, 0, 1.44, 0, g); mesh(cyl(1.2, .74, .6, 32), foil, 0, 1.1, 0, g);
    for (const a of [-.42, .42, Math.PI - .42, Math.PI + .42]) { const w = new THREE.Group(); w.position.set(Math.sin(a) * 1.625, 3.12, Math.cos(a) * 1.625); w.rotation.y = a; g.add(w); mesh(box(.62, .46, .1), dark, 0, 0, 0, w); const p = mesh(box(.48, .32, .03), glass, 0, 0, .05, w); p.castShadow = false; }
    { const w = new THREE.Group(); w.position.set(1.66, 2.5, 0); w.rotation.y = Math.PI / 2; g.add(w); mesh(box(.98, 1.42, .1), dark, 0, 0, 0, w); mesh(box(.84, 1.28, .08), bone, 0, 0, .04, w); mesh(box(.4, .05, .06), teal, 0, -.1, .1, w); } // hatch
    for (let i = 0; i < 4; i++) { // the tank lost to the winter is the empty cradle
      const a = i * Math.PI / 2 + Math.PI / 4, c = V(Math.sin(a) * 1.72, .98, Math.cos(a) * 1.72); for (const dy of [.34, -.34]) { const r = mesh(new THREE.TorusGeometry(.73, .04, 8, 28).rotateX(Math.PI / 2), alu, c.x, c.y + dy, c.z, g); r.visible = i !== 2 || dy < 0; }
      if (i !== 2) { const t = mesh(new THREE.CapsuleGeometry(.68, .5, 10, 28), i % 2 ? bone : foil, c.x, c.y, c.z, g); mesh(cyl(.69, .69, .12, 28), teal, c.x, c.y, c.z, g); t.castShadow = true; mesh(cyl(.07, .07, .5, 10), dark, c.x * .86, c.y + 1, c.z * .86, g); }
      strut(V(Math.sin(a) * .9, 1.4, Math.cos(a) * .9), V(Math.sin(a) * 1.72, .3, Math.cos(a) * 1.72), .035, alu, g); mesh(box(.2, .2, .2), dark, Math.sin(a) * 1.84, 2.95, Math.cos(a) * 1.84, g); for (const k of [-1, 1]) { const q = mesh(cyl(.035, .07, .14, 10), alu, Math.sin(a + k * .09) * 1.9, 2.95, Math.cos(a + k * .09) * 1.9, g); q.rotation.set(Math.PI / 2, 0, -a - k * 1.2); } }
    const bell = [[.16, .3], [.2, .12], [.3, -.08], [.42, -.34], [.5, -.62], [.53, -.84]].map(p => new THREE.Vector2(...p)); mesh(new THREE.LatheGeometry(bell, 32), std(0x3a3634, .38, .85, { side: THREE.DoubleSide }), 0, .5, 0, g);
    const hot = keep(new THREE.MeshBasicMaterial({ color: 0x000000 })); const disc = mesh(new THREE.CircleGeometry(.44, 28).rotateX(Math.PI / 2), hot, 0, -.18, 0, g); disc.castShadow = false;
    strut(V(.9, 4.1, -.6), V(1.2, 5.3, -.8), .016, alu, g); strut(V(-.8, 4.15, .5), V(-.8, 4.9, .5), .02, alu, g); const dish = mesh(new THREE.SphereGeometry(.3, 24, 8, 0, 7, 0, .9), bone, -.8, 4.72, .5, g); dish.rotation.x = Math.PI; dish.material = std(0xc9c0ae, .5, 0, { side: THREE.DoubleSide });
    // the flame once it is too high for the ground effects
    const flame = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { k: { value: 0 }, t: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec2 u; uniform float k,t; void main(){ float y=1.-u.y, x=abs(u.x-.5)*2., w=.10+.55*pow(y,.6); float a=exp(-pow(x/w,2.)*3.)*exp(-y*3.4)*smoothstep(0.,.02,y)*(.9+.1*sin(t*53.+y*9.)); float c=exp(-pow(x/(w*.4),2.)*3.)*exp(-y*6.); gl_FragColor=vec4((vec3(1.,.62,.36)*a*2.2+vec3(1.,.9,.8)*c*16.)*k,1.); }' })));
    flame.frustumCulled = false; group.add(flame); g.userData = { hot, flame, glass }; group.add(g); return g;
  }
  function buildStage() { // plain launch stage, only when js/sites.js has not put the real one there
if (G.sites?.deckY !== undefined || G.scene.getObjectByName('heron')) { DECK = (G.sites?.deckY ?? gy(SITE.x, SITE.z) + 2.45) - gy(SITE.x, SITE.z); return null; } DECK = 3.1; const g = new THREE.Group(), bone = std(0xbdb3a0, .75), dark = std(0x2b2d30, .65, .2), alu = std(0x8f8b82, .45, .8), foil = std(0x9a7a4c, .4, .85);
    mesh(cyl(2.25, 2.25, .2, 8), dark, 0, DECK - .1, 0, g); mesh(cyl(1.9, 2.05, 1.5, 8), foil, 0, DECK - .95, 0, g); mesh(cyl(1.2, 1.2, .2, 24), dark, 0, DECK - 1.8, 0, g); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, s = Math.sin(a), c = Math.cos(a), f = V(s * 3.7, .12, c * 3.7); strut(V(s * 2, DECK - .3, c * 2), f, .09, bone, g); strut(V(s * 1.5 + c * .8, DECK - 1.6, c * 1.5 - s * .8), f, .05, alu, g); strut(V(s * 1.5 - c * .8, DECK - 1.6, c * 1.5 + s * .8), f, .05, alu, g); mesh(cyl(.42, .5, .1, 20), dark, f.x, .08, f.z, g); }
    for (let i = 0; i < 8; i++) mesh(box(.5, .03, .05), alu, 2.5 + i * .11, DECK - .2 - i * .36, 1.0, g); g.position.set(SITE.x, gy(SITE.x, SITE.z), SITE.z); group.add(g); return g;
  }
 
  function launch(t, wide = false) { // t = seconds since ignition; the ground effects are the landing's, played as a take-off
    const a = Math.max(0, t - .9), y = .7 * a * a + .02 * a * a * a, g0 = gy(SITE.x, SITE.z), tip = -.9 * smooth(5, 15, t), s = ship;
    s.position.set(SITE.x - 34 * smooth(6, 20, t) * (t / 12), g0 + DECK + y, SITE.z + 6 * smooth(6, 20, t)); s.rotation.set(0, .5 + t * .02, tip * .35, 'ZYX'); const k = smooth(0, .5, t); s.userData.hot.color.setRGB(14 * k, 8.5 * k, 4.6 * k); s.userData.glass.emissiveIntensity = 1.1;
    const f = s.userData.flame, L = 9 + Math.min(26, y * .25), far = smooth(7, 18, y) * k; f.visible = far > .01; f.scale.set(L * .34, L, 1); f.material.uniforms.k.value = far; f.material.uniforms.t.value = t; const d = V(0, -1, 0).applyQuaternion(s.quaternion); f.position.copy(s.position).addScaledVector(d, L * .5 + .3); const c = G.camera.position; f.up = d; f.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(...(() => { const yy = d.clone().negate(), zz = c.clone().sub(f.position); zz.addScaledVector(yy, -zz.dot(yy)).normalize(); return [yy.clone().cross(zz), yy, zz]; })()));
    if (t > 0) { const up = y < 24, sheet = wide ? 11 + (t - 4.9) * .7 : -8.5 + Math.min(2.1, t * .5); quiet(() => G.fx?.landing?.(sheet, V(SITE.x, g0, SITE.z), { height: up ? DECK - 1.15 + y : 3000, nozzleY: .8, ring: 0, engines: 1, nozzle: .5 })); // sheet: how far the ground dust has got
      const v = { pos: s.position }; quiet(() => { G.audio?.set?.('throttle', k); G.audio?.loop?.(has('loop', 'launch') ? 'launch' : 'retro', true, { ...v, vol: 1 }); }); }
  }
  function noShip() { quiet(() => G.fx?.landing?.(null)); for (const n of ['launch', 'retro']) quiet(() => G.audio?.loop?.(n, false)); if (ship) { ship.visible = false; ship.userData.flame.visible = false; } }

  function buildTrail() { // the Splinter: the one piece that burns the wrong colour
    const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24 * 6), 3)); const uv = [], ix = []; for (let i = 0; i < 24; i++) { uv.push(i / 23, 0, i / 23, 1); if (i < 23) { const o = i * 2; ix.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); } } g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
    const m = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { k: { value: 1 }, hot: { value: 1 }, t: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 u; uniform float k,hot,t; float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec4 a=fract(sin(vec4(dot(i,vec2(127.1,311.7)),dot(i+vec2(1,0),vec2(127.1,311.7)),dot(i+vec2(0,1),vec2(127.1,311.7)),dot(i+vec2(1,1),vec2(127.1,311.7))))*43758.5); return mix(mix(a.x,a.y,f.x),mix(a.z,a.w,f.x),f.y); }
      void main(){ float y=abs(u.y-.5)*2., s=u.x, q=n(vec2(s*38.,u.y*5.))*.6+n(vec2(s*90.,u.y*9.+3.))*.4; float smoke=smoothstep(1.,.25,y+(q-.5)*.9)*smoothstep(0.,.3,s)*.62*k; float c=exp(-y*y*14.)*pow(s,7.)*hot, e=exp(-y*y*3.)*pow(s,1.5)*max(hot,k*.35);
      vec3 col=vec3(.34,.27,.21)*smoke*.9+vec3(.05,1.,.84)*e*2.+vec3(.75,1.,.95)*c*22.; gl_FragColor=vec4(col,smoke*(1.-c)); }` }));
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 5; group.add(o); const gm = keep(new THREE.SpriteMaterial({ map: glowTex(), color: 0x6fffe2, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); const head = new THREE.Sprite(gm); group.add(head); const puffs = [...Array(9)].map((_, k) => { const p = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: gm.map, color: k % 3 ? 0xa9835f : 0x8f6c4e, depthWrite: false, transparent: true, opacity: 0 }))); p.visible = false; group.add(p); return p; }); return { o, m, head, puffs }; /* no real light: one more would recompile every material in the scene */
  }
  function glowTex() { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); for (let i = 0; i <= 12; i++) { const u = i / 12; g.addColorStop(u, `rgba(255,255,255,${(Math.exp(-5 * u * u) * (1 - u) ** 1.2).toFixed(3)})`); } x.fillStyle = g; x.fillRect(0, 0, 128, 128); return keep(new THREE.CanvasTexture(c)); }
  const A = V(40, 620, -900), B = V(170, 250, -470), E = V(SPLINTER.x, 0, SPLINTER.z), pa = V(0, 0, 0), pb = V(0, 0, 0), side = V(0, 0, 0);
  const arc = (s, out) => { const k = 1 - s; return out.set(0, 0, 0).addScaledVector(A, k * k).addScaledVector(B, 2 * k * s).addScaledVector(E, s * s); };
  function splinter(s, after) { // s 0..1 along the fall, after = seconds since it hit
    const P = trail.o.geometry.attributes.position, c = G.camera.position; E.y = gy(E.x, E.z); const s1 = clamp(s), s0 = Math.max(0, s1 - .62); for (let i = 0; i < 24; i++) { const q = lerp(s0, s1, i / 23); arc(q, pa); arc(Math.min(1, q + .01), pb); if (q > .985) { arc(q - .01, pb); pb.sub(pa).negate(); } else pb.sub(pa); side.copy(pb).cross(pa.clone().sub(c)).normalize(); const w = lerp(22, 2.2, (i / 23) ** .5) * lerp(1, .55, s1); P.setXYZ(i * 2, pa.x + side.x * w, pa.y + side.y * w, pa.z + side.z * w); P.setXYZ(i * 2 + 1, pa.x - side.x * w, pa.y - side.y * w, pa.z - side.z * w); }
    P.needsUpdate = true; arc(s1, pa); const live = s > 0 && s < 1, dying = after > 0 ? Math.exp(-after * .55) : 0; trail.m.uniforms.hot.value = live ? 1 : 0; trail.m.uniforms.k.value = s > 0 ? Math.exp(-after * .25) : 0; trail.o.visible = s > 0; trail.head.visible = live || dying > .03; trail.head.position.copy(pa).y += after > 0 ? 6 : 0; const r = live ? lerp(130, 80, s1) : 150 * dying + 40; trail.head.scale.set(r, r, 1); trail.head.material.color.setRGB(.25, 1, .85).multiplyScalar(live ? 2.3 : 2.4 * dying);
    trail.puffs.forEach((p, k) => { p.visible = after > 0; if (!p.visible) return; const u = 1 - Math.exp(-after * (.9 + k * .05)), up = k / 8, w = (16 + 20 * up + 10 * (k % 2)) * (.35 + u); p.position.set(E.x + (k % 3 - 1) * 7 * u, E.y + 3 + up * 46 * u, E.z); p.scale.set(w, w, 1); p.material.opacity = .8 * smooth(0, .15, after) * (1 - .4 * up); });
  }
  const clear = () => { noShip(); if (trail) { trail.o.visible = trail.head.visible = false; for (const p of trail.puffs) p.visible = false; } if (stone) stone.removeFromParent(); stone = null; for (const e of emit.splice(0)) quiet(() => e.stop?.()); quiet(() => G.audio?.loop?.('radio_static', false)); quiet(() => G.audio?.loop?.('vent', false)); };
  const emit = [];

  // ------------------------------------------------------------------ camera: keys are [seconds, pos, look, fov]. The first one is applied at once so a cut never shows a wrong frame
  function cam(...k) {
    const C = G.controller, a = G.camera.aspect || 1.78, own = a < 1 ? lerp(1, 1.35, clamp((1 - a) / .5)) : 1, wide = f => Math.min(Math.max(84, f), 2 * Math.atan(Math.tan(f * Math.PI / 360) * clamp(1.5 / a, 1, 2.8)) * 180 / Math.PI) / own; // narrow screens keep the sides of the picture
    const keys = k.map(([t, pos, look, fov]) => ({ t, pos, look, fov: wide(fov) })); const z = keys.at(-1); if (keys.length === 1) keys.push({ ...z, t: 60 }); else keys.push({ ...z, t: z.t + 60 });
    C?.cine?.(keys, { blendOut: shot() === SH.hand && !U.settings.calm ? 1.3 : 0, hand: U.settings.calm ? 0 : .8, ease: false })?.catch?.(() => {}); const q = G.camera, f = keys[0], xyz = v => v.isObject3D ? v.position.toArray() : v.isVector3 ? v.toArray() : v; q.position.set(...xyz(f.pos)); q.up.set(0, 1, 0); q.lookAt(...xyz(f.look)); q.fov = Math.min(95, f.fov * own); q.updateProjectionMatrix(); q.updateMatrixWorld(); G.post?.cut?.();
  }
  const rel = (f, s, u) => { const p = pl().pos, y = pl().yaw; return [p.x + Math.sin(y) * f + Math.cos(y) * s, p.y + u, p.z + Math.cos(y) * f - Math.sin(y) * s]; }; // ahead, to her left, up
  const stand = (x, z, yaw) => { const p = pl(); p.stop?.(.01); p.model && (p.model.position.y = 0); p.teleport(x, null, z, yaw); p.vel.set(0, 0, 0); };
  const time = (sol, hour) => { G.time.sol = sol; G.time.hour = hour; G.sky?.refresh?.(); };
  const settle = () => quiet(() => G.world?.update?.(6), 'world'); // the mast and the panels ease into place over seconds: put them there now
  function station(ok) { for (let i = 0; i < 8; i++) W('panel_' + i, ok ? 'ok' : [1, 2, 4, 6, 7].includes(i) ? 'scattered' : 'dusty'); for (let i = 0; i < 3; i++) W('breach_' + i, ok ? 'patched' : 'open'); for (let i = 0; i < 6; i++) W('planter_' + i, ok ? .8 : 0); W('mast', ok ? 'up' : 'fallen'); W('lights', 1); W('grow', ok ? 1 : 0); settle(); }
  const face = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
  const walk = v => { const p = pl(); p.vel.set(Math.sin(p.yaw) * v, 0, Math.cos(p.yaw) * v); };
  const hit = (x, z, k, o = {}) => { const p = V(x, gy(x, z) + (o.y ?? 0), z); quiet(() => G.fx?.burst?.('impact', p, { scale: k, count: 90, ...o })); sfx('impact', { pos: p, vol: o.vol ?? 1 }); shake(o.shake ?? .5); };

  // ------------------------------------------------------------------ the shots. cues: [second, fn]. frame(t, dt) runs every step. in/out: fade seconds
  const east = { x: 226, z: 79 }, SH = {
    // 1. Sol 140
    stand: { d: 5.4, fade: [1.6, 0], start() { time(140, 17.62); ship.visible = true; launch(0); stand(east.x, east.z, face(east.x, east.z, SITE.x, SITE.z)); cam([0, at(233.6, 1.25, 82.6), at(190, 4.6, 73.6), 27], [7, at(232.4, 1.2, 82), at(190, 4.9, 73.6), 26]); G.audio?.music?.(has('moods', 'farewell') ? 'farewell' : 'night'); },
      cues: [[.5, () => title('Sol 140', 'Jezero Crater, Mars', 4.6)], [1.5, () => say('ill')]] },
    light: { d: 3.9, start() { time(140, 17.64); ship.visible = true; const q = at(SITE.x + 15, .5, SITE.z + 9.5); cam([0, q, at(SITE.x, 4.3, SITE.z), 38], [5, at(SITE.x + 15.6, .6, SITE.z + 9.9), at(SITE.x, 5.4, SITE.z), 38]); say('three'); }, cues: [[1.1, () => shake(.3)]], frame(t) { launch(t - 1); if (t > 1) shake(.03); } },
    stay: { d: 3.8, start() { time(140, 17.66); ship.visible = true; stand(east.x, east.z, face(east.x, east.z, SITE.x, SITE.z)); pl().play?.('look_up', { hold: true }); cam([0, rel(2.5, 1.05, 1.42), rel(0, -.12, 1.62), 33], [5, rel(2.2, .9, 1.45), rel(0, -.1, 1.66), 32]); say('stay'); }, frame(t) { launch(t + 3.4); } },
    gone: { d: 5.0, start() { time(140, 17.7); ship.visible = true; stand(east.x, east.z, face(east.x, east.z, SITE.x, SITE.z)); pl().play?.('look_up', { hold: true, start: 1 }); hush(); launch(4.9, true); cam([0, at(238.5, .9, 84.8), at(SITE.x, 15, 72), 47], [1.6, at(238.7, .9, 84.9), at(SITE.x - 1, 19, 72), 50], [3.4, at(238.9, .9, 85), at(SITE.x - 3, 25, 72), 56], [5.4, at(239.1, .9, 85.1), at(SITE.x - 6, 32, 72), 62]); }, cues: [[.7, () => { say('heron'); voice(3.4); }]], frame(t) { launch(t + 4.9, true); } },
    home: { d: 3.7, fade: [0, .8], ex: 1.5, start() { time(140, 17.98); noShip(); stand(151, 62.6, face(151, 62.6, 0, 8)); cam([0, at(162.5, .42, 65.2), at(145, 2.3, 60.2), 34], [6, at(162, .42, 65), at(144, 2.3, 60), 34]); hush(); }, cues: [[.6, () => say('light')]], frame() { walk(1.35); } },
    // 2. seventy two sols
    brush: { d: 3.3, fade: [.5, 0], start() { time(151, 7.5); station(true); W('panel_2', 'dusty'); settle(); stand(5.1, -26.6, Math.PI); pl().play?.('interact', { loop: true, speed: .7 }); cam([0, at(8.6, 1.25, -24.2), at(4.3, 1.25, -28.2), 36], [5, at(8.2, 1.25, -23.7), at(4.2, 1.28, -28.2), 36]); title('Sol 151', null, 2.6); }, cues: [[.5, () => say('panels')], [1.3, () => { W('panel_2', 'ok'); sfx('clean'); quiet(() => G.fx?.burst?.('sift', V(4.4, gy(4.4, -27.8) + 1.1, -27.9), { scale: .7, dir: V(-.4, 0, -1) })); }], [2.9, () => { sfx('clean'); quiet(() => G.fx?.burst?.('sift', V(5.4, gy(5.4, -27.8) + 1.1, -27.9), { scale: .7, dir: V(.4, 0, -1) })); }]] },
    window: { d: 3.2, ex: 2.5, start() { time(178, 18.95); station(true); stand(-60, -60, 0); cam([0, at(-7.6, .9, 23), at(.6, 4.0, 0), 44], [5, at(-8.1, .95, 24.6), at(.6, 4.2, 0), 44]); title('Sol 178', null, 2.6); }, cues: [[.5, () => say('lit')]] },
    stone: { d: 5.1, fade: [0, .7], start() { time(203, 17.35); station(true); const x = -96.25, z = 84.75, c = [-97, 85.2]; stand(x, z, face(x, z, ...c)); pl().play?.('interact', { speed: .55 }); cam([0, at(-94.5, 1.1, 88), at(-97.05, 1.08, 84.7), 40], [6, at(-94.7, 1.06, 88.4), at(-97.05, 1.1, 84.7), 40]); title('Sol 203', null, 2.6);
      const s = new THREE.IcosahedronGeometry(.075, 2); s.scale(1.25, .68, 1); stone = mesh(s, std(0x5a4e45, .96), 0, 0, 0, group); quiet(() => pl().attach?.(stone, 'handR', { pos: [0, 0, .05] })); }, cues: [[.4, () => say('cairn')], [2.5, () => { quiet(() => pl().detach?.(stone, group)); stone.position.set(-97, gy(-97, 85.2) + .93, 85.2); stone.rotation.set(.05, 1, 0); sfx('rock', { vol: .7 }); }]] },
    // 3. Sol 212
    mast: { d: 2.8, fade: [.6, 0], start() { time(212, 13.4); station(true); stand(SPAWN.x, SPAWN.z, face(SPAWN.x, SPAWN.z, -16, -8)); cam([0, at(-21.6, .9, 5.5), at(-15.2, 6.3, -8), 46], [4, at(-21.9, .9, 5.9), at(-15.2, 6.7, -8), 46]); G.audio?.music?.('calm'); title('Sol 212', 'Seventy two sols alone', 4.2); }, cues: [[.5, () => say('mast')], [2.6, () => sfx('radio_beep')]] },
    kettle: { d: 4.4, start() { stand(SPAWN.x, SPAWN.z, face(SPAWN.x, SPAWN.z, -16, -8)); cam([0, at(-6.9, 1.35, 45.2), at(-12.6, 3.5, 0), 25], [6, at(-7.5, 1.3, 44.6), at(-12.8, 3.7, 0), 25]); say('kettle'); voice(3.2); } },
    cups: { d: 3.6, start() { stand(SPAWN.x, SPAWN.z, face(SPAWN.x, SPAWN.z, -16, -8)); pl().play?.('wrist_check', { hold: true }); cam([0, rel(2.5, -1.25, 1.5), rel(0, .1, 1.5), 32], [5, rel(2.3, -1.1, 1.5), rel(0, .1, 1.53), 32]); }, cues: [[.2, () => say('cups')], [3.2, () => sfx('radio_beep')]] },
    // 4. the sky
    sky: { d: 6.4, start() { time(212, 13.4); station(true); I.phase = 'before'; stand(SPAWN.x, SPAWN.z, face(SPAWN.x, SPAWN.z, -16, -8)); cam([0, at(-7.6, 1.15, 42.6), at(-13.2, 5.4, 0), 42], [2.4, at(-7.5, 1.1, 42.6), at(-13.2, 6.6, 0), 42], [6.6, at(-7.3, 1.05, 42.7), at(-13, 7.6, 0), 42]); },
      cues: [[0, () => title('', TEXT.lag, 2.2)], [.3, () => { say('snores'); voice(7); }], [1.6, () => { const c = G.camera.position; quiet(() => G.fx?.airburst?.(V(c.x - 210, c.y + 470, c.z - 1400), { dir: V(.78, -.34, .32), target: V(-2, 0, -24), boomDelay: 2.4 })); }], [2.5, () => pl().play?.('look_up', { hold: true })], [3.3, () => { shake(.2); G.audio?.music?.(null, { fade: .6 }); }], [5.7, () => shake(1)]] },
    fall: { d: 4.2, start() { time(212, 13.4); station(true); stand(SPAWN.x, SPAWN.z, SPAWN.yaw); cam([0, at(-21.9, .7, .6), at(-17.2, 5.2, -10), 60], [1.4, at(-22, .7, .7), at(-17.8, 4.6, -10), 60], [3.3, at(-22.2, .65, 1), at(-19.8, 2.5, -10), 56], [5, at(-22.3, .65, 1.1), at(-19.9, 2.4, -10), 55]); this.n = 0; if (subT <= 0) say('snores'); shake(.8); },
      cues: [[.15, () => { hit(-14.6, -10.2, 1.1, { shake: .9 }); W('mast', 'fallen'); sfx('mast_clank'); }], [.75, () => { el.sub.append(h('i', ' . . .')); subT = 1.5; sfx('radio_burst'); quiet(() => G.audio?.loop?.('radio_static', true, { vol: .9 })); }], [.9, () => { hit(-4, -31, 1.3); W('panel_0', 'scattered'); W('panel_4', 'scattered'); W('panel_1', 'scattered'); }], [1.7, () => { hit(7, -33, 1.5); for (const i of [2, 6, 7]) W('panel_' + i, 'scattered'); }], [3.15, () => { sfx('drop'); sfx('mast_clank', { rate: .8 }); shake(.7); for (let i = 1; i < 6; i++) { const k = i / 5, p = V(-16 - 7.9 * k, 0, -8 - 5.1 * k); p.y = gy(p.x, p.z) + .1; quiet(() => G.fx?.burst?.('land_hard', p, { strength: 1.4 })); } }], [3.9, () => quiet(() => G.audio?.loop?.('radio_static', true, { vol: .35 }))]],
      frame(t, dt) { if (t > .15 && t < 3.3) quiet(() => G.world?.update?.(dt * .75)); } },
    hab: { d: 2.4, start() { station(true); W('mast', 'fallen'); settle(); stand(SPAWN.x, SPAWN.z, SPAWN.yaw); cam([0, at(-12.4, 1.15, 13.2), at(-4.8, 2.1, 1), 46], [3, at(-12.7, 1.1, 13.6), at(-4.8, 2.2, 1), 46]); hush(); },
      cues: [[.12, () => { quiet(() => { const p = V(-3.6, 2.5, 3.1), d = V(-.6, .5, .8); G.fx.burst('sparks', p, { dir: d, count: 60, strength: 1.5 }); G.fx.burst('debris', p, { dir: d, count: 40, color: [.6, .57, .5] }); }); W('breach_0', 'open'); sfx('impact'); sfx('drop'); shake(1); const k = (x, y, z, dx, dz) => { const e = quiet(() => G.fx?.emitter?.('vent', { pos: V(x, y, z), dir: V(dx, .25, dz), rate: 1, scale: 1.15 })); if (e) emit.push(e); }; k(-3.55, 2.5, 3.15, -.55, .8); }], [.95, () => { hit(-10.5, 6.5, .8, { shake: .8 }); W('breach_2', 'open'); const e = quiet(() => G.fx?.emitter?.('vent', { pos: V(-8.6, 1.8, 2.6), dir: V(-.1, .3, 1), rate: 1, scale: 1 })); if (e) emit.push(e); W('lights', .2); }]] },
    splinter: { d: 3.9, start() { for (const e of emit.splice(0)) e.stop?.(); stand(SPAWN.x, SPAWN.z, face(SPAWN.x, SPAWN.z, 120, -40)); pl().play?.('look_up', { hold: true, start: 1 }); cam([0, at(-15.4, 1.35, 39.6), at(60, 15, -24), 40], [4.6, at(-15.2, 1.3, 39.4), at(60, 11, -24), 40]); this.n = 0; splinter(0, 0); sfx('meteor_entry', { vol: .7 }); },
      frame(t) { const s = clamp(t / 2.1) ** 1.25, a = t - 2.1; splinter(s, Math.max(0, a)); if (a > 0 && !this.n) { this.n = 1; quiet(() => { for (let i = 0; i < 3; i++) G.fx.burst('impact', V(E.x + i * 5 - 5, E.y, E.z), { scale: 4 + i, count: 60 }); G.sky?.flash?.({ dir: E.clone().sub(G.camera.position), color: 0x8ffbe4, intensity: 12, duration: .9, sharp: 30 }); }); } if (a > .9 && this.n === 1) { this.n = 2; sfx('sonic_boom', { vol: .8 }); shake(.8); } } },
    struck: { d: 2.2, start() { if (trail) for (const o of [trail.o, trail.head, ...trail.puffs]) o.visible = false; stand(SPAWN.x, SPAWN.z, SPAWN.yaw); cam([0, rel(3.3, 1.5, 1.05), rel(-.3, -.1, 1.25), 44], [1.2, rel(3.5, 1.6, .9), rel(0, 0, 1.0), 44]); sfx('meteor_entry', { rate: 1.6 }); },
      cues: [[.42, () => { const q = rel(-2.3, -.9, 0); hit(q[0], q[2], 1.15, { shake: 1 }); pl().play?.('stumble', { speed: .9 }); sfx('gasp'); post({ damage: .7 }); }], [1.05, () => { post({ fade: 1 }); sfx('land_hard'); quiet(() => G.audio?.loop?.('radio_static', false)); hush(); }], [1.5, () => sfx('heartbeat')], [2.2, () => sfx('heartbeat')]] },
    // 5. awake
    wake: { d: 3.2, fade: [1.5, 0], start() { begin(); cam([0, rel(-2.05, -1.15, .34), rel(.9, .25, .46), 46], [3.4, rel(-2.0, -1.25, .42), rel(.9, .25, .55), 46]); post({ damage: .85, visorFrost: .3 }); wakeAt(0, .95); leak(); sfx('wake'); sfx('alarm_low'); }, cues: [[.7, () => say('ow')], [2.2, () => sfx('alarm')]], frame: rise },
    glove: { d: 2.7, start() { wakeAt(5.4, .85); cam([0, rel(2.3, 1.5, .55), rel(.3, .15, .58), 40], [3.2, rel(2.2, 1.6, .62), rel(.28, .12, .8), 42]); say('glove');}, frame: rise },
    wreck: { d: 3.3, start() { cam([0, at(-29, 1.9, -26), at(-11.4, 2.7, 27), 21], [5, at(-28.7, 1.9, -26.1), at(-11.4, 2.7, 27), 20]); wakeAt(7.6, 1.15); say('down'); sfx('alarm_low', { vol: .6 }); }, frame: rise },
    hand: { d: 4.7, start() { const q = U.settings.calm; cam([0, rel(-3.5, -1.0, 1.55), rel(8, .4, 1.9), 46], [q ? 60 : 5, rel(-3.25, -.55, 1.72), rel(8, 0, 1.45), 52]); say('stakes'); }, frame: rise },
  };
  const BEATS = [['stand', 'light', 'stay', 'gone', 'home'], ['brush', 'window', 'stone'], ['mast', 'kettle', 'cups'], ['sky', 'fall', 'hab', 'splinter', 'struck'], ['wake', 'glove', 'wreck', 'hand']];

  // wake_up rests on its backpack, but the clip holds the whole body a hand's breadth too high until the boots take the weight
  const LOW = .14; let rate = 1, wakeT = 0, gloveJet = null; const wakeAt = (t, r) => { wakeT = t; rate = r; pl().play?.('wake_up', { hold: true, start: t, speed: r, fadeIn: .001 }); };
  function rise(t, dt) {
    wakeT += dt * rate; const p = pl(); if (p.model) p.model.position.y = -LOW * (1 - smooth(2.5, 4.2, wakeT)) - .1 * smooth(5, 5.9, wakeT) * (1 - smooth(7.1, 8, wakeT)); /* and again on hands and knees, where the palms hang in the air */ const gone = smooth(1, 8, wakeT); post({ damage: lerp(.85, .18, gone), visorFrost: .3 * (1 - smooth(.5, 3, wakeT)) });
    const b = p.bone?.('hand.L'); if (b && gloveJet) { b.getWorldPosition(gloveJet.pos); const y = p.yaw; gloveJet.dir?.set?.(Math.cos(y) * .9, .4, -Math.sin(y) * .9); } }
  function leak() { gloveJet = quiet(() => G.fx?.emitter?.('vent', { pos: V(...rel(0, .5, .3)), dir: V(0, 1, 0), rate: .8, scale: .35 })) ?? null; if (gloveJet) emit.push(gloveJet); quiet(() => G.audio?.loop?.('vent', true, { vol: .5 })); }

  // the game proper starts here, but stands still until she is on her feet: the clock, her air and the story all wait for finish()
  let begun = false, grow0 = 1;
  function begin() { if (begun) return; begun = true; clear(); I.phase = 'after'; try { M().newGame(I.diff); } finally { W('mast', 'fallen'); W('grow', grow0); settle(); sync(); const st = M().state; if (I.busy) st.running = false; G.time.scale = 0; quiet(() => { st.said.wake0 = st.said.wake1 = 1; G.sky?.refresh?.(); }); } }

  // ------------------------------------------------------------------ running it
  let list = [], i = -1, t = 0, fired = 0, done = null, held = -1, skips = 0, ended = false, card = 0;
  const shot = () => list[i]?.s;
  function go(n) { // cut to shot n
    try { i = n; t = 0; fired = 0; const s = shot(); if (!s) return finish(); if (list[n].b !== list[n - 1]?.b) clear(); if (s.fade?.[0]) post({ fade: 1 }); else post({ fade: 0 }); post({ exposure: s.ex ?? 1 }); if (list[n].b < 4) post({ damage: 0, visorFrost: 0 }); s.start(); } catch (e) { console.warn('[intro] shot', list[n]?.k, e); broken(); }
  }
  const nextBeat = () => { if (!I.busy || ended) return; if (card) return finish(); skips++; const b = list[i]?.b ?? 0; hush(); const n = list.findIndex(x => x.b > b); if (n < 0) skips >= 3 ? gist() : finish(); else go(n); };
  function gist() { if (card || ended) return; card = .01; hush(); quiet(clear); post({ fade: 1 }); el.hint.hidden = true; el.gist.replaceChildren(h('h2', TEXT.gist[0]), h('p', TEXT.gist[1]), h('p', TEXT.gist[2]), h('p.go', TEXT.go[isTouch()])); el.gist.classList.remove('gone'); }
  const broken = () => { if (card || ended || (list[i]?.b ?? 4) === 4) return finish(); try { begin(); gist(); } catch { finish(); } }; // a shot failed: tell it in words instead
  I.skip = () => { if (!I.busy || ended) return; if (card) { if (card > .6) finish(); } else if (list[i]?.b === 4) finish(); else { quiet(begin); gist(); } };
  function finish() {
    if (ended) return; ended = true; const walked = begun && !card && list[i - 1]?.k === 'hand'; // played to the end: she is standing where the camera expects her
    quiet(() => { if (!begun) begin(); }, 'new game'); quiet(clear); hush(); const p = pl(), C = G.controller;
    quiet(() => { M().state.running = true; }); if (p) { p.stop?.(walked ? .5 : .01); if (p.model) p.model.position.y = 0; p.enabled = true; if (!walked) quiet(() => p.teleport(SPAWN.x, null, SPAWN.z, SPAWN.yaw)); p.vel?.set?.(0, 0, 0); }
    G.time.scale = 1; if (!G.params.has('hour')) G.time.hour = 13.4; post({ fade: 0, damage: .1, visorFrost: 0, exposure: 1 }); quiet(() => G.audio?.music?.(null));
    quiet(() => { if (C) { if (walked && !U.settings.calm) { C.cine(null); } else { C.cine?.(null); C.reset?.(); G.post?.cut?.(); } C.yaw = p.yaw; C.pitch = .12; } }); quiet(() => group.removeFromParent()); for (const o of trash.splice(0)) quiet(() => o.dispose?.()); ship = trail = stone = null;
    I.busy = false; I.phase = null; root.classList.remove('on'); if (card) { el.gist.classList.add('gone'); } setTimeout(() => { if (!I.busy) root.remove(); }, 1300); el.hint.hidden = true; if (skips >= 3 || card) quiet(() => G.events.emit('caption', { text: TEXT.glove, key: 'wake1' })); quiet(sync); U.sync(); done?.(); done = null;
  }
  I.run = diff => new Promise(r => {
    done = r; I.diff = diff; grow0 = G.world?.state?.grow ?? grow0; I.busy = true; I.phase = 'before'; begun = ended = false; skips = card = 0; held = -1; i = -1; list = BEATS.flatMap((b, k) => b.map(n => ({ b: k, k: n, s: SH[n] })));
    el.gist.classList.add('gone'); el.hint.hidden = false; el.hint.replaceChildren(h('span', TEXT.next[isTouch()]), h('span', TEXT.all[isTouch()], fill)); hush(); U.root.append(root); void root.offsetWidth; root.classList.add('on'); U.sync();
    try {
      if (!G.controller?.cine || !pl()) return finish(); pl().enabled = false; G.time.scale = 0; if (G.env && !G.params.has('dust')) G.env.dust = 0; post({ fade: 1 });
      const st = M().state; if (st) { st.running = false; st.flags = {}; st.found = []; st.beacons = st.beacons?.map(() => 0) ?? []; quiet(() => G.events.emit('missionsReset')); } // a run that was just abandoned must not show in the prologue
      quiet(() => { G.inventory?.items && 0; G.rover?.place?.(14, 16, 0); pl().setLamps?.(false); pl().setStatus?.(1); }); G.scene.add(group); quiet(buildStage); ship = buildShip(); trail = buildTrail(); clear(); station(true); sync(); go(0);
    } catch (e) { console.warn('[intro]', e); finish(); }
  });
  I.update = dtIn => {
    const dt = dtIn || G.time.dt || 0; if (!I.busy || ended) return;
    try {
      if (held >= 0) { held += dt; fill.style.transform = `scaleX(${clamp((held - .18) / .72)})`; if (held > .9) { held = -2; fill.style.transform = ''; return I.skip(); } }
      if (solT > 0 && (solT -= dt) <= 0) el.sol.classList.add('gone'); if (subT > 0 && (subT -= dt) <= 0) el.sub.classList.add('gone');
      if (card) { card += dt; if (card > 16) finish(); return; }
      const s = shot(); if (!s) return; t += dt; while (s.cues && fired < s.cues.length && s.cues[fired][0] <= t) quiet(s.cues[fired++][1], list[i].k); s.frame?.(t, dt);
      if (s.fade && (t < s.fade[0] + .1 || s.fade[1])) post({ fade: Math.max(1 - smooth(0, s.fade[0] || 1e-3, t), s.fade[1] ? smooth(s.d - s.fade[1], s.d - .05, t) : 0) });
      if (t >= s.d) { if (list[i + 1]?.b !== list[i].b) hush(); else if (!s.carry) { subT = Math.min(subT, .25); } go(i + 1); }
    } catch (e) { console.warn('[intro]', e); broken(); }
  };
  // one press: next beat. A long press or Escape: all of it
  const down = () => { if (I.busy && !ended && held === -1) { if (card) { if (card > .6) finish(); } else held = 0; } }, up = () => { if (held >= 0 && I.busy) { held = -1; fill.style.transform = ''; nextBeat(); } held = -1; };
  addEventListener('keydown', e => { if (!I.busy || e.repeat) return; if (e.code === 'Escape') setTimeout(I.skip, 0); /* after ui.js has had the key, or its pause menu would open on the first playable frame */ else if (['Space', 'Enter', 'KeyE'].includes(e.code)) { e.preventDefault(); down(); } }); addEventListener('keyup', e => { if (['Space', 'Enter', 'KeyE'].includes(e.code)) up(); });
  addEventListener('pointerdown', e => { if (!e.button) down(); }); addEventListener('pointerup', up); addEventListener('pointercancel', () => { held = -1; fill.style.transform = ''; }); addEventListener('blur', () => { held = -1; fill.style.transform = ''; });
  G.events.on('pointerunlock', () => { if (I.busy && document.hasFocus()) I.skip(); }); // a locked pointer swallows Escape and only tells us this way
  I.debug = { go: k => { go(list.findIndex(x => x.k === k)); }, get at() { return [list[i]?.k, +t.toFixed(2)]; }, SH, BEATS };
  return I;
}
export const PREMISE = TEXT.premise;
