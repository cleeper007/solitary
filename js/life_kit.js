// Shared plumbing for the surface species: one lit, hazed, translucent material whose vertices are built in the shader,
// and one soft ground/air glow material. Importing FOG_GLSL from sky.js keeps the haze identical to everything else.
import * as THREE from 'three';
import { FOG_GLSL, ATM_UNIFORMS } from './sky.js';

export const shared = { uT: { value: 0 }, uPx: { value: .001 }, uSunE: { value: new THREE.Color(0, 0, 0) }, uAmb: { value: new THREE.Vector3(.003, .003, .003) }, uWind: { value: new THREE.Vector4(1, 0, .1, 0) }, uWindP: { value: new THREE.Vector2() } };
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const sst = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const hourIn = (h, a, b) => a < b ? h >= a && h < b : h >= a || h < b;
export const BIG = new THREE.Sphere(new THREE.Vector3(), 1e6);

/* One gust field for everything that bends: waves that roll downwind over the ground at the speed of the wind. uWind: direction x z, strength 0..1, phase.
   The phase is carried from where the player stands, so a slow change of direction turns the waves about the player and never sweeps them sideways far from the origin. */
const GK = .52, W = shared.uWind.value, WP = shared.uWindP.value;
export function blowWind(G, dt) {
  const w = G.env?.wind, P = G.player?.pos; if (!w || !P) return; const sp = Math.hypot(w.x, w.z), k = 1 - Math.exp(-dt * .5); W.w -= ((P.x - WP.x) * W.x + (P.z - WP.y) * W.y) * GK; WP.set(P.x, P.z);
  if (sp > .1) { W.x += (w.x / sp - W.x) * k; W.y += (w.z / sp - W.y) * k; const l = Math.hypot(W.x, W.y) || 1; W.x /= l; W.y /= l; } W.z += (clamp(.06 + sp / 26) - W.z) * k; W.w = (W.w + dt * GK * (1.1 + .55 * sp)) % 12.5663706;
}
/** how hard the gust leans on this spot, 0..1 */
export const gust = (x, z) => { const a = .5 + .5 * Math.sin(((x - WP.x) * W.x + (z - WP.y) * W.y) * GK - W.w); return W.z * (.3 + .7 * a * a); };

export const NOISE = /* glsl */`
#ifndef LIFE_NOISE
#define LIFE_NOISE
uniform vec4 uWind; uniform vec2 uWindP; float gust(vec2 p) { float a = 0.5 + 0.5 * sin(dot(p - uWindP, uWind.xy) * 0.52 - uWind.w); return uWind.z * (0.3 + 0.7 * a * a); }
float h21(vec2 p) { p = mod(p, 251.0); p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0)), f.x), f.y); }
#endif
`;
const KEEP_A = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }; // target alpha belongs to TAA and AO

