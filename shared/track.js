/* =========================================================
   Track geometry helpers (shared by server and client)
   - smooth closed Catmull-Rom spline through control points
   - arc-length parameterisation (needed for progress & walls)
   - projection of a world point onto the centerline
   ========================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TrackKit = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const TAU = Math.PI * 2;

  function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return {
      x: 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      y: 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
    };
  }

  function cleanPoints(pts) {
    const out = [];
    for (const p of pts) {
      if (!out.length) { out.push(p); continue; }
      const q = out[out.length - 1];
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 1) out.push(p);
    }
    // closed loop: remove duplicated wrap point
    if (out.length > 3) {
      const a = out[0], b = out[out.length - 1];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1) out.pop();
    }
    return out;
  }

  function buildTrack(def) {
    let dense = [];
    const K = def.scale || 1;

    if (def.radial) {
      /* Closed polar curve: r(a) = base + sum(amp * sin(freq*a + phase))
         Produces a guaranteed smooth, closed, loopable circuit. */
      const { cx, cy, base, waves } = def.radial;
      const N = 1400;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU;
        let r = base;
        for (const w of waves) r += w[1] * Math.sin(w[0] * a + w[2]);
        dense.push({ x: (cx + Math.cos(a) * r) * K, y: (cy + Math.sin(a) * r) * K });
      }
    } else {
      const pts = cleanPoints(def.points);
      const n = pts.length;
      for (let i = 0; i < n; i++) {
        const p0 = pts[(i - 1 + n) % n];
        const p1 = pts[i];
        const p2 = pts[(i + 1) % n];
        const p3 = pts[(i + 2) % n];
        const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
        const steps = Math.max(6, Math.min(70, Math.ceil(segLen / 7)));
        for (let s = 0; s < steps; s++) {
          const t = s / steps;
          const q = catmull(p0, p1, p2, p3, t);
          dense.push({ x: q.x * K, y: q.y * K });
        }
      }
    }

    // ------------- relax the polyline so no corner is sharper than
    // a car can actually take (avoids impossible hairpins)
    const passes = def.smooth == null ? (def.radial ? 0 : 14) : def.smooth;
    for (let p = 0; p < passes; p++) {
      const copy = dense.map(q => ({ x: q.x, y: q.y }));
      for (let i = 0; i < copy.length; i++) {
        const a = copy[(i - 1 + copy.length) % copy.length];
        const b = copy[i];
        const c = copy[(i + 1) % copy.length];
        dense[i].x = a.x * 0.25 + b.x * 0.5 + c.x * 0.25;
        dense[i].y = a.y * 0.25 + b.y * 0.5 + c.y * 0.25;
      }
    }

    // cumulative distances
    let total = 0;
    for (let i = 0; i < dense.length; i++) {
      const a = dense[i], b = dense[(i + 1) % dense.length];
      a.s = total;
      a.len = Math.hypot(b.x - a.x, b.y - a.y);
      a.tx = (b.x - a.x) / (a.len || 1);
      a.ty = (b.y - a.y) / (a.len || 1);
      total += a.len;
    }
    for (let i = 0; i < dense.length; i++) dense[i].s = dense[i].s;

    const N = dense.length;
    const halfWidth = def.halfWidth || 86;

    function wrapS(s) {
      s = s % total;
      return s < 0 ? s + total : s;
    }

    function wrapDelta(d) {
      d = d % total;
      if (d > total / 2) d -= total;
      if (d < -total / 2) d += total;
      return d;
    }

    function indexAt(s) {
      s = wrapS(s);
      let lo = 0, hi = N - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (dense[mid].s <= s) lo = mid; else hi = mid - 1;
      }
      return lo;
    }

    function pointAt(s) {
      s = wrapS(s);
      const i = indexAt(s);
      const a = dense[i];
      const b = dense[(i + 1) % N];
      const t = a.len > 0 ? (s - a.s) / a.len : 0;
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        tx: a.tx, ty: a.ty,
        nx: -a.ty, ny: a.tx,          // left-hand normal
        s
      };
    }

    function tangentAt(s) {
      const i = indexAt(s);
      return { tx: dense[i].tx, ty: dense[i].ty };
    }

    // signed curvature (1/px), positive = turning left
    function curvatureAt(s) {
      s = wrapS(s);
      const d = 90;
      const a = tangentAt(s - d), b = tangentAt(s + d);
      const cross = a.tx * b.ty - a.ty * b.tx;
      const dot = a.tx * b.tx + a.ty * b.ty;
      return Math.atan2(cross, dot) / (2 * d);
    }

    // Project a world point onto the centerline (brute force over samples).
    function project(x, y) {
      let best = { d2: Infinity, i: 0, t: 0 };
      for (let i = 0; i < N; i++) {
        const a = dense[i];
        const b = dense[(i + 1) % N];
        const ex = b.x - a.x, ey = b.y - a.y;
        const L2 = ex * ex + ey * ey;
        let t = L2 > 0 ? ((x - a.x) * ex + (y - a.y) * ey) / L2 : 0;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const px = a.x + ex * t, py = a.y + ey * t;
        const dx = x - px, dy = y - py;
        const d2 = dx * dx + dy * dy;
        if (d2 < best.d2) best = { d2, i, t };
      }
      const a = dense[best.i];
      const b = dense[(best.i + 1) % N];
      const px = a.x + (b.x - a.x) * best.t;
      const py = a.y + (b.y - a.y) * best.t;
      let tx = a.tx, ty = a.ty;
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl; ty /= tl;
      const nx = -ty, ny = tx;
      const lat = (x - px) * nx + (y - py) * ny;
      return {
        s: wrapS(a.s + a.len * best.t),
        dist: Math.sqrt(best.d2),
        lat,
        px, py, tx, ty, nx, ny,
        index: best.i
      };
    }

    return {
      def, id: def.id, name: def.name, total, halfWidth, samples: dense,
      pointAt, tangentAt, curvatureAt, project, wrapS, wrapDelta
    };
  }

  return { buildTrack, TAU };
});
