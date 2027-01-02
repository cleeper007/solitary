// Heron suit materials. upgradeSuit(root,{quality,aniso}) swaps the plain glTF materials for the in-game ones and
// returns { setOxygen(0..1), setLamps(0..1), setScreen(texture|null), setDust(0..1), lod(bool) , mats }.
// Needs no assets beyond astronaut.glb: the weave detail map and the flag, NASA, name and mission markings are generated here.
import * as THREE from 'three';

function weaveTexture(n = 128, threads = 16) { // tangent-space normal (rg) + shade (b) of a plain weave with slub noise
  const h = new Float32Array(n * n), p = n / threads; let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const wa = Array.from({ length: threads }, () => .82 + .36 * rnd()), we = Array.from({ length: threads }, () => .82 + .36 * rnd());
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = Math.floor(x / p), j = Math.floor(y / p), u = x / p - i - .5, v = y / p - j - .5, over = (i + j) & 1;
    const warp = Math.sqrt(Math.max(0, 1 - 3.6 * u * u)) * (over ? 1 - 1.1 * v * v : .45 + 1.1 * v * v) * wa[i];
    const weft = Math.sqrt(Math.max(0, 1 - 3.6 * v * v)) * (over ? .45 + 1.1 * u * u : 1 - 1.1 * u * u) * we[j];
    h[y * n + x] = Math.max(warp, weft);
  }
  const d = new Uint8Array(n * n * 4), at = (x, y) => h[((y + n) % n) * n + (x + n) % n];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * 1.1, dy = (at(x, y + 1) - at(x, y - 1)) * 1.1, l = Math.hypot(dx, dy, 1), k = (y * n + x) * 4;
    d[k] = 128 - 127 * dx / l; d[k + 1] = 128 - 127 * dy / l; d[k + 2] = 255 * Math.min(1, at(x, y)); d[k + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// Markings. They live in one sheet drawn here at several times the density of the suit's own colour map, and the body and hard
// shaders lay them on in texture space: they bend with the folds, keep the cloth's dust and normals, and cost one lookup.
const SHEET = [2048, 1024], ART = { // where each piece of art sits in the sheet, in pixels
  flagPatch: [8, 8, 860, 474], flag: [884, 8, 860, 453], usa: [1760, 8, 256, 487], mission: [8, 504, 510, 510],
  nasa: [540, 510, 780, 230], united: [540, 764, 780, 78], helmet: [1340, 510, 400, 278], tag: [1340, 810, 640, 160],
};
// one row per marking: art, then the affine map from suit uv to marking uv (fitted to the unwrapped mesh, so mirrored islands come out right)
const MARKS = {
  body: [['flagPatch', -.0118, 16.3772, -2.2367, 25.7247, -.0407, -10.6491], ['mission', .0413, 29.3458, -14.0729, 24.6868, .151, -10.3107]], // left shoulder, right shoulder
  hard: [
    ['nasa', .6094, 25.0509, -20.3312, -73.0115, -.001, 46.3748], ['tag', -.567, 26.8728, -22.4869, -91.4578, -.2027, 58.1506], ['mission', .1266, 46.7501, -36.975, -41.9243, 1.1459, 24.7455], ['united', -.0184, 17.7936, -14.5098, -143.29, .0366, 79.5237], // chest
    ['flag', -9.9372, -.3358, 9.0732, .6437, -19.4722, 17.1475], // hangs upright on the pack, union top left for whoever walks behind
    ['usa', -18.4427, -.1744, 17.3354, .0501, -10.2917, 7.7617], ['nasa', -7.1892, 6.6677, 0.7782, 24.6963, 24.7629, -21.4261], // pack
    ['helmet', -1.1191, -24.1889, 8.2702, 31.5138, -.2718, -14.2595], ['helmet', -24.1643, .8759, 12.1153, -.2245, 31.689, -4.2346]], // helmet left, right
};
const RED = '#99202c', NAVY = '#1b2c5c', WHITE = '#e6e3da', GOLD = '#c79a3e', INK = '#0e1d47', SIGNAL = '#96101f'; // the last two: pack and hull paint, a shade deeper so that it still reads from the camera behind the player

function drawSheet(c) {
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, T = Math.PI * 2;
  const at = (k, f) => { const [x, y, w, h] = ART[k]; c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); f(w, h); c.restore(); };
  const font = (px, w = 700) => c.font = `${w} ${px}px B612, "Helvetica Neue", Arial, sans-serif`;
  const star = (x, y, r) => { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i & 1 ? r * .382 : r; c.lineTo(x + q * Math.cos(a), y + q * Math.sin(a)); } c.fill(); };
  const fit = (t, x, y, w, h) => { font(200); const m = c.measureText(t), a = m.actualBoundingBoxAscent, l = m.actualBoundingBoxLeft; c.save(); c.translate(x, y); c.scale(w / (m.actualBoundingBoxRight + l), h / a); c.fillText(t, l, a); c.restore(); }; // letters stretched to an exact box
  const block = (t, x, y, w, h) => { // N A S U as plain upright block capitals, stretched to the box: agency lettering without the agency's logotypes
    const n = t.length, k = h, q = w / (n * .74 + (n - 1) * .1) / h; c.strokeStyle = c.fillStyle; c.lineJoin = 'miter'; [...t].forEach((g, i) => { c.save(); c.translate(x + i * .84 * q * h, y); c.scale(k * q, k); const P = new Path2D({
      N: 'M0 0H.21L.53 .6V0H.74V1H.53L.21 .4V1H0Z', A: 'M0 1L.26 0H.48L.74 1H.525L.475 .8H.265L.215 1ZM.37 .25L.305 .63H.435Z',
      S: 'M.62 .3C.6 .17 .5 .1 .37 .1C.21 .1 .115 .18 .115 .29C.115 .43 .25 .46 .37 .49C.51 .525 .63 .57 .63 .71C.63 .83 .53 .9 .37 .9C.21 .9 .11 .82 .1 .68', U: 'M.105 0V.6C.105 .8 .2 .9 .37 .9C.54 .9 .635 .8 .635 .6V0' }[g]); const o = /[SU]/.test(g); c.lineWidth = o ? .25 : .05; c.stroke(P); if (!o) c.fill(P, 'evenodd'); c.restore(); }); };
  const flag = (x, y, w, h, red = RED, blue = NAVY) => { // proportions of Executive Order 10834
    const s = h / 13, cw = h * .76, ch = s * 7; for (let i = 0; i < 13; i++) { c.fillStyle = i & 1 ? WHITE : red; c.fillRect(x, y + i * s, w, s + .5); }
    c.fillStyle = blue; c.fillRect(x, y, cw, ch); c.fillStyle = WHITE; for (let r = 0; r < 9; r++) for (let k = 0; k < (r & 1 ? 5 : 6); k++) star(x + cw * (1 + (r & 1) + 2 * k) / 12, y + ch * (r + 1) / 10, h * .0308);
  };
  const thread = (w, h) => { c.globalCompositeOperation = 'source-atop'; c.lineWidth = 1.2; for (let y = 0; y < h; y += 2.5) { c.strokeStyle = rnd() > .5 ? 'rgba(255,250,235,.10)' : 'rgba(8,8,18,.13)'; c.beginPath(); c.moveTo(0, y); c.lineTo(w, y + 1.5); c.stroke(); } }; // satin stitch
  const merrow = path => { c.globalCompositeOperation = 'source-over'; c.lineWidth = 15; c.strokeStyle = '#a98238'; path(); c.stroke(); c.lineWidth = 15; c.setLineDash([3, 2.5]); c.strokeStyle = GOLD; path(); c.stroke(); c.setLineDash([]); }; // overlocked rim
  const worn = (w, h, n) => { c.globalCompositeOperation = 'destination-out'; for (let i = 0; i < n; i++) { const x = rnd() * w, y = rnd() * h, r = .6 + 2.6 * rnd() ** 3; c.globalAlpha = .35 + .6 * rnd(); c.beginPath(); c.ellipse(x, y, r * (1 + 2 * rnd()), r, rnd() * 3, 0, T); c.fill(); } c.lineWidth = 1.1; for (let i = 0; i < n / 14; i++) { const x = rnd() * w, y = rnd() * h, a = rnd() * T, l = 8 + 40 * rnd(); c.globalAlpha = .25 + .4 * rnd(); c.beginPath(); c.moveTo(x, y); c.lineTo(x + l * Math.cos(a), y + l * Math.sin(a)); c.stroke(); } }; // paint chips and scuffs
  c.clearRect(0, 0, ...SHEET); c.textBaseline = 'alphabetic'; c.textAlign = 'left';

  at('flagPatch', (w, h) => { flag(13, 13, w - 26, h - 26); thread(w, h); merrow(() => { c.beginPath(); c.rect(8, 8, w - 16, h - 16); }); });
  at('flag', (w, h) => { flag(0, 0, w, h, SIGNAL, INK); worn(w, h, 280); });
  at('usa', (w, h) => { c.fillStyle = INK; const g = h * .285; [...'USA'].forEach((k, i) => block(k, w * .09, h * .035 + i * h * .3225, w * .82, g)); worn(w, h, 170); });
  at('nasa', (w, h) => { c.fillStyle = INK; block('NASA', 9, 9, w - 18, h - 18); worn(w, h, 170); });
  at('united', (w, h) => { c.fillStyle = INK; fit('UNITED STATES', 4, 6, w - 8, h - 12); worn(w, h, 110); });
  at('helmet', (w, h) => { c.fillStyle = NAVY; fit('04', w * .22, 6, w * .56, h * .6); c.fillStyle = RED; fit('RODNEY', 8, h * .76, w - 16, h * .2); worn(w, h, 120); });
  at('tag', (w, h) => { c.fillStyle = NAVY; c.fillRect(0, 0, w, h); c.fillStyle = WHITE; fit('RODNEY', w * .11, h * .27, w * .78, h * .46); thread(w, h); merrow(() => { c.beginPath(); c.rect(7, 7, w - 14, h - 14); }); });
  at('mission', (w, h) => { // Cairn Two: a cairn on a red horizon, Earth as the evening star, one small star for each of the four who landed
    const R = w / 2, disc = r => { c.beginPath(); c.arc(R, R, r, 0, T); }; disc(R - 2); c.fillStyle = NAVY; c.fill();
    c.save(); disc(R * .66); c.clip(); const sky = c.createLinearGradient(0, R * .35, 0, R * 1.2); sky.addColorStop(0, '#16224a'); sky.addColorStop(.62, '#7d5a63'); sky.addColorStop(1, '#d99a5c'); c.fillStyle = sky; c.fillRect(0, 0, w, h);
    c.fillStyle = '#8c3b22'; c.beginPath(); c.moveTo(0, R * 1.2); c.quadraticCurveTo(R * .8, R * 1.06, w, R * 1.18); c.lineTo(w, h); c.lineTo(0, h); c.fill(); c.fillStyle = '#6a2818'; c.beginPath(); c.moveTo(0, R * 1.38); c.quadraticCurveTo(R * 1.2, R * 1.24, w, R * 1.44); c.lineTo(w, h); c.lineTo(0, h); c.fill();
    for (const [y, a, b, q] of [[1.34, .30, .105, '#4a4644'], [1.16, .225, .09, '#d8d3c8'], [1.0, .16, .078, '#77706b'], [.865, .1, .062, '#eeeae0']]) { c.fillStyle = q; c.beginPath(); c.ellipse(R, R * y, R * a, R * b, -.04, 0, T); c.fill(); c.fillStyle = 'rgba(0,0,0,.22)'; c.beginPath(); c.ellipse(R + R * a * .08, R * (y + b * .35), R * a * .85, R * b * .6, -.04, 0, T); c.fill(); }
    c.fillStyle = '#fff6dc'; star(R * 1.34, R * .66, R * .085); for (const [x, y] of [[.56, .78], [.68, .58], [.86, .48], [1.06, .45]]) star(R * x, R * y, R * .036); c.restore();
    c.lineWidth = 7; c.strokeStyle = GOLD; disc(R * .66); c.stroke(); c.fillStyle = WHITE; font(R * .2); c.textAlign = 'center';
    const arc = (t, r, mid, dir, gap) => { const ws = [...t].map(k => c.measureText(k).width + gap); let a = mid - dir * ws.reduce((p, q) => p + q, 0) / 2 / r; [...t].forEach((k, i) => { a += dir * ws[i] / 2 / r; c.save(); c.translate(R + r * Math.cos(a), R + r * Math.sin(a)); c.rotate(a + dir * Math.PI / 2); c.fillText(k, 0, 0); c.restore(); a += dir * ws[i] / 2 / r; }); };
    arc('CAIRN TWO', R * .735, -Math.PI / 2, 1, 7); arc('JEZERO', R * .88, Math.PI / 2, -1, 7); c.fillStyle = RED; for (const a of [-.02, Math.PI + .02]) star(R + R * .8 * Math.cos(a), R + R * .8 * Math.sin(a), R * .075);
    thread(w, h); merrow(() => disc(R - 9)); });
}

