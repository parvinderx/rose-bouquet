// Builds the particle buffers. Rose particles store only *where on which petal* they live
// (u, v on a parametric petal); the GPU evaluates the petal surface every frame, so blooming
// and wind move whole petals coherently — particles never scatter.
import * as THREE from 'three'
import { ROSES, LEAVES, BREATH, WRAP_SHEETS, WAIST, WAIST_R, wrapPoint, rng, stemCurve } from './layout'

const GOLDEN = 2.39996323
export const PER_ROSE = 10200
export const PETALS = 22

const petalShape = (u) => {
  const x = 2 * Math.pow(u, 1.3) - 1
  return Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(x), 2.4)))
}

// Index buffer for a grid of nu × nv vertices laid out row by row (u major).
function gridIndex(idx, start, nu, nv) {
  for (let i = 0; i < nu - 1; i++)
    for (let j = 0; j < nv - 1; j++) {
      const a = start + i * nv + j, b = a + nv
      idx.push(a, b, a + 1, a + 1, b, b + 1)
    }
}

/**
 * Solid roses: the same petal descriptions as the particle roses, but each petal is a smooth
 * triangle grid over (u, v). The vertex shader shapes, blooms and lights it exactly as before.
 */
export function buildRoseMesh() {
  const NU = 20, NV = 15
  const verts = []
  const idx = []
  ROSES.forEach((r) => {
    const R = rng(1000 + r.id)
    const petals = Array.from({ length: PETALS }, (_, i) => {
      const k = i / (PETALS - 1)
      return {
        k, theta: i * GOLDEN + r.spin + (R() - 0.5) * 0.15,
        L: (0.36 + 0.78 * Math.pow(k, 0.8)) * (0.93 + R() * 0.14),
        W: (0.24 + 0.58 * Math.pow(k, 0.7)) * (0.9 + R() * 0.2),
        r0: 0.05 + 0.2 * k, jit: (R() - 0.5) * 9,
      }
    })
    const grid = (pt, type, nu, nv, uv) => {
      gridIndex(idx, verts.length, nu, nv)
      for (let i = 0; i < nu; i++)
        for (let j = 0; j < nv; j++) {
          const [u, v] = uv(i / (nu - 1), j / (nv - 1))
          verts.push({ r, pt, type, u, v, w: pt.k })
        }
    }
    petals.forEach((p) => grid(p, 0, NU, NV, (a, b) => [0.004 + 0.996 * a, b * 2 - 1]))
    for (let s = 0; s < 5; s++) {
      const sp = { theta: (s / 5) * Math.PI * 2 + r.spin + 0.4, k: 0.5, L: 1.0 + R() * 0.2, W: 0.26, r0: 0.27, jit: 0 }
      grid(sp, 1, 10, 6, (a, b) => [0.01 + 0.99 * a, b * 2 - 1])
    }
    grid({ theta: 0, k: 0, L: 0, W: 0, r0: 0, jit: 0 }, 2, 9, 13, (a, b) => [a, b])
  })
  const n = verts.length
  const at = { position: new Float32Array(n * 3), aRoseA: new Float32Array(n * 4), aRoseB: new Float32Array(n * 4), aRoseT: new Float32Array(n * 4), aPetal: new Float32Array(n * 4), aPetal2: new Float32Array(n * 4), aUV: new Float32Array(n * 4) }
  verts.forEach(({ r, pt, type, u, v, w }, i) => {
    at.aRoseA.set([r.head.x, r.head.y, r.head.z, r.size], i * 4)
    at.aRoseB.set([r.axis.x, r.axis.y, r.axis.z, r.spin], i * 4)
    at.aRoseT.set([r.appear, r.bloom, r.dur, r.final], i * 4)
    at.aPetal.set([pt.theta, pt.k, pt.L, pt.W], i * 4)
    at.aPetal2.set([pt.r0, pt.jit, type, r.id], i * 4)
    // aUV.z/w = 0.3: no per-particle stagger, so each petal moves as one piece
    at.aUV.set([u, v, 0.3, 0.3 + w], i * 4)
  })
  return { attributes: at, count: n, index: idx }
}

