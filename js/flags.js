// United States flags round Cairn Station: one tall one framed by the airlock door as it opens, a ring of small ones where people need a landmark.
// The air is a hundredth of ours, so every flag hangs from a rod, as on Apollo. All motion has a cause: G.env.wind, whoever passes, a jet.
// Big flag: verlet cloth. Small ones: the same cloth at rest, baked, then leaned and rippled by the same wind in the vertex shader.
import * as THREE from 'three';

const V3 = THREE.Vector3, TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }, damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const G0 = 3.71, FLY = 1.9, DRAG = .055; // DRAG = half density x drag / cloth mass: 26 m/s of storm pushes like 7 m/s at home
const HEAD = .12; // every rod points the same way: down the prevailing wind, so cloth streams off its pole, and the union is on the left as you come home
const HERO = { x: 3.0, z: 19.6, h: 1.7, top: 5.5 }, SMALL = { h: .96, top: 3.25 };
const RING = [ // x, z, rod heading nudge
  [20.9, 1.2, 0],                    // greenhouse end: turn here for the back of the station
  [-16.6, -25.2, .06], [16.2, -25.2, -.05], // solar field, the two corners facing home
  [-54.9, 53.6, .05], [-61.7, 46.5, -.04],  // landing pad: a gate on the side the path to the station leaves by
  [-17.5, 13.5, -.06], [27.6, 16.2, .04], [23.5, -13.5, .03], // perimeter corners. The fourth corner is the mast
];

/* ------------------------------------------------------------------ flag artwork --------------------- */
function art(w) { // proportions from Executive Order 10834, hoist = 1
  const h = Math.round(w / FLY), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.scale(h, h);
  for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? '#f1eee6' : '#b22238'; g.fillRect(0, i / 13, FLY, 1 / 13 + .001); }
  g.fillStyle = '#16305f'; g.fillRect(0, 0, .76, 7 / 13); g.fillStyle = '#f6f3ea';
  for (let r = 0; r < 9; r++) for (let k = 0; k < (r % 2 ? 5 : 6); k++) { const x = .063 * (r % 2 ? 2 + 2 * k : 1 + 2 * k), y = .0538 * (r + 1), R = .0308; g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, q = i % 2 ? R * .381966 : R; g.lineTo(x + Math.sin(a) * q, y - Math.cos(a) * q); } g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.name = 'flag_art'; return t;
}
function surface(w) { // rg normal, b dust, a how many layers of cloth (0 one, 1 a folded hem). Row 0 is the bottom hem
  const h = Math.round(w / FLY), H = new Float32Array(w * h), D = new Uint8Array(w * h * 4);
  const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
  const fold = (d, s) => Math.exp(-Math.abs(d) / .007) * .0030 * s + Math.exp(-Math.abs(d) / .05) * .0042 * s; // it travelled folded: sharp line, soft shoulders
  const rn = []; for (let i = 0; i < 26; i++) { const a = (hash(i, 7) - .5) * 2.4 + (i % 2 ? 1.57 : 0), L = .10 + .28 * hash(i, 9); rn.push([hash(i, 1) * FLY, hash(i, 2), Math.cos(a), Math.sin(a), L, (hash(i, 5) - .5) * 2]); } // small creases off the folds
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = i / h, y = j / h; let z = fold(x - .475 + .004 * Math.sin(y * 9), 1) + fold(x - .95 + .005 * Math.sin(y * 7 + 2), -1) + fold(x - 1.425 + .004 * Math.sin(y * 8 + 4), 1) + fold(y - .5 + .004 * Math.sin(x * 6), x % .95 < .475 ? -.9 : .9);
    for (const c of rn) { const dx = x - c[0], dy = y - c[1], s = dx * c[2] + dy * c[3], n = -dx * c[3] + dy * c[2]; if (Math.abs(s) < c[4] && Math.abs(n) < .05) z += Math.exp(-Math.abs(n) / .009) * .0021 * c[5] * (1 - (s / c[4]) ** 2); }
    z += (noise(x * 7, y * 7) - .5) * .007 + (noise(x * 19, y * 19) - .5) * .0022; H[j * w + i] = z;
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i, x = i / h, y = j / h, zx = (H[j * w + Math.min(w - 1, i + 1)] - H[j * w + Math.max(0, i - 1)]) * h / 2, zy = (H[Math.min(h - 1, j + 1) * w + i] - H[Math.max(0, j - 1) * w + i]) * h / 2;
    const stripe = (1 - y) * 13, seam = Math.abs(stripe - Math.round(stripe)) / 13 < .004 && !(x < .757 && stripe < 6.95), edge = Math.min(x / .035, (FLY - x) / .028, y / .022, (1 - y) / .05) < 1, union = Math.abs(x - .76) < .006 && y > 6 / 13; // stitched strips: two layers at each seam
    const n = noise(x * 5 + 9, y * 5) * .6 + noise(x * 23, y * 23 + 5) * .4, du = clamp(.10 + .55 * Math.exp(-y / .10) * (.5 + n) + .9 * Math.max(0, n - .62) + clamp(-zy * 2.2, 0, .3) + clamp(-H[k] * 30, 0, .18));
    const il = 1 / Math.hypot(zx, zy, 1); D[k * 4] = 127.5 - 127.5 * zx * il; D[k * 4 + 1] = 127.5 - 127.5 * zy * il; D[k * 4 + 2] = du * 255; D[k * 4 + 3] = edge ? 255 : seam || union ? 150 : 0;
  }
  const t = new THREE.DataTexture(D, w, h); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; t.name = 'flag_surface'; return t;
}