function markSheet(quality, aniso) { // draws at once, then again when the typeface has arrived
  const k = quality === 'low' ? .5 : 1, cv = document.createElement('canvas'); cv.width = SHEET[0] * k; cv.height = SHEET[1] * k; const c = cv.getContext('2d'); if (!c) return null;
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.premultiplyAlpha = true; t.anisotropy = aniso;
  const draw = () => { c.setTransform(k, 0, 0, k, 0, 0); drawSheet(c); t.needsUpdate = true; }; draw();
  const F = document.fonts; if (F?.load && !F.check('700 40px B612')) F.load('700 40px B612').then(draw, () => {}); return t;
}

const marksGLSL = list => { const f = x => x.toFixed(5), row = m => `vec3(${m.map(f)})`; // picks the marking under this texel; explicit gradients keep its edges free of mip seams, and run short so that stripes and letters stay crisp when small
  return `#include <map_fragment>
    { vec3 mu=vec3(vMapUv,1.); vec2 gx=dFdx(vMapUv), gy=dFdy(vMapUv), d, q=vec2(-1.), qx, qy;
    ${list.map(([a, ...m]) => { const r = ART[a], X = m.slice(0, 3), Y = m.slice(3), s = [r[2] / SHEET[0], r[3] / SHEET[1]], sc = `vec2(${s.map(f)})`, J = `mat2(${[X[0], Y[0], X[1], Y[1]].map(f)})`; return `d=vec2(dot(${row(X)},mu),dot(${row(Y)},mu)); if(d.x>0.&&d.x<1.&&d.y>0.&&d.y<1.){ q=vec2(${f(r[0] / SHEET[0])},${f(r[1] / SHEET[1])})+d*${sc}; qx=${J}*gx*${sc}*.55; qy=${J}*gy*${sc}*.55; }`; }).join('\n    ')}
    if(q.x>=0.){ vec4 k=textureGrad(tMarks,q,qx,qy); vec3 wear=diffuseColor.rgb/vec3(.72,.66,.58); float dust=clamp((wear.r-wear.b)*1.6-.08,0.,.55); // what the fabric beneath has picked up shows on the marking too
      ink_=k.a; float far=smoothstep(4.,16.,max(length(qx*vec2(2048.,1024.)),length(qy*vec2(2048.,1024.)))/.55); const vec3 W=vec3(.79,.767,.70);
      vec3 art=k.rgb/max(k.a,.01); float lu=dot(art,vec3(.3,.5,.2)); far*=smoothstep(.02,.16,lu); art=W+(art-W)*(1.+.3*far); lu=dot(art,vec3(.3,.5,.2)); art=max(mix(vec3(lu),art,1.+.9*far),vec3(.004)); // small stripes and stars average to pink and grey: give the colour back what the averaging takes, and leave solid ink alone
      diffuseColor.rgb=mix(diffuseColor.rgb, mix(art*clamp(wear.r,.3,1.08),diffuseColor.rgb,dust), k.a); } }`; };