export function buildRoses(density = 1) {
  const per = Math.round(PER_ROSE * density)
  const n = Math.ceil(ROSES.length * per * 1.06) // headroom for per-petal rounding
  const A = (k) => new Float32Array(n * k)
  const at = { position: A(3), aRoseA: A(4), aRoseB: A(4), aRoseT: A(4), aPetal: A(4), aPetal2: A(4), aUV: A(4) }
  let o = 0
  const counts = []
  ROSES.forEach((r) => {
    const R = rng(1000 + r.id)
    const start = o
    // petal guides for this rose (phyllotaxis: inner -> outer)
    const petals = Array.from({ length: PETALS }, (_, i) => {
      const k = i / (PETALS - 1)
      return {
        k, theta: i * GOLDEN + r.spin + (R() - 0.5) * 0.15,
        L: (0.36 + 0.78 * Math.pow(k, 0.8)) * (0.93 + R() * 0.14),
        W: (0.24 + 0.58 * Math.pow(k, 0.7)) * (0.9 + R() * 0.2),
        r0: 0.05 + 0.2 * k, jit: (R() - 0.5) * 9,
      }
    })
    const area = petals.map((p) => p.L * p.W)
    const total = area.reduce((a, b) => a + b, 0)
    const nSepal = Math.round(per * 0.06), nHip = Math.round(per * 0.025)
    const nPetal = per - nSepal - nHip
    const put = (pt, u, v, type) => {
      at.aRoseA.set([r.head.x, r.head.y, r.head.z, r.size], o * 4)
      at.aRoseB.set([r.axis.x, r.axis.y, r.axis.z, r.spin], o * 4)
      at.aRoseT.set([r.appear, r.bloom, r.dur, r.final], o * 4)
      at.aPetal.set([pt.theta, pt.k, pt.L, pt.W], o * 4)
      at.aPetal2.set([pt.r0, pt.jit, type, r.id], o * 4)
      at.aUV.set([u, v, R(), R()], o * 4)
      o++
    }
    petals.forEach((p, i) => {
      const cnt = Math.round((nPetal * area[i]) / total)
      for (let c = 0; c < cnt; c++) {
        let u, v
        if (c % 9 === 0) {
          // a share of particles traces the petal rim so every petal reads clearly
          u = 0.08 + R() * 0.92
          v = (R() < 0.5 ? -1 : 1) * (0.95 + R() * 0.05)
          if (R() < 0.3) { u = 0.94 + R() * 0.06; v = R() * 2 - 1 }
        } else {
          do { u = R() } while (R() > petalShape(u) + 0.05)
          v = R() * 2 - 1
        }
        put(p, u, v, 0)
      }
    })
    for (let s = 0; s < 5; s++) {
      const sp = { theta: (s / 5) * Math.PI * 2 + r.spin + 0.4, k: 0.5, L: 1.0 + R() * 0.2, W: 0.26, r0: 0.27, jit: 0 }
      for (let c = 0; c < nSepal / 5; c++) put(sp, Math.sqrt(R()), R() * 2 - 1, 1)
    }
    const hip = { theta: 0, k: 0, L: 0, W: 0, r0: 0, jit: 0 }
    for (let c = 0; c < nHip; c++) put(hip, R(), R(), 2)
    counts.push(o - start)
  })
  for (const k in at) at[k] = at[k].slice(0, o * (at[k].length / n))
  return { attributes: at, count: o, perRose: counts }
}