/* ------------------------------------------------------------------ cloth look ----------------------- */
const FRAG_PARS = /* glsl */`
uniform vec2 uSz; uniform float uUp; vec4 fSurf; float fThin; float fDust;
`;
const FRAG_MAP = /* glsl */`
#include <map_fragment>
fSurf = texture2D(normalMap, vNormalMapUv); fThin = 1.0 - fSurf.a * 0.55; fDust = fSurf.b;
{
  vec2 wv = vMapUv * uSz / 0.0065, wf = fwidth(wv), wl = smoothstep(vec2(0.10) + wf, vec2(0.0), abs(fract(wv) - 0.5) - 0.02); // ripstop grid, gone before it can shimmer
  float wk = 1.0 - smoothstep(0.18, 0.45, max(wf.x, wf.y)); diffuseColor.rgb *= 1.0 - 0.10 * wk * max(wl.x, wl.y);
  float lum = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)); // two Martian years of ultraviolet: worst at the fly and along the top
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum) * vec3(1.06, 1.0, 0.94) + vec3(0.02, 0.014, 0.012), 0.05 + 0.09 * vMapUv.x);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.40, 0.235, 0.135), clamp(fDust * 0.62, 0.0, 0.6));
}
`;
const FRAG_LIT = /* glsl */`
#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{ // thin nylon: sun from behind comes through, stained by the dye, blocked where hems and seams double the cloth
  vec3 sd = directionalLights[0].direction; float bk = max(0.0, -dot(geometryNormal, sd)), sh = 1.0;
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  if (bk > 0.0 && receiveShadow && uAtm[24].y > 0.5) { vec3 wd = uAtm[0].xyz, rl = -vViewPosition * mat3(viewMatrix) + wd * 0.45; float e = 1.0, s = atmCascade(0, rl, wd, false, e); if (e > 0.5) s = atmCascade(1, rl, wd, false, e); sh = mix(s, 1.0, e); } // start the test in front of the flag's own shadow
  #endif
  vec3 through = pow(material.diffuseColor, vec3(1.25)) * (1.0 - 0.6 * fDust) * fThin;
  reflectedLight.directDiffuse += through * directionalLights[0].color * RECIPROCAL_PI * 0.62 * sh * (0.35 * bk + 0.65 * sqrt(bk)) ;
}
#endif
`;
const FRAG_EMIT = /* glsl */`
#include <emissivemap_fragment>
{ vec2 lp = vec2(vMapUv.x * uSz.x - 0.05, vMapUv.y * uSz.y + 0.55 * uSz.y); totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.86, 0.66) * uUp * 0.16 * pow(uSz.y * uSz.y / dot(lp, lp) * 1.6, 0.9) * (0.75 + 0.5 * fSurf.r); } // flag code: lit if it flies at night. A lamp at the pole foot, without paying for a real light
`;
const DEFORM = /* glsl */`
uniform vec3 uW; uniform vec2 uF; uniform vec4 uPP[2]; uniform vec4 uPV[2]; attribute float aSd;
vec3 fDef(vec3 p, mat3 R, vec3 o) { // p in hoists from the top of the hoist edge; returns the same, blown
  vec3 w = uW, wp = o + R * vec3(p.x * F_H, F_TOP + p.y * F_H, 0.0);
  for (int i = 0; i < 2; i++) { vec3 d = wp - uPP[i].xyz; d.y *= 0.5; w += exp(-dot(d, d) / (uPP[i].w * uPP[i].w)) * (uPV[i].xyz + d / (length(d) + 0.3) * uPV[i].w); }
  vec3 l = w * R; float U = length(l), u = p.x / 1.9, v = clamp(-p.y, 0.0, 1.0), s = smoothstep(3.0, 20.0, U), calm = smoothstep(2.4, 4.5, U);
  float th = clamp(atan(F_DRAG * U * l.z / (3.71 + 0.8 * F_DRAG * U * max(l.x, 0.0))), -1.3, 1.3) * smoothstep(0.0, 0.85, p.x / (v + 0.25)) * (0.8 + 0.2 * v);
  float A = (0.005 * calm + 0.15 * s) * pow(v + 1e-4, 0.8) * (0.3 + 0.7 * u) * smoothstep(0.0, 0.12, u);
  float wv = A * (sin(5.6 * p.x - uF.x - 1.2 * v + aSd * 4.0) + 0.45 * sin(10.4 * p.x - uF.y + 1.9 * v + aSd * 9.0));
  float lift = 0.30 * s * clamp(l.x / (U + 1e-3), 0.0, 1.0) * v * u * u; // the free corner trails out behind
  float z = p.z * (aSd > 0.0 ? 1.0 : -1.0) * (0.75 + 0.25 * abs(aSd)) * (1.0 - 0.55 * s);
  return vec3(p.x + 0.16 * lift - A * A * 2.0 * u, (p.y < 0.0 ? -v * cos(th) : p.y) + lift, z + v * sin(th) + wv * cos(th));
}
`;
function clothMaterial(maps, size, U, small) {
  const m = new THREE.MeshStandardMaterial({ map: maps.art, normalMap: maps.surf, roughness: .78, metalness: 0, side: THREE.DoubleSide, name: 'flag' }); m.normalScale.set(1, 1);
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uSz: { value: new THREE.Vector2(size * FLY, size) }, uUp: U.uUp }); if (small) blow(s, U, true);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + FRAG_PARS).replace('#include <map_fragment>', FRAG_MAP).replace('#include <lights_fragment_end>', FRAG_LIT).replace('#include <emissivemap_fragment>', FRAG_EMIT)
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', 'vec3 mapN = vec3(fSurf.xy * 2.0 - 1.0, 1.0); mapN.xy *= 2.0;'));
  };
  m.customProgramCacheKey = () => 'flag' + (small ? 's' : 'h'); return m;
}
function blow(s, U, lit) { // vertex half of the small flags, shared with their shadow
  Object.assign(s.uniforms, { uW: U.uW, uF: U.uF, uPP: U.uPP, uPV: U.uPV });
  s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n#define F_H ${SMALL.h.toFixed(3)}\n#define F_TOP ${(SMALL.top - .05).toFixed(3)}\n#define F_DRAG ${DRAG.toFixed(3)}\n${DEFORM}`)
    .replace('#include <begin_vertex>', 'vec3 transformed = vec3(0.03, F_TOP, 0.0) + F_H * fDef(position, mat3(instanceMatrix), instanceMatrix[3].xyz);');
  if (lit) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', /* glsl */`
    vec3 objectNormal; { mat3 R = mat3(instanceMatrix); vec3 o = instanceMatrix[3].xyz, n0 = normalize(vec3(normal.xy * sign(aSd), normal.z)), tx = normalize(vec3(n0.z, 0.0, -n0.x)), ty = cross(n0, tx); tx.z *= sign(aSd); ty.z *= sign(aSd);
      vec3 c = fDef(position, R, o); objectNormal = normalize(cross(fDef(position + tx * 0.02, R, o) - c, fDef(position + ty * 0.02, R, o) - c)); }`);
}

/* ------------------------------------------------------------------ the big flag's cloth -------------- */
function createCloth(size, NX, NY) {
  const W = NX + 1, W3 = W * 3, N = W * (NY + 1), cx = size * FLY / NX, cy = size / NY, P = new Float32Array(N * 3), Q = new Float32Array(N * 3), Nn = new Float32Array(N * 3), pin = new Uint8Array(N), out = new Float32Array(N * 3), con = [], SHORT = .93; // the rod is a touch short for the cloth, as on Apollo: that is where the standing folds come from
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
    const k = j * W + i, a = (j * W + i) * 3, t = i * cx * SHORT; P[a] = t; P[a + 1] = -j * cy; P[a + 2] = (j ? .03 * Math.sin(i * TAU / 8 + .5 + .25 * Math.sin(j * .3 + i * .1)) : .02 * Math.sin(i * TAU / 8)) + .03 * Math.sin(t * 2.1 + 1) * j / NY;
    if (j === 0 && (i % 4 === 0 || i === NX) || i === 0 && (j === NY || j % Math.round(NY / 3) === 0)) { pin[k] = 1; P[a + 2] = 0; if (i === 0) P[a] = 0; }
    const add = (di, dj, L) => { if (i + di <= NX && i + di >= 0 && j + dj <= NY) con.push(k, k + di + dj * W, L); };
    add(1, 0, cx); add(0, 1, cy); add(1, 1, Math.hypot(cx, cy)); add(-1, 1, Math.hypot(cx, cy)); add(2, 0, 2 * cx); add(0, 2, 2 * cy);
  }
  Q.set(P); const nC = con.length / 3, CA = new Uint16Array(nC), CB = new Uint16Array(nC), CL = new Float32Array(nC), CK = new Float32Array(nC);
  for (let i = 0; i < nC; i++) { CA[i] = con[i * 3]; CB[i] = con[i * 3 + 1]; CL[i] = con[i * 3 + 2]; const d = CB[i] - CA[i]; CK[i] = d === 1 || d === W ? .5 : d === 2 || d === 2 * W ? .035 : .16; } // stretch, bend, shear
  const index = []; for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; (i + j) & 1 ? index.push(a, c, b, b, c, d) : index.push(a, c, d, a, d, b); }
  const uv = new Float32Array(N * 2); for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { uv[(j * W + i) * 2] = i / NX; uv[(j * W + i) * 2 + 1] = 1 - j / NY; }
  function normals(p) {
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
      const k = (j * W + i) * 3, l = (j * W + Math.max(0, i - 1)) * 3, r = (j * W + Math.min(NX, i + 1)) * 3, u = (Math.max(0, j - 1) * W + i) * 3, d = (Math.min(NY, j + 1) * W + i) * 3;
      const ax = p[r] - p[l], ay = p[r + 1] - p[l + 1], az = p[r + 2] - p[l + 2], bx = p[u] - p[d], by = p[u + 1] - p[d + 1], bz = p[u + 2] - p[d + 2]; let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const q = 1 / (Math.sqrt(x * x + y * y + z * z) + 1e-12); Nn[k] = x * q; Nn[k + 1] = y * q; Nn[k + 2] = z * q;
    }
  }
  const S = { P, Nn, out, index, uv, N, speed: 0 };
  // w = wind in flag space; push = [{x, y, z, r, vx, vy, vz, out}] in flag space; ball = the astronaut, when up there. f1, f2 = wave phases
  S.step = (h, w, f1, f2, push, ball, heavy = .8, its = 9) => {
    normals(P); const U = Math.hypot(w.x, w.y, w.z), rip = U * (.10 * ss(2.4, 4.5, U) + .18 * ss(4, 22, U)), hh = h * h, ih = 1 / h, LX = size * FLY, k1 = TAU / 1.7, k2 = TAU / .92, keep = 1 - heavy * h; let top = 0;
    for (let i = 0; i < N; i++) {
      if (pin[i]) continue; const k = i * 3, x = P[k], y = P[k + 1], z = P[k + 2]; let dx = x - Q[k], dy = y - Q[k + 1], dz = z - Q[k + 2]; if (i >= W && i < N - W && i % W !== 0 && i % W !== NX) { const l = k - 3, r = k + 3, u = k - W3, d = k + W3, m = .3, o = m * .25, c = 1 - m; dx = dx * c + o * (P[l] - Q[l] + P[r] - Q[r] + P[u] - Q[u] + P[d] - Q[d]); dy = dy * c + o * (P[l + 1] - Q[l + 1] + P[r + 1] - Q[r + 1] + P[u + 1] - Q[u + 1] + P[d + 1] - Q[d + 1]); dz = dz * c + o * (P[l + 2] - Q[l + 2] + P[r + 2] - Q[r + 2] + P[u + 2] - Q[u + 2] + P[d + 2] - Q[d + 2]); } // neighbours share their motion: a coated cloth does not buzz
      let wx = w.x, wy = w.y, wz = w.z;
      for (let q = 0; q < push.length; q++) { const b = push[q]; if (b.amp < .02) continue; const ex = x - b.x, ey = (y - b.y) * .5, ez = z - b.z, e2 = ex * ex + ey * ey + ez * ez, e = Math.exp(-e2 / (b.r * b.r)), m = b.out / (Math.sqrt(e2) + .3); wx += e * (b.vx + ex * m); wy += e * (b.vy + ey * m); wz += e * (b.vz + ez * m); }
      wx -= dx * ih; wy -= dy * ih; wz -= dz * ih; const nx = Nn[k], ny = Nn[k + 1], nz = Nn[k + 2], sp = Math.sqrt(wx * wx + wy * wy + wz * wz);
      const wave = rip * (.3 + .7 * x / LX) * (.65 * Math.sin(k1 * x - f1 + y * .8) + .35 * Math.sin(k2 * x - f2 - y * 1.9)), an = DRAG * sp * (wx * nx + wy * ny + wz * nz + wave), at = DRAG * .10 * sp; // eddies shed by the pole run down the cloth with the wind
      let mx = dx * keep + (nx * an + wx * at) * hh, my = dy * keep + (ny * an + wy * at - G0) * hh, mz = dz * keep + (nz * an + wz * at) * hh; const ml = Math.sqrt(mx * mx + my * my + mz * mz); if (ml > .09) { const c = .09 / ml; mx *= c; my *= c; mz *= c; }
      Q[k] = x; Q[k + 1] = y; Q[k + 2] = z; P[k] = x + mx; P[k + 1] = y + my; P[k + 2] = z + mz;
    }
    if (ball.on) for (let i = 0; i < N; i++) { if (pin[i]) continue; const k = i * 3, x = P[k] - ball.x, y = (P[k + 1] - ball.y) * .55, z = P[k + 2] - ball.z, d = Math.sqrt(x * x + y * y + z * z); if (d < ball.r) { const m = (ball.r - d) / (d + 1e-4); P[k] += x * m; P[k + 1] += y * m / .55; P[k + 2] += z * m; } }
    for (let it = 0; it < its; it++) for (let n = 0; n < nC; n++) { const c = it & 1 ? nC - 1 - n : n, a = CA[c], b = CB[c], pa = pin[a], pb = pin[b]; if (pa && pb) continue; const i = a * 3, j = b * 3, x = P[j] - P[i], y = P[j + 1] - P[i + 1], z = P[j + 2] - P[i + 2], d = Math.sqrt(x * x + y * y + z * z) + 1e-9; if (CK[c] === .16 && d < CL[c] * 1.0 && d > CL[c] * .9) continue; const f = (d - CL[c]) / d * CK[c] * (pa || pb ? 2 : 1); if (!pa) { P[i] += x * f; P[i + 1] += y * f; P[i + 2] += z * f; } if (!pb) { P[j] -= x * f; P[j + 1] -= y * f; P[j + 2] -= z * f; } }
    for (let i = 0; i < N * 3; i += 3) { const d = Math.abs(P[i] - Q[i]) + Math.abs(P[i + 1] - Q[i + 1]) + Math.abs(P[i + 2] - Q[i + 2]); if (d > top) top = d; } S.speed = top * ih;
  };
  S.blend = a => { for (let i = 0; i < N * 3; i++) out[i] = Q[i] + (P[i] - Q[i]) * a; normals(out); }; // drawn between two fixed steps, so the frame rate never shows
  return S;
}

/* ------------------------------------------------------------------ poles ---------------------------- */
const ALU = [.62, .63, .64], STEEL = [.34, .345, .35], STONE = [.105, .066, .046], DARK = [.05, .05, .052], WIRE = [.46, .46, .45];
function builder() { // one geometry, one material: colour, metalness and roughness ride on the vertices
  const pos = [], nor = [], col = [], mr = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new V3(0, 1, 0), d = new V3(), one = new V3(1, 1, 1);
  const B = { add(g, mat, c, me, ro) { const o = (g.index ? g.toNonIndexed() : g).applyMatrix4(mat), p = o.attributes.position, n = o.attributes.normal; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(...c); mr.push(me, ro); } },
    tube(a, b, r0, r1, c, me = .9, ro = .38, seg = 10) { d.subVectors(b, a); const l = d.length(); q.setFromUnitVectors(up, d.normalize()); B.add(new THREE.CylinderGeometry(r1, r0, l, seg, 1, r0 < .01), m.compose(a.clone().addScaledVector(d, l / 2), q, one).clone(), c, me, ro); },
    ball(p, r, c, me = .9, ro = .35) { B.add(new THREE.SphereGeometry(r, 12, 8), m.makeTranslation(p.x, p.y, p.z).clone(), c, me, ro); },
    stone(x, y, z, s, seed, det = 2) { // a sphere with its sides knocked off, like the blocks lying about here
      const g = new THREE.IcosahedronGeometry(1, det), p = g.attributes.position, nn = g.attributes.normal, v = new V3(), h = k => { const t = Math.sin(seed * 57.3 + k * 91.7) * 43758.5; return t - Math.floor(t); }, cuts = [...Array(11)].map((_, i) => { const u = 1 - 2 * (i + .5) / 11 + (h(i + 20) - .5) * .25, a = i * 2.4 + h(i + 40), q = Math.sqrt(Math.max(0, 1 - u * u)); return [q * Math.cos(a), u, q * Math.sin(a), .66 + .26 * h(i + 60)]; });
      const f = d => { let R = 1, e = 0; for (const c of cuts) { const k = d.x * c[0] + d.y * c[1] + d.z * c[2]; if (k > .1) e += Math.pow(k / c[3], 14); } R = Math.pow(1 + e, -1 / 14); return R * (1 + .025 * Math.sin(d.x * 9 + seed) * Math.sin(d.y * 11) + .02 * Math.sin(d.z * 17 + d.x * 7)); };
      const a = new V3(), b = new V3(), t1 = new V3(), t2 = new V3(), o = new V3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); (Math.abs(v.y) < .7 ? t1.set(0, 1, 0) : t1.set(1, 0, 0)).cross(v).normalize(); t2.crossVectors(v, t1); o.copy(v).multiplyScalar(f(v)); a.copy(v).addScaledVector(t1, .05).normalize(); a.multiplyScalar(f(a)).sub(o); b.copy(v).addScaledVector(t2, .05).normalize(); b.multiplyScalar(f(b)).sub(o); a.cross(b).normalize(); p.setXYZ(i, o.x * 1.25, o.y * .74, o.z); a.set(a.x / 1.25, a.y / .74, a.z).normalize(); nn.setXYZ(i, a.x, a.y, a.z); }
      const t = .8 + .5 * h(1); B.add(g, m.compose(new V3(x, y, z), q.setFromEuler(new THREE.Euler(h(2) * .5, h(3) * 6.3, h(4) * .5)), new V3(s, s, s)).clone(), [STONE[0] * t, STONE[1] * t, STONE[2] * t], 0, .96); },
    done() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aMR', new THREE.Float32BufferAttribute(mr, 2)); g.computeBoundingSphere(); return g; } };
  return B;
}
const V = (x, y, z) => new V3(x, y, z);
function rig(B, { top, size, r, lamp, short }) { // pole up y, rod along x
  const L = size * FLY * short, y = top;
  B.tube(V(0, -.2, 0), V(0, top * .52, 0), r, r, ALU); B.tube(V(0, top * .52 - .1, 0), V(0, top * .52, 0), r * 1.3, r * 1.3, STEEL, .9, .5); B.tube(V(0, top * .52, 0), V(0, top + .10, 0), r * .82, r * .74, ALU); // two sections and a clamp
  B.ball(V(0, top + .10, 0), r * 1.25, ALU, .95, .3); B.tube(V(0, y - .04, 0), V(0, y + .04, 0), r * 1.25, r * 1.25, STEEL, .9, .45);
  B.tube(V(0, y, 0), V(L + .06, y, 0), r * .42, r * .36, ALU, .9, .36, 8); B.ball(V(L + .07, y, 0), r * .5, STEEL);
  B.tube(V(0, y - size * .26, 0), V(size * .30, y - .012, 0), r * .24, r * .24, STEEL, .9, .45, 6); // the latch that holds the rod out
  for (const k of [.33, .67, 1]) B.tube(V(0, y - .05 - size * k - .012, 0), V(0, y - .05 - size * k + .012, 0), r * 1.18, r * 1.18, DARK, .1, .7); // hoist ties
  if (lamp) { B.tube(V(.02, 0, lamp), V(.02, lamp * .9, lamp), .02, .02, STEEL, .8, .5, 6); B.tube(V(.02, lamp * .9, lamp), V(.045, lamp * .9 + .10, lamp * .93), .045, .055, DARK, .2, .6, 10); B.tube(V(.045, lamp * .9 + .099, lamp * .93), V(.046, lamp * .9 + .106, lamp * .929), .046, .046, [.9, .8, .62], 2, .4, 10); } // metalness 2 marks the lens
}

export async function createFlags(G) {
  const low = G.quality === 'low', hy = (x, z) => G.terrain?.height?.(x, z) ?? 0, group = new THREE.Group(); group.name = 'flags';
  const maps = { art: art(low ? 768 : 1536), surf: surface(low ? 384 : 768) }; maps.art.anisotropy = maps.surf.anisotropy = Math.min(low ? 2 : 8, G.renderer?.capabilities.getMaxAnisotropy?.() ?? 1);
  const U = { uUp: { value: 0 }, uW: { value: V(3, 0, 1) }, uF: { value: new THREE.Vector2() }, uPP: { value: [new THREE.Vector4(0, -1e4, 0, 1), new THREE.Vector4(0, -1e4, 0, 1)] }, uPV: { value: [new THREE.Vector4(), new THREE.Vector4()] } };

  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, name: 'flagpole' });
  metal.onBeforeCompile = s => {
    s.uniforms.uUp = U.uUp;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aMR; varying vec2 vMR; varying vec3 vFp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMR = aMR; vFp = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vMR; varying vec3 vFp; uniform float uUp; float fD;\nfloat fH(vec3 p) { return fract(sin(dot(p, vec3(12.9, 78.2, 37.7))) * 43758.5); }\nfloat fN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(fH(i), fH(i + vec3(1, 0, 0)), f.x), mix(fH(i + vec3(0, 1, 0)), fH(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(fH(i + vec3(0, 0, 1)), fH(i + vec3(1, 0, 1)), f.x), mix(fH(i + vec3(0, 1, 1)), fH(i + vec3(1, 1, 1)), f.x), f.y), f.z); }')
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 wn = inverseTransformDirection(normalize(vNormal), viewMatrix); float g = fN(vFp * 34.0) * 0.6 + fN(vFp * 95.0) * 0.4; if (vMR.y > 0.95) diffuseColor.rgb *= 0.55 + 0.9 * g;
          fD = clamp((smoothstep(0.45, 1.0, wn.y) * 0.75 + smoothstep(0.5, 0.0, vFp.y) * 0.22) * (0.35 + 1.1 * g) + 0.06, 0.0, 0.85); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.205, 0.115), fD); }`) // dust settles on top of things and splashes up the foot
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(vMR.y, 0.95, fD);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMR.x > 1.5 ? 0.0 : vMR.x * (1.0 - fD);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (vMR.x > 1.5) totalEmissiveRadiance += vec3(1.0, 0.8, 0.55) * uUp * 14.0;');
  };
  metal.customProgramCacheKey = () => 'flagpole';

  // ---------- the big one
  const gy = hy(HERO.x, HERO.z), hero = new THREE.Group(); hero.position.set(HERO.x, gy, HERO.z); hero.rotation.y = -HEAD; hero.name = 'flag_hero'; group.add(hero);
  const cs = Math.cos(HEAD), sn = Math.sin(HEAD), gl = (x, z) => hy(HERO.x + x * cs - z * sn, HERO.z + x * sn + z * cs) - gy; // ground under a point of the pole's own frame
  { const B = builder(), R = .98; rig(B, { top: HERO.top, size: HERO.h, r: .042, lamp: .42, short: .93 }); B.tube(V(0, 2.50, 0), V(0, 2.58, 0), .062, .062, STEEL, .9, .5);
    for (let i = 0; i < 3; i++) { const a = .55 + i * TAU / 3, c = Math.cos(a), s = Math.sin(a), g = gl(c * R, s * R), f = gl(c * .42, s * .42); B.tube(V(c * .05, 2.54, s * .05), V(c * R, g + .07, s * R), .006, .006, WIRE, .7, .5, 5); B.tube(V(c * .30, lerp(2.54, g, .31), s * .30), V(c * .36, lerp(2.54, g, .37), s * .36), .013, .013, STEEL, .9, .45, 6); // stay and its tightener
      B.tube(V(c * R, g - .15, s * R), V(c * (R - .02), g + .13, s * (R - .02)), .013, .013, STEEL, .9, .5, 6); B.tube(V(0, .62, 0), V(c * .44, f - .04, s * .44), .018, .018, ALU, .9, .42, 8); B.tube(V(c * .44, f - .03, s * .44), V(c * .44, f + .015, s * .44), .07, .07, STEEL, .9, .5);
      for (let k = 0; k < 2; k++) { const t = a + (k ? .16 : -.15), q = R + .02 + k * .03; B.stone(Math.cos(t) * q, gl(Math.cos(t) * q, Math.sin(t) * q) + .035, Math.sin(t) * q, .085 + .02 * k, i * 7 + k + 30); } }
    for (let i = 0; i < 11; i++) { const a = i * 2.4, r = .10 + .030 * i, x = Math.cos(a) * r, z = Math.sin(a) * r, s = .15 - .006 * i; B.stone(x, gl(x, z) + s * .32 + Math.max(0, .10 - r * .5), z, s, i + 3); }
    const o = new THREE.Mesh(B.done(), metal); o.castShadow = o.receiveShadow = true; o.userData.shadowCascades = 7; o.name = 'flag_pole'; hero.add(o); }
  const cloth = createCloth(HERO.h, low ? 24 : 36, low ? 12 : 18), still = V(0, 0, 0), NOPUSH = [], ball = { on: false, x: 0, y: 0, z: 0, r: .62 };
  for (let i = 0; i < 260; i++) cloth.step(1 / 60, still, 0, 0, NOPUSH, ball, 6); cloth.blend(1); // hang it
  const rest = { p: cloth.out.map(v => v / HERO.h), n: cloth.Nn.slice() };
  const geo = new THREE.BufferGeometry(), aP = new THREE.BufferAttribute(cloth.out, 3).setUsage(THREE.DynamicDrawUsage), aN = new THREE.BufferAttribute(cloth.Nn, 3).setUsage(THREE.DynamicDrawUsage); geo.setAttribute('position', aP); geo.setAttribute('normal', aN); geo.setAttribute('uv', new THREE.BufferAttribute(cloth.uv, 2)); geo.setIndex(cloth.index);
  geo.boundingSphere = new THREE.Sphere(V(HERO.h * .95, -.7, 0), HERO.h * 1.5); const sheet = new THREE.Mesh(geo, clothMaterial(maps, HERO.h, U, false)); sheet.position.set(.045, HERO.top - .05, 0); sheet.castShadow = sheet.receiveShadow = true; sheet.userData.shadowCascades = 7; sheet.name = 'flag_cloth'; hero.add(sheet);
  G.colliders?.push({ type: 'cyl', x: HERO.x, z: HERO.z, r: .29, y0: gy - 1, y1: gy + 2.2, seeThrough: true, flag: true }, { type: 'cyl', x: HERO.x, z: HERO.z, r: .1, y0: gy + 2.2, y1: gy + HERO.top, seeThrough: true, flag: true }); // the pole and its legs. All thinner than .3: the controller lets jets land on anything wider, and there is only air between the stays
  for (let i = 0; i < 3; i++) { const a = .55 + i * TAU / 3, x = Math.cos(a) * .85, z = Math.sin(a) * .85; G.colliders?.push({ type: 'cyl', x: HERO.x + x * cs - z * sn, z: HERO.z + x * sn + z * cs, r: .2, y0: gy - 1, y1: gy + 1, seeThrough: true, flag: true }); } // and the pegs

  // ---------- the ring
  const spots = RING.map(([x, z, t], i) => ({ x, z, y: hy(x, z), a: HEAD + t, s: (i % 2 ? -1 : 1) * (.35 + .6 * ((i * .618) % 1)) })), n = spots.length, o4 = new THREE.Object3D();
  const pB = builder(); rig(pB, { top: SMALL.top, size: SMALL.h, r: .024, lamp: .24, short: .93 }); for (let i = 0; i < 3; i++) { const a = .5 + i * TAU / 3, c = Math.cos(a), s = Math.sin(a); pB.tube(V(0, .48, 0), V(c * .36, -.08, s * .36), .011, .011, ALU, .9, .42, 6); } for (let i = 0; i < 8; i++) { const a = i * 2.4 + 1, r = .06 + .032 * i, s = .115 - .005 * i; pB.stone(Math.cos(a) * r, s * .25 + Math.max(0, .06 - r * .4), Math.sin(a) * r, s, i + 50, 1); }
  const poles = new THREE.InstancedMesh(pB.done(), metal, n), sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(rest.p, 3)); sg.setAttribute('normal', new THREE.BufferAttribute(rest.n, 3)); sg.setAttribute('uv', geo.attributes.uv); sg.setIndex(geo.index); sg.setAttribute('aSd', new THREE.InstancedBufferAttribute(Float32Array.from(spots, s => s.s), 1)); sg.boundingSphere = new THREE.Sphere(V(.8, SMALL.top - .4, 0), 1.5);
  const sheets = new THREE.InstancedMesh(sg, clothMaterial(maps, SMALL.h, U, true), n); sheets.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); sheets.customDepthMaterial.onBeforeCompile = s => blow(s, U, false); sheets.customDepthMaterial.customProgramCacheKey = () => 'flagdepth';
  spots.forEach((s, i) => { o4.position.set(s.x, s.y, s.z); o4.rotation.set(0, -s.a, 0); o4.updateMatrix(); poles.setMatrixAt(i, o4.matrix); sheets.setMatrixAt(i, o4.matrix); G.colliders?.push({ type: 'cyl', x: s.x, z: s.z, r: .2, y0: s.y - 1, y1: s.y + SMALL.top, seeThrough: true, flag: true }); });
  for (const o of [poles, sheets]) { o.computeBoundingSphere(); o.castShadow = o.receiveShadow = true; o.userData.shadowCascades = 7; group.add(o); } poles.name = 'flag_poles'; sheets.name = 'flag_sheets';
  group.traverse(o => { o.updateMatrix(); o.matrixAutoUpdate = false; }); G.scene.add(group);

  // ---------- what moves them
  const wind = V(0, 0, 0), local = V(0, 0, 0), slept = V(0, 0, 0), H = 1 / 60, S = [0, 1].map(() => ({ x: 0, y: 0, z: 0, r: 1, vx: 0, vy: 0, vz: 0, out: 0, amp: 0 })); const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), seen = new THREE.Sphere(V(HERO.x + 1.5, gy + 3, HERO.z), 7); let acc = 0, f1 = 0, f2 = 0, quiet = 0, asleep = false, first = true, moved = false;
  const toLocal = (o, x, y, z) => { const dx = x - HERO.x, dz = z - HERO.z; o.x = dx * cs + dz * sn - .045; o.y = y - gy - HERO.top + .05; o.z = -dx * sn + dz * cs; };
  function push(i, pos, vx, vy, vz, out, r, dt) { // moving air dragged along by a body, and what a jet throws out sideways
    const s = S[i], k = 1 - Math.exp(-5 * dt), a = U.uPP.value[i], b = U.uPV.value[i]; if (!pos) { vx = vy = vz = out = 0; } else { toLocal(s, pos.x, pos.y, pos.z); a.set(pos.x, pos.y, pos.z, r); s.r = r; }
    b.x += (vx - b.x) * k; b.y += (vy - b.y) * k; b.z += (vz - b.z) * k; b.w += (out - b.w) * k; s.vx = b.x * cs + b.z * sn; s.vy = b.y; s.vz = -b.x * sn + b.z * cs; s.out = b.w; s.amp = Math.abs(b.x) + Math.abs(b.y) + Math.abs(b.z) + Math.abs(b.w);
  }
  const src = V(0, 0, 0), F = { group, hero, cloth, spots, pos: V(HERO.x, gy, HERO.z), get asleep() { return asleep; },
    update(dt) {
      const P = G.player, away = !!G.hollow?.active || (P?.pos && P.pos.y < -150); group.visible = !away; if (away || !(dt > 0)) return;
      const e = G.env ?? {}, w = e.wind; if (w) { const k = first ? 1 : 1 - Math.exp(-2.2 * dt); wind.x += (w.x - wind.x) * k; wind.z += (w.z - wind.z) * k; } { const u = Math.hypot(wind.x, wind.z), k = u > 18 ? (18 + 8 * (1 - Math.exp((18 - u) / 8))) / u : 1; U.uW.value.copy(wind).multiplyScalar(k); } // past a gale the cloth is simply taut, and a short fixed step has nothing left to shake // cloth has weight: it answers a gust, it does not copy it
      const sp = Math.hypot(wind.x, wind.z), run = Math.min(3.6, .25 + .32 * sp); f1 = (f1 + TAU / 1.7 * run * dt) % TAU; f2 = (f2 + TAU / .92 * run * dt) % TAU; U.uF.value.set((U.uF.value.x + 5.6 / SMALL.h * .8 * run * dt) % TAU, (U.uF.value.y + 10.4 / SMALL.h * .8 * run * dt) % TAU); // waves go from hoist to fly at a third of the wind's speed
      U.uUp.value = damp(U.uUp.value, (e.night ?? 0) > .25 || (G.sun?.elevation ?? 1) < -.02 ? .23 : 0, first ? 99 : 1.5, dt);
      const jk = G.controller?.jet?.k ?? 0, out = P?.pos && !P.indoors && !P.seated; if (out) { src.copy(P.pos); src.y += 1; } push(0, out ? src : null, (P?.vel?.x ?? 0) * .9, jk * -2, (P?.vel?.z ?? 0) * .9, jk * 11, lerp(1.7, 3.2, clamp(jk)), dt);
      const R = G.rover, rs = R?.pos && Math.abs(R.speed ?? 0) > .3; if (rs) { src.copy(R.pos); src.y += 1.2; } push(1, rs ? src : null, (R?.vel?.x ?? 0) * .8, 0, (R?.vel?.z ?? 0) * .8, Math.abs(R?.speed ?? 0) * .25, 3, dt);
      const c = G.camera?.position, d = c ? Math.hypot(c.x - HERO.x, c.z - HERO.z) : 0; if (d > 170 && !first) return; // a speck from here
      if (!first && d > 9) { fr.setFromProjectionMatrix(pm.multiplyMatrices(G.camera.projectionMatrix, G.camera.matrixWorldInverse)); if (!fr.intersectsSphere(seen)) return; } // nobody is looking at it or at its shadow: hold the cloth where it is
      { const q = U.uW.value; local.set(q.x * cs + q.z * sn, 0, -q.x * sn + q.z * cs); }; ball.on = !!out && S[0].y > -HERO.h - 2.2 && Math.hypot(S[0].x - 1.6, S[0].z) < 4; if (ball.on) { ball.x = S[0].x; ball.y = S[0].y; ball.z = S[0].z; }
      if (asleep) { if (S[0].amp + S[1].amp > .4 && Math.min(Math.hypot(S[0].x, S[0].z), Math.hypot(S[1].x, S[1].z)) < 7 || ball.on || local.distanceToSquared(slept) > .35) asleep = false; else return; }
      if (first) { first = false; for (let i = 0; i < 150; i++) cloth.step(H, local, f1, f2, S, ball, 1.2); } // already flying when first seen
      acc = Math.min(acc + dt, .05); moved = false; while (acc >= H) { acc -= H; cloth.step(H, local, f1, f2, S, ball, .8, d < 32 ? 9 : 5); /* a third of the pixels, half the work */ moved = true; }
      cloth.blend(acc / H); aP.needsUpdate = aN.needsUpdate = true;
      if (moved) { quiet = cloth.speed < .006 ? quiet + dt : 0; if (quiet > 1.5) { asleep = true; quiet = 0; slept.copy(local); } }
    } };
  return F;
}