/** vert: GLSL defining void lifeVertex(out vec3 P, out vec3 N) in world space; frag: GLSL defining void lifeShade(vec3 n, vec3 rd, vec3 back, inout vec3 albedo, inout float alpha, out vec3 glow) where back = sunlight arriving from behind the surface */
export function organic({ key, vert, frag, uniforms = {}, dynamic = false, transparent = false, roughness = .7 }) {
  const m = new THREE.MeshStandardMaterial({ roughness, metalness: 0, side: THREE.DoubleSide, transparent, ...(transparent ? { depthWrite: false, ...KEEP_A, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor } : {}) });
  if (dynamic) m.defines.TAA_DYNAMIC = 1;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared, uniforms);
    s.vertexShader = s.vertexShader.replace('void main() {', `uniform float uT, uPx; varying vec3 vLW;\n${NOISE}${vert}\nvoid main() {\n vec3 lifeP, lifeN; lifeVertex(lifeP, lifeN); vLW = lifeP;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = lifeN;').replace('#include <begin_vertex>', 'vec3 transformed = lifeP;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform float uT; uniform vec3 uSunE; varying vec3 vLW;\n${NOISE}${frag}\nvoid main() {\n vec3 lifeGlow = vec3(0.0);`)
      .replace('#include <normal_fragment_maps>', /* glsl */`
        { vec3 rd = normalize(vLW - cameraPosition), wn = normalize(normal * mat3(viewMatrix)); vec3 back = vec3(0.0);
          #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
            float bl = max(-dot(wn, uAtm[0].xyz), 0.0); if (bl > 0.0 && uSunE.g > 0.002) back = uSunE * bl * atmSunShadow(-vViewPosition, viewMatrix) * 0.3183;
          #endif
          lifeShade(wn, rd, back, diffuseColor.rgb, diffuseColor.a, lifeGlow); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += lifeGlow;');
  };
  m.customProgramCacheKey = () => 'sol-life-' + key; return m;
}

/** unlit glow and stain: frag defines vec4 glowShade() = premultiplied light to add, alpha = how much of what is behind is darkened */
/** mul: frag returns how much light falls on the ground there (and how much shade); what is already drawn is multiplied, so pebbles and ripples stay crisp in the glow. Drawn in the opaque pass (renderOrder 1), before the creatures (2), so it never tints them */
export function glowMaterial({ vert, frag, uniforms = {}, mul = false }) {
  return new THREE.ShaderMaterial({
    uniforms: { ...ATM_UNIFORMS, ...shared, ...uniforms }, transparent: !mul, depthWrite: false, side: THREE.DoubleSide, ...KEEP_A, blendSrc: mul ? THREE.DstColorFactor : THREE.OneFactor, blendDst: mul ? THREE.ZeroFactor : THREE.OneMinusSrcAlphaFactor,
    vertexShader: `uniform float uT, uPx; varying vec3 vLW;\n${NOISE}
      // depth is pulled towards the eye so a decal laid on coarse ground triangles never sinks into them
      vec4 lay(vec3 w, float pull) { vLW = w; vec4 v = viewMatrix * vec4(w, 1.0), c = projectionMatrix * v; float d = -v.z, k = max(d - pull - 0.006 * d, d * 0.5); vec4 b = projectionMatrix * vec4(v.xy, -k, 1.0); c.z = b.z / b.w * c.w; return c; }
      ${vert}`,
    fragmentShader: `uniform float uT; uniform vec3 uAmb; varying vec3 vLW;\n${FOG_GLSL}${NOISE}${frag}
      void main() { vec4 g = glowShade(); vec3 T; atmHaze(vLW - cameraPosition, cameraPosition.y, T); float t = dot(T, vec3(0.3, 0.5, 0.2)); ${mul ? 'gl_FragColor = vec4(1.0 + (min(max(g.rgb, 0.0) / uAmb, vec3(60.0)) - clamp(g.a, 0.0, 1.0)) * t, 1.0);' : 'gl_FragColor = vec4(max(g.rgb, 0.0) * T, clamp(g.a, 0.0, 1.0) * t);'} if (!(gl_FragColor.r + gl_FragColor.g + gl_FragColor.b < 1e4)) gl_FragColor = vec4(${mul ? '1.0' : '0.0'}); }`,
  });
}
export const addMesh = (group, geo, mat, name, order = 0) => { geo.boundingSphere = BIG; const m = new THREE.Mesh(geo, mat); m.name = name; m.frustumCulled = false; m.matrixAutoUpdate = false; m.castShadow = false; m.receiveShadow = true; m.renderOrder = order; group.add(m); return m; };
export function instanced(base, attrs, count) { // base: BufferGeometry, attrs: {name: [itemSize, dynamic?]}
  const g = new THREE.InstancedBufferGeometry(); g.index = base.index; for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
  for (const k in attrs) { const a = new THREE.InstancedBufferAttribute(new Float32Array(count * attrs[k][0]), attrs[k][0]); if (attrs[k][1]) a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
  g.instanceCount = count; return g;
}

/** 0..1: how much a lit helmet or rover lamp already floods this spot. A cold glow on the ground drowns in it. */
const Lp = new THREE.Vector3(), Ld = new THREE.Vector3(), Rp = new THREE.Vector3(); let lampOn = 0, lights2 = 0, Ry = 0;
export function aimLamps(G) {
  const P = G.player, e = P?.lampLight, R = G.rover; lampOn = P?.lamps && e?.target ? 1 : 0; lights2 = R?.headlights && R.pos ? 1 : 0;
  if (lampOn) { Lp.setFromMatrixPosition(e.matrixWorld); Ld.setFromMatrixPosition(e.target.matrixWorld).sub(Lp).normalize(); } if (lights2) { Rp.copy(R.pos); Ry = R.yaw; }
}
export function lampLit(x, y, z) {
  let k = 0;
  if (lampOn) { const dx = x - Lp.x, dy = y - Lp.y, dz = z - Lp.z, d = Math.hypot(dx, dy, dz) || 1; k = sst(.872, .96, (dx * Ld.x + dy * Ld.y + dz * Ld.z) / d) * (1 - sst(9, 30, d)); }
  if (lights2) { const dx = x - Rp.x, dz = z - Rp.z, d = Math.hypot(dx, dz) || 1; k = Math.max(k, sst(.82, .93, (dx * Math.sin(Ry) + dz * Math.cos(Ry)) / d) * (1 - sst(18, 45, d))); }
  return k;
}