/* ---------------------------------------------------------------- foliage: leaves, stems, thorns */
export function buildFoliage(density = 1) {
  const recs = []
  const R = rng(4242)
  const roseInfo = (id) => (id < 0 ? [0, 0, 0, -1] : [ROSES[id].head.x, ROSES[id].head.y, ROSES[id].head.z, ROSES[id].appear])

  // leaves
  LEAVES.forEach((lf) => {
    const N = lf.normal.clone().normalize()
    const Dv = lf.dirv.clone().addScaledVector(N, -lf.dirv.dot(N)).normalize()
    const S = N.clone().cross(Dv).normalize()
    const Ll = 0.95 * lf.size, Wl = 0.36 * lf.size
    const fold = 0.35 + R() * 0.2, curl = 0.2 + R() * 0.25
    const cnt = Math.round(2200 * lf.size * lf.size * density)
    for (let c = 0; c < cnt; c++) {
      let u, v
      if (c % 10 === 0) { u = R(); v = (R() - 0.5) * 0.06 } // midrib
      else {
        do { u = R() } while (R() > Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.72))), 0.9) + 0.03)
        v = R() * 2 - 1
      }
      const w = Wl * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.72))), 0.9) * (1 + 0.05 * Math.sin(u * 40))
      const p = lf.base.clone().addScaledVector(Dv, u * Ll).addScaledVector(S, v * w)
        .addScaledVector(N, fold * Math.abs(v) * w * 0.4 - curl * u * u * Ll * 0.25)
      recs.push({ p, base: lf.base, rose: roseInfo(lf.rose), info: [0, lf.rose, lf.appear, lf.seed], param: [u, v, lf.rose < 0 ? 1 : 0.12, R()], n: N })
    }
  })

  // stems + thorns
  ROSES.forEach((r) => {
    const path = stemCurve(r)
    const cnt = Math.round(700 * density)
    const rad = 0.045
    const up = new THREE.Vector3(0, 0, 1)
    for (let c = 0; c < cnt; c++) {
      const s = R()
      const P = path.getPointAt(s), T = path.getTangentAt(s)
      const A = T.clone().cross(up).normalize(), B = T.clone().cross(A).normalize()
      const ang = R() * Math.PI * 2
      const nrm = A.clone().multiplyScalar(Math.cos(ang)).addScaledVector(B, Math.sin(ang))
      recs.push({ p: P.clone().addScaledVector(nrm, rad), base: P, rose: roseInfo(r.id), info: [1, r.id, r.appear, R()], param: [s, Math.cos(ang), s, R()], n: nrm })
    }
    // a few small thorns along the visible lower stems
    for (let k = 0; k < 4; k++) {
      const s = 0.5 + k * 0.1 + R() * 0.05
      const P = path.getPointAt(s), T = path.getTangentAt(s)
      const side = T.clone().cross(up).normalize().multiplyScalar(k % 2 ? 1 : -1)
      for (let c = 0; c < 70 * density; c++) {
        const h = R()
        const q = P.clone().addScaledVector(side, rad + h * 0.09).addScaledVector(T, h * 0.04).addScaledVector(new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5), (1 - h) * 0.025)
        recs.push({ p: q, base: P, rose: roseInfo(r.id), info: [2, r.id, r.appear, R()], param: [s, h, s, R()], n: side })
      }
    }
  })

  // wrapping paper (kind 3): pleated sheets fanned from the waist
  const NONE = [0, 0, 0, -1]
  WRAP_SHEETS.forEach((sh) => {
    const h = sh.top - WAIST.y
    const scale = sh.layer ? 0.97 : 1
    const cnt = Math.round(1300 * h * sh.aw * 4.4 * density)
    for (let c = 0; c < cnt; c++) {
      const v = R() * 2 - 1
      const rimPt = c % 14 === 0 // a share traces the crinkled top edge so it reads crisply
      const u = rimPt ? 0.985 + R() * 0.015 : Math.sqrt(R())
      const a = sh.ac + v * sh.aw
      const topY = sh.top - 0.55 * v * v + 0.09 * Math.sin(v * 17 + sh.seed * 9) + 0.04 * Math.sin(v * 41 + sh.seed * 3)
      const y = WAIST.y + u * (topY - WAIST.y)
      const p = wrapPoint(a, y, scale)
      // pleats: the paper folds in and out across its width, more toward the open top
      const out = new THREE.Vector3(Math.sin(a), -0.25, Math.cos(a)).normalize()
      const tan = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a))
      const ph = v * sh.aw * 6 + sh.seed * 5
      p.addScaledVector(out, 0.09 * Math.sin(ph) * u)
      const nrm = out.clone().addScaledVector(tan, -0.55 * Math.cos(ph) * u).normalize()
      recs.push({ p, base: p.clone(), rose: NONE, info: [3, -1, sh.appear, sh.seed], param: [u, v, sh.layer, R()], n: nrm })
    }
  })

  // satin ribbon (kind 4): a band around the waist, a knot, two loops and two tails
  const front = new THREE.Vector3(WAIST.x, WAIST.y, WAIST.z + (WAIST_R + 0.05) * 0.95 + 0.07)
  const BOW = 1.6 // bow size
  // bow parts are built around the knot, then scaled up from it
  const rib = (p, n, part, s) => {
    if (part > 0) p = front.clone().addScaledVector(p.clone().sub(front), BOW)
    recs.push({ p, base: p.clone(), rose: NONE, info: [4, -1, 12.6, R()], param: [s, 0, part, R()], n })
  }
  for (let c = 0; c < 3200 * density; c++) {
    const a = R() * Math.PI * 2, y = (R() - 0.5) * 0.34
    const n = new THREE.Vector3(Math.sin(a), 0, Math.cos(a))
    rib(new THREE.Vector3(WAIST.x + n.x * (WAIST_R + 0.05) * 1.05, WAIST.y + y, WAIST.z + n.z * (WAIST_R + 0.05) * 0.95), n, 0, 0)
  }
  for (let c = 0; c < 900 * density; c++) {
    const n = new THREE.Vector3(R() - 0.5, R() - 0.5, R() * 0.6).normalize()
    rib(front.clone().add(new THREE.Vector3(n.x * 0.09, n.y * 0.08, n.z * 0.06)), n, 1, 0)
  }
  ;[-1, 1].forEach((side) => {
    for (let c = 0; c < 4200 * density; c++) {
      const s = R(), w = R() * 2 - 1, f = Math.PI * 2 * s
      const pinch = 0.5 + 0.5 * Math.sin(Math.PI * s)
      const p = front.clone().add(new THREE.Vector3(side * 0.4 * (1 - Math.cos(f)), 0.14 * Math.sin(f) + 0.06 * (1 - Math.cos(f)), 0.07 * Math.sin(f)))
        .add(new THREE.Vector3(0, 0.085 * w * pinch, 0.03 * w * pinch))
      rib(p, new THREE.Vector3(side * 0.45 * Math.sin(f), -0.3 + 0.4 * Math.cos(f) * w, 1).normalize(), 1, 0)
    }
    for (let c = 0; c < 2800 * density; c++) {
      const s = R(), w = R() * 2 - 1
      if (s > 0.92 + 0.08 * Math.abs(w)) continue // V-cut ends
      const p = front.clone().add(new THREE.Vector3(side * (0.05 + 0.34 * s + 0.04 * Math.sin(3 * s)), -0.06 - 0.95 * s, -0.1 * s + 0.03 * w * Math.sin(s * 4)))
        .add(new THREE.Vector3(0.075 * w * 0.95, 0.075 * w * side * 0.33, 0))
      rib(p, new THREE.Vector3(0.2 * side * Math.sin(s * 5), 0.1, 1).normalize(), 2, s)
    }
  })

  // baby's breath (kind 5): each spray = a dozen tiny florets
  BREATH.forEach((b) => {
    for (let f = 0; f < 14; f++) {
      const off = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(0.6).addScaledVector(b.d, 0.08 + R() * 0.18)
      const cf = b.c.clone().add(off)
      for (let c = 0; c < 11 * density; c++) {
        const n = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize()
        recs.push({ p: cf.clone().addScaledVector(n, 0.032 * Math.cbrt(R())), base: cf, rose: roseInfo(b.rose), info: [5, b.rose, b.appear, b.seed], param: [0, 0, 0, R()], n: n.add(b.d).normalize() })
      }
    }
  })

  const n = recs.length
  const at = { position: new Float32Array(n * 3), aBase: new Float32Array(n * 3), aRose: new Float32Array(n * 4), aInfo: new Float32Array(n * 4), aParam: new Float32Array(n * 4), aNormal: new Float32Array(n * 3) }
  recs.forEach((q, i) => {
    q.p.toArray(at.position, i * 3)
    q.base.toArray(at.aBase, i * 3)
    at.aRose.set(q.rose, i * 4)
    at.aInfo.set(q.info, i * 4)
    at.aParam.set(q.param, i * 4)
    q.n.toArray(at.aNormal, i * 3)
  })
  return { attributes: at, count: n }
}

