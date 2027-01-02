// Compact skeletal animation runtime for the astronaut (owned by ANIM).
// Clips are baked to flat arrays so we can phase-sync, mask, inertialise and run IK without three's AnimationMixer.
export const FPS = 30;
export const san = n => n.replace(/[\s.:/[\]]/g, ''); // same rule three's PropertyBinding uses ("DEF-hand.R" -> "DEF-handR")

// ---------- tiny quaternion helpers on flat arrays (x,y,z,w)
export function qmulTo(o, oi, a, ai, b, bi) {
  const ax = a[ai], ay = a[ai + 1], az = a[ai + 2], aw = a[ai + 3], bx = b[bi], by = b[bi + 1], bz = b[bi + 2], bw = b[bi + 3];
  o[oi] = aw * bx + ax * bw + ay * bz - az * by; o[oi + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[oi + 2] = aw * bz + ax * by - ay * bx + az * bw; o[oi + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
export function qinvMulTo(o, oi, a, ai, b, bi) { // conj(a)*b
  const ax = -a[ai], ay = -a[ai + 1], az = -a[ai + 2], aw = a[ai + 3], bx = b[bi], by = b[bi + 1], bz = b[bi + 2], bw = b[bi + 3];
  o[oi] = aw * bx + ax * bw + ay * bz - az * by; o[oi + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[oi + 2] = aw * bz + ax * by - ay * bx + az * bw; o[oi + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
export function qrotTo(o, oi, q, qi, x, y, z) {
  const qx = q[qi], qy = q[qi + 1], qz = q[qi + 2], qw = q[qi + 3];
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  o[oi] = x + qw * tx + qy * tz - qz * ty; o[oi + 1] = y + qw * ty + qz * tx - qx * tz; o[oi + 2] = z + qw * tz + qx * ty - qy * tx;
}
export function qnorm(a, i) { const l = 1 / Math.hypot(a[i], a[i + 1], a[i + 2], a[i + 3]); a[i] *= l; a[i + 1] *= l; a[i + 2] *= l; a[i + 3] *= l; }

export class Rig {
  /** collects the DEF-* bones under rootBone (parents first); rest pose = their current local transform */
  constructor(rootBone) {
    this.bones = []; rootBone.traverse(o => { if (!o.isMesh && /^(root$|DEF-)/.test(o.name)) this.bones.push(o); });
    this.names = this.bones.map(b => san(b.name)); this.n = this.bones.length; this.index = {}; this.names.forEach((n, i) => { this.index[n] = i; });
    this.parent = this.bones.map(b => { let p = b.parent; while (p && this.bones.indexOf(p) < 0) p = p.parent; return p ? this.bones.indexOf(p) : -1; });
    this.q0 = new Float32Array(this.n * 4); this.t0 = new Float32Array(this.n * 3);
    this.bones.forEach((b, i) => { b.quaternion.toArray(this.q0, i * 4); b.position.toArray(this.t0, i * 3); });
    this.hips = this.index['DEF-hips'];
    this.W = new Float32Array(this.n * 4); this.P = new Float32Array(this.n * 3); // model-space FK result
    const rest = this.pose(); this.fk(rest); this.W0 = this.W.slice(); this.P0 = this.P.slice();
  }
  pose() { return { q: this.q0.slice(), h: this.t0.slice(this.hips * 3, this.hips * 3 + 3) }; }
  i(name) { const s = san(name); return this.index[s] ?? this.index['DEF-' + s] ?? -1; }
  fk(p, from = 0) {
    const { W, P, parent, t0, hips } = this, q = p.q;
    for (let k = from; k < this.n; k++) {
      const a = parent[k], k4 = k * 4, k3 = k * 3;
      if (a < 0) { for (let e = 0; e < 4; e++) W[k4 + e] = q[k4 + e]; for (let e = 0; e < 3; e++) P[k3 + e] = t0[k3 + e]; continue; }
      qmulTo(W, k4, W, a * 4, q, k4);
      if (k === hips) qrotTo(P, k3, W, a * 4, p.h[0], p.h[1], p.h[2]); else qrotTo(P, k3, W, a * 4, t0[k3], t0[k3 + 1], t0[k3 + 2]);
      P[k3] += P[a * 3]; P[k3 + 1] += P[a * 3 + 1]; P[k3 + 2] += P[a * 3 + 2];
    }
  }
  /** pre-rotate bone k by a model-axis rotation r (uses W of the parent; re-run fk before reading children) */
  rotModel(p, k, r) {
    const a = this.parent[k] * 4, k4 = k * 4;
    qmulTo(_t, 0, this.W, a, p.q, k4); qmulTo(_t, 4, r, 0, _t, 0); qinvMulTo(p.q, k4, this.W, a, _t, 4); qnorm(p.q, k4);
  }
  /** set bone k so that its model-space rotation equals w */
  setModel(p, k, w) { qinvMulTo(p.q, k * 4, this.W, this.parent[k] * 4, w, 0); qnorm(p.q, k * 4); }
  write(p) {
    for (let k = 0; k < this.n; k++) this.bones[k].quaternion.fromArray(p.q, k * 4);
    this.bones[this.hips].position.fromArray(p.h);
  }
}
const _t = new Float32Array(16);

export class Clip {
  constructor(rig, anim) {
    const x = anim.userData || {}; this.name = anim.name; this.x = x;
    this.dur = x.duration || anim.duration; this.loop = !!x.loop; this.speed = x.speed || 0; this.events = x.events || []; this.contacts = x.contacts || [];
    const F = this.F = Math.max(2, Math.round(this.dur * FPS) + 1), n = rig.n; this.n = n;
    this.q = new Float32Array(F * n * 4); this.h = new Float32Array(F * 3);
    for (let f = 0; f < F; f++) { this.q.set(rig.q0, f * n * 4); this.h.set(rig.t0.subarray(rig.hips * 3, rig.hips * 3 + 3), f * 3); }
    for (const tr of anim.tracks) {
      const dot = tr.name.lastIndexOf('.'), k = rig.i(tr.name.slice(0, dot)), prop = tr.name.slice(dot + 1); if (k < 0) continue;
      const isQ = prop === 'quaternion'; if (!isQ && !(prop === 'position' && k === rig.hips)) continue;
      const T = tr.times, V = tr.values, c = isQ ? 4 : 3, D = isQ ? this.q : this.h; let j = 0;
      for (let f = 0; f < F; f++) {
        const t = f / FPS; while (j < T.length - 2 && T[j + 1] <= t) j++;
        const o = isQ ? (f * n + k) * 4 : f * 3;
        if (T.length === 1 || t <= T[0]) { for (let e = 0; e < c; e++) D[o + e] = V[e]; } else {
          const u = Math.min(1, (t - T[j]) / (T[j + 1] - T[j])), a = j * c, b = a + c; let s = 1;
          if (isQ && V[a] * V[b] + V[a + 1] * V[b + 1] + V[a + 2] * V[b + 2] + V[a + 3] * V[b + 3] < 0) s = -1;
          for (let e = 0; e < c; e++) D[o + e] = V[a + e] * (1 - u) + V[b + e] * u * s;
        }
        if (isQ) { qnorm(D, o); if (f) { const p = o - n * 4; if (D[p] * D[o] + D[p + 1] * D[o + 1] + D[p + 2] * D[o + 2] + D[p + 3] * D[o + 3] < 0) for (let e = 0; e < 4; e++) D[o + e] *= -1; } }
      }
    }
    if (this.loop && this.speed) { this.soften(); this.soften(); }
  }
  /** binomial blur over three keys, for the gaits: toe-off was baked as a corner (0 to 350 deg/s within one key). Foot locking keeps the contacts honest */
  soften() {
    const { q, h, F, n } = this, n4 = n * 4, Q = q.slice(), H = h.slice(), N = F - 1;
    for (let f = 0; f < F; f++) { const a = (f + N - 1) % N * n4, b = f % N * n4, c = (f + 1) % N * n4, o = f * n4;
      for (let i = 0; i < n4; i += 4) { let da = 0, dc = 0; for (let e = i; e < i + 4; e++) { da += Q[a + e] * Q[b + e]; dc += Q[c + e] * Q[b + e]; } da = da < 0 ? -.25 : .25; dc = dc < 0 ? -.25 : .25; for (let e = i; e < i + 4; e++) q[o + e] = Q[b + e] * .5 + Q[a + e] * da + Q[c + e] * dc; qnorm(q, o + i); }
      for (let e = 0; e < 3; e++) h[f * 3 + e] = H[f % N * 3 + e] * .5 + H[(f + N - 1) % N * 3 + e] * .25 + H[(f + 1) % N * 3 + e] * .25; }
  }
  sample(t, out) {
    const F1 = this.F - 1; let u = this.loop ? ((t / this.dur) % 1 + 1) % 1 * F1 : Math.min(F1, Math.max(0, t / this.dur * F1));
    const f = Math.min(F1 - 1, Math.floor(u)); u -= f; const n4 = this.n * 4, Q = this.q, o = out.q, H = this.h, h = out.h;
    // cubic through four samples: straight lines between 30 Hz keys give every joint a new speed 30 times a second, which shows as a fine rattle at 60 Hz and up
    const f0 = f > 0 ? f - 1 : this.loop ? F1 - 1 : 0, f3 = f + 2 <= F1 ? f + 2 : this.loop ? 1 : F1, a = f0 * n4, b = f * n4, c = b + n4, d = f3 * n4, u2 = u * u, u3 = u2 * u;
    const wa = (-u3 + 2 * u2 - u) * .5, wb = (3 * u3 - 5 * u2 + 2) * .5, wc = (-3 * u3 + 4 * u2 + u) * .5, wd = (u3 - u2) * .5;
    for (let i = 0; i < n4; i += 4) {
      const bx = Q[b + i], by = Q[b + i + 1], bz = Q[b + i + 2], bw = Q[b + i + 3], ka = Q[a + i] * bx + Q[a + i + 1] * by + Q[a + i + 2] * bz + Q[a + i + 3] * bw < 0 ? -wa : wa, kd = Q[d + i] * bx + Q[d + i + 1] * by + Q[d + i + 2] * bz + Q[d + i + 3] * bw < 0 ? -wd : wd;
      const x = Q[a + i] * ka + bx * wb + Q[c + i] * wc + Q[d + i] * kd, y = Q[a + i + 1] * ka + by * wb + Q[c + i + 1] * wc + Q[d + i + 1] * kd, z = Q[a + i + 2] * ka + bz * wb + Q[c + i + 2] * wc + Q[d + i + 2] * kd, w = Q[a + i + 3] * ka + bw * wb + Q[c + i + 3] * wc + Q[d + i + 3] * kd, l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
      o[i] = x * l; o[i + 1] = y * l; o[i + 2] = z * l; o[i + 3] = w * l;
    }
    for (let e = 0; e < 3; e++) h[e] = H[f0 * 3 + e] * wa + H[f * 3 + e] * wb + H[f * 3 + 3 + e] * wc + H[f3 * 3 + e] * wd;
    return out;
  }
  /** 0..1 contact weight of foot 'L'|'R' at phase p, soft edges. contacts: [{foot,p0,p1}] in phase units, may wrap */
  contact(foot, p) {
    let r = 0; const e = 0.035;
    for (const c of this.contacts) if (c.foot === foot) { if (c.p1 - c.p0 >= 1) return 1; const len = c.p1 - c.p0, d = ((p - c.p0) % 1 + 1) % 1; if (d <= len) r = Math.max(r, Math.min(1, d / e, (len - d) / e)); }
    return r;
  }
}

/** out = lerp(out, src, w * mask[bone]); mask.hips scales the hips translation */
export function mixPose(out, src, w, mask) {
  const o = out.q, s = src.q, n = o.length;
  for (let i = 0; i < n; i += 4) {
    const m = mask ? w * mask[i >> 2] : w; if (m <= 0.0005) continue;
    const d = o[i] * s[i] + o[i + 1] * s[i + 1] + o[i + 2] * s[i + 2] + o[i + 3] * s[i + 3], b = d < 0 ? -m : m, a = 1 - m;
    const x = o[i] * a + s[i] * b, y = o[i + 1] * a + s[i + 1] * b, z = o[i + 2] * a + s[i + 2] * b, q = o[i + 3] * a + s[i + 3] * b, l = 1 / Math.sqrt(x * x + y * y + z * z + q * q);
    o[i] = x * l; o[i + 1] = y * l; o[i + 2] = z * l; o[i + 3] = q * l;
  }
  const m = mask ? w * (mask.hips ?? 0) : w; for (let e = 0; e < 3; e++) out.h[e] += (src.h[e] - out.h[e]) * m;
}
export function copyPose(out, src) { out.q.set(src.q); for (let e = 0; e < 3; e++) out.h[e] = src.h[e]; }

/** Inertialisation: when the source pose jumps, keep moving the way the body was already moving and let the difference die away
 *  like a critically damped spring. Position and speed are both continuous, so no joint ever snaps to a new speed. */
export class Inertializer {
  constructor(n) { this.n = n; this.x = new Float32Array(n * 3 + 3); this.v = new Float32Array(n * 3 + 3); this.vo = new Float32Array(n * 3 + 3); this.src = new Float32Array(n * 4); this.sh = [0, 0, 0]; this.t = 9; this.w = 10; this.fresh = false; this.last = null; this.pending = 0; }
  /** T = seconds until the change is practically over. Call it in the frame the source changes, before apply(). */
  start(T) { this.pending = T; }
  apply(p, dt) {
    const { x, v, vo, n } = this, q = p.q, r = _t, n3 = n * 3, last = this.last;
    if (this.pending && last) {
      const w = this.w = 4.6 / this.pending, cap = .55 * w; // cap: borrowed speed may carry a joint about 11 degrees too far, not more
      for (let k = 0; k < n; k++) { const i = k * 3, j = k * 4; qinvMulTo(r, 0, q, j, last.q, j); rotvec(r, x, i); const l = Math.hypot(vo[i], vo[i + 1], vo[i + 2]), m = l > cap ? cap / l : 1; for (let e = 0; e < 3; e++) { v[i + e] = vo[i + e] * m; x[i + e] += v[i + e] * dt; } }
      for (let e = 0; e < 3; e++) { v[n3 + e] = Math.max(-1.5, Math.min(1.5, vo[n3 + e])); x[n3 + e] = last.h[e] - p.h[e] + v[n3 + e] * dt; }
      this.src.set(q); for (let e = 0; e < 3; e++) this.sh[e] = p.h[e]; this.fresh = true; this.t = 0;
    } else if (this.t * this.w < 11) {
      if (this.fresh) { // one frame later the speed of the new source is known: only the difference has to be absorbed
        this.fresh = false; const cap = .55 * this.w;
        for (let k = 0; k < n; k++) { const i = k * 3, j = k * 4; qinvMulTo(r, 0, this.src, j, q, j); rotvec(r, r, 4); const l = Math.hypot(r[4], r[5], r[6]) / dt, m = (l > cap ? cap / l : 1) / dt; for (let e = 0; e < 3; e++) v[i + e] -= r[4 + e] * m; }
        for (let e = 0; e < 3; e++) v[n3 + e] -= Math.max(-1.5, Math.min(1.5, (p.h[e] - this.sh[e]) / dt));
      }
      const w = this.w, e_ = Math.exp(-w * dt); for (let i = 0; i < n3 + 3; i++) { const j = v[i] + w * x[i]; x[i] = (x[i] + j * dt) * e_; v[i] = (v[i] - w * j * dt) * e_; }
    }
    if (this.t * this.w < 11) {
      for (let k = 0; k < n; k++) { const i = k * 3, j = k * 4, a = Math.hypot(x[i], x[i + 1], x[i + 2]), m = a > 1e-5 ? Math.sin(a / 2) / a : .5; r[0] = x[i] * m; r[1] = x[i + 1] * m; r[2] = x[i + 2] * m; r[3] = Math.cos(a / 2); qmulTo(r, 4, q, j, r, 0); q[j] = r[4]; q[j + 1] = r[5]; q[j + 2] = r[6]; q[j + 3] = r[7]; qnorm(q, j); }
      for (let e = 0; e < 3; e++) p.h[e] += x[n3 + e]; this.t += dt;
    }
    if (!last) { this.last = { q: q.slice(), h: [p.h[0], p.h[1], p.h[2]] }; vo.fill(0); this.pending = 0; return; }
    for (let k = 0; k < n; k++) { const j = k * 4; qinvMulTo(r, 0, last.q, j, q, j); rotvec(r, vo, k * 3); } const d = 1 / dt; for (let i = 0; i < n3; i++) vo[i] *= d; for (let e = 0; e < 3; e++) vo[n3 + e] = (p.h[e] - last.h[e]) * d;
    this.pending = 0; copyPose(last, p);
  }
}
/** rotation vector (axis * angle, short way round) of the quaternion at r[0..3] */
function rotvec(r, o, i) { const s = r[3] < 0 ? -1 : 1, l = Math.hypot(r[0], r[1], r[2]), m = l > 1e-6 ? s * 2 * Math.atan2(l, r[3] * s) / l : 2 * s, a = r[0], b = r[1], c = r[2]; o[i] = a * m; o[i + 1] = b * m; o[i + 2] = c * m; }