// The wrist computer's housing came through mesh reduction as a crumpled star poking through its own screen. Its triangles and
// vertices are one rigid block of the hard mesh, so a clean case and strap are written over them: same draw call, same skinning.
const restInverse = (root, mesh, k) => { root.updateMatrixWorld(true); const sk = mesh.skeleton; return new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(sk.bones[k].matrixWorld).multiply(sk.boneInverses[k]).multiply(mesh.bindMatrix).invert(); }; // rest pose metres -> the mesh's own quantised space
function rebuildWristCase(root, hard, seg) { // seg: sides of the strap
  const g = hard?.geometry, ix = g?.index; if (!ix || !hard.skeleton) return; const { position: P, normal: N, uv: U, skinIndex: J } = g.attributes, sk = hard.skeleton, k = sk.bones.findIndex(o => /forearm\.?L$/.test(o.name)); if (k < 0) return;
  const inv = restInverse(root, hard, k), fwd = inv.clone().invert(), nm = new THREE.Matrix3().getNormalMatrix(inv), slots = [], mine = new Set(), tris = [], p0 = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) if (J.getX(i) === k && p0.fromBufferAttribute(P, i).applyMatrix4(fwd).x > .57 && p0.x < .69 && p0.y > 1.3) { slots.push(i); mine.add(i); }
  for (let t = 0; t < ix.count; t += 3) if (mine.has(ix.getX(t)) && mine.has(ix.getX(t + 1)) && mine.has(ix.getX(t + 2))) tris.push(t);
  if (slots.length < 140 + seg * 12 || tris.length < 70 + seg * 6) return;
  const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, -.296, .955), Z = new THREE.Vector3(0, .955, .296), C = new THREE.Vector3(.622, 1.5216, -.0329), a = new THREE.Vector3(), b = new THREE.Vector3(), tri = []; let v = 0;
  const at = (x, y, z) => C.clone().addScaledVector(X, x).addScaledVector(Y, y).addScaledVector(Z, z), tile = t => 1 - Math.abs(((t % 2) + 2) % 2 - 1); // the texture tile is a clean, unoccluded stretch of the chest unit's casing, mirrored to cover
  let round = false; const quad = (...q) => { const n = a.subVectors(q[1], q[0]).cross(b.subVectors(q[2], q[0])).normalize().clone(), h = Math.abs(n.x) > .7 ? [Y, Z] : Math.abs(n.dot(Y)) > .7 ? [X, Z] : [X, Y], m = n.clone().applyMatrix3(nm).normalize(), o = v; for (const p of q) { const s = slots[v++]; U.setXY(s, (1876 + 56 * tile(p.dot(h[0]) / .056)) / 2048, (62 + 32 * tile(p.dot(h[1]) / .032)) / 2048); a.copy(p).applyMatrix4(inv); P.setXYZ(s, a.x, a.y, a.z); if (round) m.set(0, p.y - 1.4415, p.z + .069).applyMatrix3(nm).normalize(); N.setXYZ(s, m.x, m.y, m.z); } tri.push(slots[o], slots[o + 1], slots[o + 2], slots[o], slots[o + 2], slots[o + 3]); };
  const loop = (w, h, c, z) => [[w - c, -h], [w, c - h], [w, h - c], [w - c, h], [c - w, h], [-w, h - c], [-w, c - h], [c - w, -h]].map(([x, y]) => at(x, y, z)), wall = (A, B) => A.forEach((p, i) => { const j = (i + 1) % 8; quad(p, B[i], B[j], A[j]); });
  const L = [loop(.0405, .0315, .008, -.026), loop(.0405, .0315, .008, -.0005), loop(.0375, .0285, .007, .0028), loop(.0318, .0228, .0035, .0028), loop(.0306, .0216, .003, -.0012)]; for (let i = 0; i < 4; i++) wall(L[i], L[i + 1]);
  const f = L[4]; quad(f[3], f[2], f[1], f[0]); quad(f[7], f[4], f[3], f[0]); quad(f[7], f[6], f[5], f[4]); // a dark floor under the glass
  const ring = (i, r, x) => { const t = i / seg * Math.PI * 2; return new THREE.Vector3(x, 1.4415 + r * Math.cos(t), -.069 + r * Math.sin(t)); };
  for (let i = 0; i < seg; i++) { const r = .0749 / Math.cos(Math.PI / seg), q = .068, l = .608, h = .636, j = i + 1; round = true; quad(ring(i, r, l), ring(j, r, l), ring(j, r, h), ring(i, r, h)); round = false; quad(ring(i, q, l), ring(j, q, l), ring(j, r, l), ring(i, r, l)); quad(ring(i, r, h), ring(j, r, h), ring(j, q, h), ring(i, q, h)); } // strap
  tris.forEach((t, n) => { for (let q = 0; q < 3; q++) ix.setX(t + q, tri[n * 3 + q] ?? slots[0]); }); for (const t of [ix, P, N, U]) (t.data ?? t).needsUpdate = true;
}