function packFoliage(recs) {
  const n = recs.length
  const at = { position: new Float32Array(n * 3), aBase: new Float32Array(n * 3), aRose: new Float32Array(n * 4), aInfo: new Float32Array(n * 4), aParam: new Float32Array(n * 4), aNormal: new Float32Array(n * 3) }
  recs.forEach((q, i) => {
    q.p.toArray(at.position, i * 3)
    q.base.toArray(at.aBase, i * 3)
    at.aRose.set(q.rose, i * 4)
    at.aInfo.set(q.info, i * 4)
    at.aParam.set(q.param, i * 4)
    q.n.toArray(at.aNormal, i * 3)
  })
  return { attributes: at, count: n }
}

/**
 * Solid foliage: leaves, stems, thorns, paper wrap and ribbon as smooth triangle grids.
 * Hidden vertices collapse onto aBase in the shader, so parts grow/unfurl from it.
 * Baby's breath stays as tiny dots (returned separately as points).
 */
export function buildFoliageMesh() {
  const recs = [], idx = []
  const R = rng(4242)
  const NONE = [0, 0, 0, -1]
  const roseInfo = (id) => (id < 0 ? NONE : [ROSES[id].head.x, ROSES[id].head.y, ROSES[id].head.z, ROSES[id].appear])
  const grid = (nu, nv, fn) => {
    gridIndex(idx, recs.length, nu, nv)
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) recs.push(fn(i / (nu - 1), j / (nv - 1)))
  }

  // leaves: unfurl from the base (stagger in aParam.w follows u)
  LEAVES.forEach((lf) => {
    const N = lf.normal.clone().normalize()
    const Dv = lf.dirv.clone().addScaledVector(N, -lf.dirv.dot(N)).normalize()
    const S = N.clone().cross(Dv).normalize()
    const Ll = 0.95 * lf.size, Wl = 0.36 * lf.size
    const fold = 0.35 + R() * 0.2, curl = 0.2 + R() * 0.25
    grid(18, 9, (u, t) => {
      const v = t * 2 - 1
      const w = Wl * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.72))), 0.9) * (1 + 0.05 * Math.sin(u * 40))
      const p = lf.base.clone().addScaledVector(Dv, u * Ll).addScaledVector(S, v * w)
        .addScaledVector(N, fold * Math.abs(v) * w * 0.4 - curl * u * u * Ll * 0.25)
      // tilt the normal across the fold so each half of the leaf catches light differently
      const n = N.clone().addScaledVector(S, -Math.sign(v) * fold * 0.6).normalize()
      return { p, base: lf.base, rose: roseInfo(lf.rose), info: [0, lf.rose, lf.appear, lf.seed], param: [u, v, lf.rose < 0 ? 1 : 0.12, u * 0.7], n }
    })
  })

  // stems: tubes along each stem curve; thorns: small cones
  const up = new THREE.Vector3(0, 0, 1)
  ROSES.forEach((r) => {
    const path = stemCurve(r)
    const rad = 0.045
    const frames = Array.from({ length: 48 }, (_, i) => {
      const s = i / 47, P = path.getPointAt(s), T = path.getTangentAt(s)
      const A = T.clone().cross(up).normalize(), B = T.clone().cross(A).normalize()
      return { s, P, A, B }
    })
    grid(48, 8, (a, b) => {
      const f = frames[Math.round(a * 47)], ang = b * Math.PI * 2
      const nrm = f.A.clone().multiplyScalar(Math.cos(ang)).addScaledVector(f.B, Math.sin(ang))
      return { p: f.P.clone().addScaledVector(nrm, rad), base: f.P, rose: roseInfo(r.id), info: [1, r.id, r.appear, 0.5], param: [f.s, Math.cos(ang), f.s, 0.5], n: nrm }
    })
    for (let k = 0; k < 4; k++) {
      const s = 0.5 + k * 0.1 + R() * 0.05
      const P = path.getPointAt(s), T = path.getTangentAt(s)
      const side = T.clone().cross(up).normalize().multiplyScalar(k % 2 ? 1 : -1)
      const B = side.clone().cross(T).normalize()
      grid(4, 6, (h, b) => {
        const ang = b * Math.PI * 2
        const ring = T.clone().multiplyScalar(Math.cos(ang)).addScaledVector(B, Math.sin(ang))
        const p = P.clone().addScaledVector(side, rad * 0.8 + h * 0.1).addScaledVector(T, h * 0.045).addScaledVector(ring, (1 - h) * 0.028)
        return { p, base: P, rose: roseInfo(r.id), info: [2, r.id, r.appear, 0.5], param: [s, h, s, 0.5], n: ring.clone().add(side).normalize() }
      })
    }
  })

  // paper wrap: rises from the waist (stagger follows u)
  const waistC = WAIST.clone()
  WRAP_SHEETS.forEach((sh) => {
    const scale = sh.layer ? 0.97 : 1
    grid(34, 44, (u, t) => {
      const v = t * 2 - 1
      const a = sh.ac + v * sh.aw
      const topY = sh.top - 0.55 * v * v + 0.09 * Math.sin(v * 17 + sh.seed * 9) + 0.04 * Math.sin(v * 41 + sh.seed * 3)
      const p = wrapPoint(a, WAIST.y + u * (topY - WAIST.y), scale)
      const out = new THREE.Vector3(Math.sin(a), -0.25, Math.cos(a)).normalize()
      const tan = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a))
      const ph = v * sh.aw * 6 + sh.seed * 5
      p.addScaledVector(out, 0.09 * Math.sin(ph) * u)
      const n = out.clone().addScaledVector(tan, -0.55 * Math.cos(ph) * u).normalize()
      return { p, base: waistC, rose: NONE, info: [3, -1, sh.appear, sh.seed], param: [u, v, sh.layer, u * 0.9], n }
    })
  })

  // satin ribbon: band, knot, two loops, two V-cut tails (same shapes as the particle bow)
  const front = new THREE.Vector3(WAIST.x, WAIST.y, WAIST.z + (WAIST_R + 0.05) * 0.95 + 0.07)
  const BOW = 1.6
  const rib = (p, n, part, s) => ({
    p: part > 0 ? front.clone().addScaledVector(p.clone().sub(front), BOW) : p,
    base: front, rose: NONE, info: [4, -1, 12.6, 0.4], param: [s, 0, part, 0], n,
  })
  grid(56, 4, (a, y) => {
    const n = new THREE.Vector3(Math.sin(a * Math.PI * 2), 0, Math.cos(a * Math.PI * 2))
    return rib(new THREE.Vector3(WAIST.x + n.x * (WAIST_R + 0.05) * 1.05, WAIST.y + (y - 0.5) * 0.34, WAIST.z + n.z * (WAIST_R + 0.05) * 0.95), n, 0, 0)
  })
  grid(10, 12, (a, b) => {
    const th = a * Math.PI, ph = b * Math.PI * 2
    const n = new THREE.Vector3(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph))
    return rib(front.clone().add(new THREE.Vector3(n.x * 0.09, n.y * 0.08, n.z * 0.06)), n, 1, 0)
  })
  ;[-1, 1].forEach((side) => {
    grid(64, 5, (s, t) => {
      const w = t * 2 - 1, f = Math.PI * 2 * s
      const pinch = 0.5 + 0.5 * Math.sin(Math.PI * s)
      const p = front.clone().add(new THREE.Vector3(side * 0.4 * (1 - Math.cos(f)), 0.14 * Math.sin(f) + 0.06 * (1 - Math.cos(f)), 0.07 * Math.sin(f)))
        .add(new THREE.Vector3(0, 0.085 * w * pinch, 0.03 * w * pinch))
      return rib(p, new THREE.Vector3(side * 0.45 * Math.sin(f), -0.3 + 0.4 * Math.cos(f) * w, 1).normalize(), 1, 0)
    })
    grid(28, 5, (a, t) => {
      const w = t * 2 - 1
      const s = a * (0.92 + 0.08 * Math.abs(w)) // V-cut end
      const p = front.clone().add(new THREE.Vector3(side * (0.05 + 0.34 * s + 0.04 * Math.sin(3 * s)), -0.06 - 0.95 * s, -0.1 * s + 0.03 * w * Math.sin(s * 4)))
        .add(new THREE.Vector3(0.075 * w * 0.95, 0.075 * w * side * 0.33, 0))
      return rib(p, new THREE.Vector3(0.2 * side * Math.sin(s * 5), 0.1, 1).normalize(), 2, s)
    })
  })

  // baby's breath stays as dots
  const pts = []
  BREATH.forEach((b) => {
    for (let f = 0; f < 14; f++) {
      const off = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(0.6).addScaledVector(b.d, 0.08 + R() * 0.18)
      const cf = b.c.clone().add(off)
      for (let c = 0; c < 11; c++) {
        const n = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize()
        pts.push({ p: cf.clone().addScaledVector(n, 0.032 * Math.cbrt(R())), base: cf, rose: roseInfo(b.rose), info: [5, b.rose, b.appear, b.seed], param: [0, 0, 0, R()], n: n.add(b.d).normalize() })
      }
    }
  })

  return { mesh: { ...packFoliage(recs), index: idx }, points: packFoliage(pts) }
}

export function buildDust(count = 1800) {
  const R = rng(99)
  const pos = new Float32Array(count * 3), seed = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    pos.set([(R() - 0.5) * 16, -8 + R() * 18, -9 + R() * 12], i * 3)
    seed[i] = R()
  }
  return { position: pos, seed }
}