// A ledge in the trouser mesh at hip height caught the light as a hard line across both thighs: level the vertex normals over it
function easeThighs(root, body) {
  const g = body?.geometry, sk = body?.skeleton; if (!sk) return; const { position: P, normal: N } = g.attributes, fwd = restInverse(root, body, 0).invert(), nf = new THREE.Matrix3().getNormalMatrix(fwd), nb = nf.clone().invert(), p = new THREE.Vector3(), n = new THREE.Vector3(), S = THREE.MathUtils.smoothstep;
  for (let i = 0; i < P.count; i++) { p.fromBufferAttribute(P, i).applyMatrix4(fwd); if (p.y < .815 || p.y > .915 || Math.abs(p.x) > .25) continue; n.fromBufferAttribute(N, i).applyMatrix3(nf).normalize(); const w = S(p.y, .815, .84) * (1 - S(p.y, .885, .915)) * S(n.z, -.35, .05); if (w <= 0) continue; n.y += (-.09 - n.y) * w; n.normalize().applyMatrix3(nb).normalize(); N.setXYZ(i, n.x, n.y, n.z); }
  (N.data ?? N).needsUpdate = true;
}

export function upgradeSuit(root, { quality = 'high', aniso = 8 } = {}) {
  const uRest = { value: new THREE.Vector2(1, 0) }, mats = {}, meshes = {}, weave = weaveTexture(), uDust = { value: 0 }, tMarks = { value: null }; weave.anisotropy = aniso; try { tMarks.value = markSheet(quality, aniso); } catch (e) { console.warn('[suit] markings:', e.message); }
  root.traverse(o => {
    if (!o.isMesh) return; const m = o.material, n = m.name; meshes[o.name] = o; o.frustumCulled = false;
    const small = /^(status_|lamp|wrist_screen|visor|head_inner)/.test(n); o.castShadow = !small || n === 'head_inner'; o.receiveShadow = !/^(status_|lamp|wrist_screen|visor)/.test(n);
    if (mats[n]) { o.material = mats[n]; return; }
    for (const k of ['map', 'normalMap', 'roughnessMap', 'emissiveMap']) if (m[k]) m[k].anisotropy = aniso;
    mats[n] = m;
  });
  try { rebuildWristCase(root, meshes.hard, 36); rebuildWristCase(root, meshes.hard_lod1, 12); easeThighs(root, meshes.body); easeThighs(root, meshes.body_lod1); } catch (e) { console.warn('[suit] mesh repairs:', e.message); }
  const dustChunk = `
    // extra dust picked up in play: settles on whatever faces up and on the legs' texture-space grime
    { float up = smoothstep(-.1, .9, (vec4(normal,0.)*viewMatrix).y); float k = uDust*(.35+.65*up); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.375,.133,.055), k*.75); roughnessFactor = mix(roughnessFactor,.96,k); metalnessFactor *= 1.-k; }`;
  const body = mats.body, hard = mats.hard;
  const mark = (s, k) => { if (!tMarks.value) return; s.uniforms.tMarks = tMarks; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tMarks; float ink_=0.;').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularColor *= 1.-.65*ink_; // matte: a sheen over dark ink reads as washed out').replace('#include <map_fragment>', marksGLSL(MARKS[k])); };
  body.onBeforeCompile = s => { mark(s, 'body');
    s.uniforms.tWeave = { value: weave }; s.uniforms.uDust = uDust;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tWeave; uniform float uDust; float cloth_=0.;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n cloth_ = smoothstep(.74,.84,roughnessFactor);')
      .replace('#include <normal_fragment_maps>', `
        vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2. - 1.;
        vec3 wv = texture2D( tWeave, vNormalMapUv * WEAVE ).xyz; float fine = cloth_;
        mapN.xy *= normalScale; mapN.xy += (wv.xy*2.-1.) * .55 * fine; diffuseColor.rgb *= mix(1., .80+.30*wv.z, fine);
        normal = normalize( tbn * mapN );${dustChunk}`)
      // cheap cloth fuzz: grazing light catches loose fibres
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { float f = pow(1.-saturate(dot(normal, normalize(vViewPosition))), 3.5); reflectedLight.indirectDiffuse += f*.35*cloth_*irradiance*BRDF_Lambert(diffuseColor.rgb+.12); }`);
    s.fragmentShader = s.fragmentShader.replace(/WEAVE/g, (+(body.userData.weave ?? 128)).toFixed(1));
  };
  hard.onBeforeCompile = s => { mark(s, 'hard'); s.uniforms.uDust = uDust; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uDust;').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + dustChunk); };
  body.customProgramCacheKey = () => 'suit-body'; hard.customProgramCacheKey = () => 'suit-hard';
  hard.envMapIntensity = 1.0; body.envMapIntensity = 1.0;

  // bubble: smoked polycarbonate with a vapour-gold coat that thickens towards the brow; the reflection is added on top of
  // the see-through part (premultiplied), so the glass stays glossy while the head behind it stays faint.
  const old = mats.visor, v = new THREE.MeshStandardMaterial({ name: 'visor', color: 0x070605, roughness: .035, metalness: 0, transparent: true, opacity: 1, premultipliedAlpha: true, depthWrite: false, envMapIntensity: 1.35 });
  v.onBeforeCompile = s => {
    s.uniforms.uRest = uRest;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vH; uniform vec2 uRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vH = position.y*uRest.x+uRest.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH;')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        float gold = smoothstep(1.66, 1.80, vH), fr_ = pow(1.-saturate(dot(normal, normalize(vViewPosition))), 3.);
        material.specularColor = mix(mix(vec3(.30,.225,.13), vec3(.78,.52,.22), gold), vec3(.85,.72,.55), fr_*.6); material.specularF90 = 1.;`)
      .replace('#include <opaque_fragment>', `
        float a = mix(mix(.70,.92,gold), .98, fr_);
        gl_FragColor = vec4(totalSpecular + totalDiffuse*a, a);`)
      .replace('#include <premultiplied_alpha_fragment>', '');
  };
  v.customProgramCacheKey = () => 'suit-visor';
  if (old) root.traverse(o => { if (o.isMesh && o.material === old) { o.material = v; o.renderOrder = 5; } }); mats.visor = v;

  // LOD1 casts every shadow (12k triangles instead of 60k per cascade) and is skipped in the colour passes.
  const show = { full: true }, full = Infinity;
  for (const n of ['body', 'hard']) {
    const hi = meshes[n], lo = meshes[n + '_lod1']; if (!hi || !lo) continue;
    hi.castShadow = false; lo.castShadow = true; lo.receiveShadow = true; hi.visible = true; lo.visible = true;
    lo.onBeforeRender = () => lo.geometry.setDrawRange(0, show.full ? 0 : full); lo.onBeforeShadow = () => lo.geometry.setDrawRange(0, full); lo.onAfterRender = () => lo.geometry.setDrawRange(0, full);
  }

  root.traverse(o => { if (o.isSkinnedMesh && o.material === v) { const g = o.geometry; g.computeBoundingBox(); const b = g.boundingBox; uRest.value.set((1.912 - 1.590) / (b.max.y - b.min.y), 1.590 - b.min.y * (1.912 - 1.590) / (b.max.y - b.min.y)); } });
  const LIME = new THREE.Color(0xd7e04a), AMBER = new THREE.Color(0xff9a2e), RED = new THREE.Color(0xff3a22);
  for (let i = 0; i < 5; i++) if (mats['status_' + i]) mats['status_' + i].emissive.copy(LIME);
  const api = {
    mats, meshes,
    setOxygen(f, t = 0) { // five segments drain from the top; last one blinks
      const c = f > .4 ? LIME : f > .2 ? AMBER : RED, n = f * 5;
      for (let i = 0; i < 5; i++) { const m = mats['status_' + i]; if (!m) continue; const k = THREE.MathUtils.clamp(n - i, 0, 1), blink = i === 0 && f < .2 ? (Math.sin(t * 9) > 0 ? 1 : .15) : 1; m.emissive.copy(c); m.emissiveIntensity = (.04 + 2.6 * k) * blink; }
    },
    setLamps(k) { if (mats.lamp) mats.lamp.emissiveIntensity = .15 + 14 * k; },
    setScreen(tex, k = 1.2) { const m = mats.wrist_screen; if (!m) return; if (tex) { m.emissiveMap = tex; m.needsUpdate = true; } m.emissiveIntensity = k; },
    setDust(k) { uDust.value = k; },
    lod(on) { show.full = !on; for (const n of ['body', 'hard']) if (meshes[n + '_lod1']) meshes[n].visible = !on; },
  };
  api.setOxygen(1); api.setLamps(0); api.setScreen(null); return api;
}
