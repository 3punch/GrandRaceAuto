/* =========================================================
   Render3D — perspective (chase-camera) renderer
   ---------------------------------------------------------
   The simulation stays 2D (x, y on the track plane). This
   renderer maps the plane to 3D world space (X, height, Z)
   and draws everything with a pinhole camera that follows
   the player's car:

     • sky + horizon + ground gradients per track theme
     • road built from projected quads (shoulder, asphalt,
       edge lines, centre dashes, kerbs, start line)
     • scenery (trees, rocks, bushes, tyre stacks, lamps,
       grandstands, billboards) with real height
     • cars as shaded 3D boxes (body + cabin + wheels)
     • skid marks, smoke, sparks and nitro flames projected
       into the world
     • distance fog, boost rays, vignette, screen effects
   ========================================================= */
window.Render3D = (function () {
  const TAU = Math.PI * 2;
  const NEAR = 6;

  const QUALITY = {
    high:   { step: 22, dist: 2500, kerbs: true, scenery: 1.00, shadows: true, glow: true },
    medium: { step: 30, dist: 1800, kerbs: true, scenery: 0.68, shadows: true, glow: true },
    low:    { step: 44, dist: 1250, kerbs: false, scenery: 0.42, shadows: false, glow: false }
  };

  /* car silhouettes [length, width, roof height] for the 16 models */
  const CAR_DIM = [
    [50, 24, 30], [46, 23, 28], [48, 24, 28], [47, 23, 27],
    [52, 26, 26], [48, 25, 27], [51, 26, 25], [50, 25, 28],
    [48, 23, 29], [42, 23, 32], [46, 24, 29], [50, 24, 28],
    [47, 24, 28], [46, 23, 27], [44, 24, 30], [52, 25, 30]
  ];

  /* ---------------- math / vector helpers ---------------- */
  function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
  function cross(a, b) {
    return {
      x: a.y * b.z - a.z * b.y,
      y: a.z * b.x - a.x * b.z,
      z: a.x * b.y - a.y * b.x
    };
  }
  function norm(a) {
    const l = Math.hypot(a.x, a.y, a.z) || 1;
    return { x: a.x / l, y: a.y / l, z: a.z / l };
  }
  function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* colour helpers -------------------------------------------------- */
  function hexToRgb(h) {
    h = String(h || '#ffffff').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  const shadeCache = new Map();
  function shade(hex, k) {
    const key = hex + '|' + k.toFixed(2);
    const hit = shadeCache.get(key);
    if (hit) return hit;
    const c = hexToRgb(hex);
    const out = 'rgb(' + clamp(Math.round(c.r * k), 0, 255) + ',' +
      clamp(Math.round(c.g * k), 0, 255) + ',' +
      clamp(Math.round(c.b * k), 0, 255) + ')';
    if (shadeCache.size > 900) shadeCache.clear();
    shadeCache.set(key, out);
    return out;
  }
  function mixHex(a, b, t) {
    const x = hexToRgb(a), y = hexToRgb(b);
    return 'rgb(' + Math.round(x.r + (y.r - x.r) * t) + ',' +
      Math.round(x.g + (y.g - x.g) * t) + ',' +
      Math.round(x.b + (y.b - x.b) * t) + ')';
  }
  function rgbStr(c, k, a) {
    return 'rgba(' + clamp(Math.round(c.r * k), 0, 255) + ',' +
      clamp(Math.round(c.g * k), 0, 255) + ',' +
      clamp(Math.round(c.b * k), 0, 255) + ',' + (a == null ? 1 : a) + ')';
  }

  /* ---------------- renderer state ---------------- */
  const S = {
    trackId: null,
    track: null,
    cam: { yaw: null, dist: 210, height: 84, shake: 0, x: null, z: 0 },
    scenery: [],
    boards: [],
    stars: [],
    curv: null
  };

  /* camera basis for the current frame */
  let W = 1, H = 1, focal = 1;
  let eye = { x: 0, y: 0, z: 0 };
  let fwd = { x: 1, y: 0, z: 0 };
  let right = { x: 0, y: 0, z: -1 };
  let up = { x: 0, y: 1, z: 0 };

  function camDir(x, y, z) {
    return {
      x: x * right.x + y * right.y + z * right.z,
      y: x * up.x + y * up.y + z * up.z,
      z: x * fwd.x + y * fwd.y + z * fwd.z
    };
  }
  function camSpace(x, y, z) {
    const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z;
    return {
      x: dx * right.x + dy * right.y + dz * right.z,
      y: dx * up.x + dy * up.y + dz * up.z,
      z: dx * fwd.x + dy * fwd.y + dz * fwd.z
    };
  }
  function proj(c) {
    const s = focal / c.z;
    let x = W * 0.5 + c.x * s;
    let y = H * 0.5 - c.y * s;
    if (x < -12000) x = -12000; else if (x > 12000) x = 12000;
    if (y < -12000) y = -12000; else if (y > 12000) y = 12000;
    return { x, y };
  }

  /* Sutherland–Hodgman clip against the near plane */
  function clipNear(poly) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const ain = a.z >= NEAR, bin = b.z >= NEAR;
      if (ain) out.push(a);
      if (ain !== bin) {
        const t = (NEAR - a.z) / (b.z - a.z);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: NEAR });
      }
    }
    return out;
  }

  function fillPoly(ctx, pts, color) {
    let any = false;
    for (let i = 0; i < pts.length; i++) if (pts[i].z >= NEAR) { any = true; break; }
    if (!any) return;
    const c = clipNear(pts);
    if (c.length < 3) return;
    ctx.beginPath();
    for (let i = 0; i < c.length; i++) {
      const s = proj(c[i]);
      if (i) ctx.lineTo(s.x, s.y); else ctx.moveTo(s.x, s.y);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  /* ---------------- scenery generation (once per track) ---------------- */
  function buildScenery(track) {
    const rnd = GR_RNG.make(Math.round(track.total) * 7 + 11);
    const HW = track.halfWidth;
    const items = [];
    for (let i = 0; i < 780; i++) {
      const s = rnd() * track.total;
      const p = track.pointAt(s);
      const side = rnd() > 0.5 ? 1 : -1;
      const off = HW + 24 + Math.pow(rnd(), 1.55) * 640;
      const x = p.x + p.nx * off * side;
      const y = p.y + p.ny * off * side;
      if (track.project(x, y).dist < HW + 18) continue;
      const k = rnd();
      const type = k < 0.50 ? 'tree' : k < 0.66 ? 'bush' : k < 0.77 ? 'rock'
        : k < 0.84 ? 'tyre' : k < 0.90 ? 'lamp' : 'stand';
      items.push({
        type, x, y, side,
        r: type === 'tree' ? 14 + rnd() * 20
          : type === 'bush' ? 8 + rnd() * 9
            : type === 'rock' ? 8 + rnd() * 14
              : type === 'tyre' ? 8 + rnd() * 4
                : type === 'stand' ? 26 + rnd() * 24
                  : 8,
        h: type === 'tree' ? 80 + rnd() * 90
          : type === 'bush' ? 30 + rnd() * 20
            : type === 'rock' ? 22 + rnd() * 26
              : type === 'tyre' ? 26
                : type === 'stand' ? 46 + rnd() * 20
                  : 130,
        tone: rnd(),
        rot: rnd() * TAU
      });
    }

    const boards = [];
    for (let s = 200; s < track.total; s += 760 + rnd() * 620) {
      const side = rnd() > 0.5 ? 1 : -1;
      const p = track.pointAt(s);
      const off = HW + 56 + rnd() * 34;
      boards.push({
        x: p.x + p.nx * off * side,
        y: p.y + p.ny * off * side,
        hue: Math.floor(rnd() * 360),
        text: ['GRAND RACE', 'SPEED', 'NITRO', 'TURBO', 'GO GO GO',
          'پیکان', 'سرعت', 'دریفت'][Math.floor(rnd() * 8)]
      });
    }

    // curvature per sample (cheap, used for kerbs)
    const S_ = track.samples, N = S_.length;
    const curv = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = S_[i], b = S_[(i + 7) % N];
      curv[i] = Math.abs(a.tx * b.ty - a.ty * b.tx) * 8;
    }

    return { items, boards, curv };
  }

  function prepare(track) {
    if (S.trackId === track.id) return;
    S.trackId = track.id;
    S.track = track;
    const sc = buildScenery(track);
    S.scenery = sc.items;
    S.boards = sc.boards;
    S.curv = sc.curv;
    S.cam.yaw = null;
    // deterministic star field for night tracks
    const rnd = GR_RNG.make(99);
    S.stars = [];
    for (let i = 0; i < 120; i++) S.stars.push({ x: rnd(), y: rnd() * 0.55, r: rnd() });
  }

  /* =========================================================
     SCENERY DRAW
     ========================================================= */
  function drawScenery(ctx, it, s, night, alpha) {
    const x = it.x, z = it.y;
    const fade = alpha == null ? 1 : alpha;

    // base point pushed a hair above the ground so it wins z-fighting
    const base = camSpace(x, 0.5, z);
    if (base.z < 26) return;                  // camera is on top of it: do not fill the screen
    const b = proj(base);
    const k = focal / base.z;                 // px per world unit
    if (b.x < -400 || b.x > W + 400) return;
    if (fade < 0.02) return;
    ctx.globalAlpha = fade;

    if (it.type === 'tree') {
      const rpx = it.r * k;
      const hpx = it.h * k;
      if (rpx < 0.7 || rpx > W * 1.1) { ctx.globalAlpha = 1; return; }
      if (s > 0.02) {
        ctx.globalAlpha = 0.34 * fade;
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.ellipse(b.x, b.y, rpx * 0.9, rpx * 0.35, 0, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = fade;
      }
      // trunk
      ctx.fillStyle = '#3a2a1c';
      ctx.fillRect(b.x - Math.max(1, rpx * 0.16), b.y - hpx * 0.42, Math.max(2, rpx * 0.32), hpx * 0.42);
      // canopy
      const cy = b.y - hpx * 0.70;
      const g = it.tone;
      const base1 = g > 0.6 ? [74, 158, 100] : g > 0.3 ? [56, 132, 84] : [42, 108, 72];
      const grd = ctx.createRadialGradient(b.x - rpx * 0.35, cy - rpx * 0.4, rpx * 0.1, b.x, cy, rpx * 1.12);
      grd.addColorStop(0, 'rgb(' + Math.min(255, base1[0] + 70) + ',' + Math.min(255, base1[1] + 62) + ',' + Math.min(255, base1[2] + 56) + ')');
      grd.addColorStop(0.55, 'rgb(' + base1[0] + ',' + base1[1] + ',' + base1[2] + ')');
      grd.addColorStop(1, 'rgb(' + (base1[0] * 0.4 | 0) + ',' + (base1[1] * 0.45 | 0) + ',' + (base1[2] * 0.42 | 0) + ')');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(b.x, cy, rpx, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(b.x - rpx * 0.55, cy + rpx * 0.16, rpx * 0.62, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(b.x + rpx * 0.52, cy + rpx * 0.12, rpx * 0.58, 0, TAU);
      ctx.fill();
    } else if (it.type === 'bush') {
      const rpx = it.r * k;
      if (rpx < 0.6 || rpx > W * 1.1) { ctx.globalAlpha = 1; return; }
      ctx.fillStyle = it.tone > 0.5 ? '#3f7f4f' : '#2f6a42';
      ctx.beginPath();
      ctx.arc(b.x, b.y - rpx * 0.6, rpx, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(b.x - rpx * 0.6, b.y - rpx * 0.3, rpx * 0.7, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(b.x + rpx * 0.6, b.y - rpx * 0.28, rpx * 0.66, 0, TAU);
      ctx.fill();
    } else if (it.type === 'rock') {
      const rpx = it.r * k;
      if (rpx < 0.6 || rpx > W * 0.9) { ctx.globalAlpha = 1; return; }
      const h = it.h * k;
      ctx.fillStyle = 'rgba(0,0,0,.32)';
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, rpx, rpx * 0.35, 0, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(b.x - rpx, b.y);
      ctx.lineTo(b.x - rpx * 0.62, b.y - h * 0.82);
      ctx.lineTo(b.x + rpx * 0.1, b.y - h);
      ctx.lineTo(b.x + rpx * 0.8, b.y - h * 0.55);
      ctx.lineTo(b.x + rpx, b.y);
      ctx.closePath();
      const g = ctx.createLinearGradient(b.x - rpx, b.y - h, b.x + rpx, b.y);
      g.addColorStop(0, it.tone > 0.5 ? '#8f95a8' : '#767b8d');
      g.addColorStop(1, '#3f4456');
      ctx.fillStyle = g;
      ctx.fill();
    } else if (it.type === 'tyre') {
      const rpx = it.r * k;
      if (rpx < 0.7 || rpx > W * 0.8) { ctx.globalAlpha = 1; return; }
      for (let i = 2; i >= 0; i--) {
        ctx.fillStyle = i % 2 ? '#191c26' : '#232733';
        ctx.beginPath();
        ctx.ellipse(b.x, b.y - i * rpx * 0.5, rpx, rpx * 0.42, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.10)';
        ctx.lineWidth = Math.max(1, rpx * 0.06);
        ctx.stroke();
      }
    } else if (it.type === 'lamp') {
      const hpx = it.h * k;
      if (hpx < 2 || hpx > H * 1.4) { ctx.globalAlpha = 1; return; }
      if (s > 0.02) {
        ctx.globalAlpha = 0.3 * fade;
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.ellipse(b.x, b.y, 7 * k, 3 * k, 0, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = fade;
      }
      ctx.strokeStyle = '#3b4460';
      ctx.lineWidth = Math.max(1, 2.6 * k);
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x, b.y - hpx);
      ctx.stroke();
      ctx.strokeStyle = '#4a5573';
      ctx.beginPath();
      ctx.moveTo(b.x, b.y - hpx);
      ctx.lineTo(b.x + 9 * k, b.y - hpx + 1 * k);
      ctx.stroke();
      const hy = b.y - hpx, hx = b.x + 9 * k;
      ctx.fillStyle = 'rgba(255,240,190,.95)';
      ctx.beginPath();
      ctx.arc(hx, hy, Math.max(1, 2.4 * k), 0, TAU);
      ctx.fill();
      if (night && s > 0.03) {
        const gr = ctx.createRadialGradient(hx, hy, 0, hx, hy, 26 * k);
        gr.addColorStop(0, 'rgba(255,230,160,.55)');
        gr.addColorStop(1, 'rgba(255,220,140,0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(hx, hy, 26 * k, 0, TAU);
        ctx.fill();
      }
    } else if (it.type === 'stand') {
      const wpx = it.r * 2.6 * k;
      const hpx = it.h * k;
      if (wpx < 3 || wpx > W * 1.6) { ctx.globalAlpha = 1; return; }
      if (s > 0.02) {
        ctx.globalAlpha = 0.3 * fade;
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.ellipse(b.x, b.y, wpx * 0.56, wpx * 0.16, 0, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = fade;
      }
      const g = ctx.createLinearGradient(b.x, b.y - hpx, b.x, b.y);
      g.addColorStop(0, '#46527a');
      g.addColorStop(1, '#1c2233');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(b.x - wpx * 0.5, b.y);
      ctx.lineTo(b.x - wpx * 0.44, b.y - hpx);
      ctx.lineTo(b.x + wpx * 0.44, b.y - hpx);
      ctx.lineTo(b.x + wpx * 0.5, b.y);
      ctx.closePath();
      ctx.fill();
      if (wpx > 26) {
        const rnd = GR_RNG.make(Math.round(it.r * 100) + Math.round(it.rot * 10));
        const cols = ['#ff6b6b', '#ffd23b', '#4fd1ff', '#b388ff', '#7dff9a', '#ffffff'];
        for (let i = 0; i < 22; i++) {
          ctx.fillStyle = cols[i % 6];
          const px = b.x - wpx * 0.4 + rnd() * wpx * 0.8;
          const py = b.y - hpx + rnd() * hpx * 0.8;
          ctx.fillRect(px, py, Math.max(1, 2 * k), Math.max(1, 2 * k));
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawBillboard(ctx, bd, s, alpha) {
    const fade = alpha == null ? 1 : alpha;
    const base = camSpace(bd.x, 0.5, bd.y);
    if (base.z < 26 || fade < 0.02) return;
    const b = proj(base);
    const k = focal / base.z;
    if (b.x < -600 || b.x > W + 600) return;
    const w = 96 * k, h = 54 * k, legs = 66 * k;
    if (w < 4 || w > W * 2.2) return;
    if (s > 0.02) {
      ctx.globalAlpha = 0.35 * fade;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, w * 0.45, w * 0.11, 0, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = fade;
    }
    ctx.fillStyle = '#2a3145';
    ctx.fillRect(b.x - w * 0.3, b.y - legs, Math.max(1, w * 0.05), legs);
    ctx.fillRect(b.x + w * 0.25, b.y - legs, Math.max(1, w * 0.05), legs);
    const g = ctx.createLinearGradient(b.x, b.y - legs - h, b.x, b.y - legs);
    g.addColorStop(0, 'hsl(' + bd.hue + ' 62% 50%)');
    g.addColorStop(1, 'hsl(' + ((bd.hue + 28) % 360) + ' 58% 24%)');
    ctx.fillStyle = g;
    ctx.fillRect(b.x - w / 2, b.y - legs - h, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,.5)';
    ctx.lineWidth = Math.max(1, 1.6 * k);
    ctx.strokeRect(b.x - w / 2, b.y - legs - h, w, h);
    if (w > 46) {
      ctx.fillStyle = '#fff';
      ctx.font = 'bold ' + Math.round(clamp(w * 0.16, 8, 22)) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bd.text, b.x, b.y - legs - h * 0.5);
    }
    ctx.globalAlpha = 1;
  }

  /* =========================================================
     CAR (shaded 3D boxes)
     ========================================================= */
  const LIGHT = norm({ x: -0.45, y: 0.82, z: -0.35 });

  function drawCar(ctx, car, night, isMe) {
    const dims = CAR_DIM[(car.k || 0) % CAR_DIM.length];
    const len = dims[0], wid = dims[1], roof = dims[2];
    const hx = len / 2, hz = wid / 2;
    const yaw = car.angle || 0;

    const center = camSpace(car.x, roof * 0.5, car.y);
    if (center.z < NEAR + 4) return;

    // ground shadow
    if (center.z < 900) {
      const base = camSpace(car.x, 0.4, car.y);
      const s = focal / Math.max(NEAR, base.z);
      const sx = W * 0.5 + base.x * s, sy = H * 0.5 - base.y * s;
      const r1 = clamp(hx * s * 1.45, 6, W * 0.55);
      const r2 = clamp(hz * s * 1.2, 3, W * 0.4);
      if (base.z > 40) {
        const g = ctx.createRadialGradient(sx, sy, 1, sx, sy, Math.max(6, hx * s * 1.5));
        g.addColorStop(0, 'rgba(0,0,0,.5)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(sx, sy, r1, r2, 0, 0, TAU);
        ctx.fill();
      }
    }

    const fx = Math.cos(yaw), fz = Math.sin(yaw);
    const rx = -fz, rz = fx;

    function box(halfF, halfR, y0, y1, bodyHex, cabin) {
      const P = (a, b, h) => ({ x: car.x + fx * a + rx * b, y: h, z: car.y + fz * a + rz * b });
      const vb = [P(-halfF, -halfR, y0), P(halfF, -halfR, y0), P(halfF, halfR, y0), P(-halfF, halfR, y0)];
      const vt = [P(-halfF, -halfR, y1), P(halfF, -halfR, y1), P(halfF, halfR, y1), P(-halfF, halfR, y1)];
      const cb = vb.map(p => camSpace(p.x, p.y, p.z));
      const ct = vt.map(p => camSpace(p.x, p.y, p.z));

      const faces = [
        { n: { x: fx, y: 0, z: fz }, p: [1, 2, 6, 5] },   // nose
        { n: { x: -fx, y: 0, z: -fz }, p: [0, 3, 7, 4] }, // tail
        { n: { x: rx, y: 0, z: rz }, p: [2, 3, 7, 6] },   // right
        { n: { x: -rx, y: 0, z: -rz }, p: [0, 1, 5, 4] }, // left
        { n: { x: 0, y: 1, z: 0 }, p: [4, 5, 6, 7] }      // roof
      ];
      const verts = [cb[0], cb[1], cb[2], cb[3], ct[0], ct[1], ct[2], ct[3]];
      const wv = [vb[0], vb[1], vb[2], vb[3], vt[0], vt[1], vt[2], vt[3]];

      const list = [];
      for (const f of faces) {
        const c3 = { x: 0, y: 0, z: 0 };
        for (const idx of f.p) { c3.x += wv[idx].x / 4; c3.y += wv[idx].y / 4; c3.z += wv[idx].z / 4; }
        const toEye = sub(eye, c3);
        if (dot(f.n, toEye) <= 0) continue;               // back-face
        let zsum = 0;
        for (const idx of f.p) zsum += verts[idx].z;
        const lit = 0.62 + 0.5 * Math.max(0, dot(norm(f.n), LIGHT));
        list.push({ z: zsum / 4, pts: f.p.map(i => verts[i]), k: lit, roof: f.n.y > 0.5 });
      }
      list.sort((a, b) => b.z - a.z);
      for (const f of list) {
        const col = f.roof
          ? shade(bodyHex, cabin ? 1.16 : 1.05)
          : (cabin ? shade('#26314c', f.k * 1.1) : shade(bodyHex, f.k));
        fillPoly(ctx, f.pts, col);
        ctx.strokeStyle = 'rgba(0,0,0,.18)';
        ctx.lineWidth = 1;
      }
    }

    // colour code by face for body
    const body = car.c || '#ff3b3b';

    // wheels, drawn as small quads on the ground plane
    const wheelSpots = [[hx * 0.62, hz + 1.5], [hx * 0.62, -hz - 1.5], [-hx * 0.66, hz + 1.5], [-hx * 0.66, -hz - 1.5]];
    for (const [a, b] of wheelSpots) {
      const cx = car.x + fx * a + rx * b;
      const cz = car.y + fz * a + rz * b;
      const p0 = camSpace(cx - fx * 6.5 - rx * 3.4, 1, cz - fz * 6.5 - rz * 3.4);
      const p1 = camSpace(cx + fx * 6.5 - rx * 3.4, 1, cz + fz * 6.5 - rz * 3.4);
      const p2 = camSpace(cx + fx * 6.5 - rx * 3.4, 9.5, cz + fz * 6.5 - rz * 3.4);
      const p3 = camSpace(cx - fx * 6.5 - rx * 3.4, 9.5, cz - fz * 6.5 - rz * 3.4);
      fillPoly(ctx, [p0, p1, p2, p3], '#101219');
    }

    // body + cabin
    box(hx, hz, 4, 17, body, false);
    box(hx * 0.52, hz * 0.86, 17, roof, body, true);

    // lights (two lamps at each end, hidden when the car faces us)
    const noseSide = camSpace(car.x + fx * hx, 10, car.y + fz * hx).z > center.z;
    const tailSide = camSpace(car.x - fx * hx, 12, car.y - fz * hx).z > center.z;
    for (const side of [-1, 1]) {
      const nose = camSpace(car.x + fx * (hx + 0.5) + rx * side * hz * 0.62, 10,
        car.y + fz * (hx + 0.5) + rz * side * hz * 0.62);
      if (!noseSide && nose.z > NEAR) {
        const p = proj(nose);
        const s = focal / nose.z;
        ctx.fillStyle = night ? 'rgba(255,240,190,.95)' : 'rgba(255,255,235,.85)';
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, Math.max(1, 2 * s), Math.max(1, 1.3 * s), 0, 0, TAU);
        ctx.fill();
      }
      const tail = camSpace(car.x - fx * (hx + 0.5) + rx * side * hz * 0.62, 12,
        car.y - fz * (hx + 0.5) + rz * side * hz * 0.62);
      if (!tailSide && tail.z > NEAR) {
        const p = proj(tail);
        const s = focal / tail.z;
        ctx.fillStyle = car.brake ? 'rgba(255,70,70,1)' : 'rgba(200,40,40,.9)';
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, Math.max(1, 2 * s), Math.max(1, 1.2 * s), 0, 0, TAU);
        ctx.fill();
      }
    }

    // night headlight cone on the road
    if (night) {
      const fx2 = fx, fz2 = fz;
      const ox = car.x + fx2 * hx, oz = car.y + fz2 * hx;
      const far = 210;
      const a0 = camSpace(ox - rx * 9, 1.5, oz - rz * 9);
      const a1 = camSpace(ox + rx * 9, 1.5, oz + rz * 9);
      const b0 = camSpace(ox + fx2 * far - rx * 95, 1.5, oz + fz2 * far - rz * 95);
      const b1 = camSpace(ox + fx2 * far + rx * 95, 1.5, oz + fz2 * far + rz * 95);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      fillPoly(ctx, [a0, a1, b1, b0], 'rgba(255,238,170,.10)');
      ctx.restore();
    }

    // nitro / underglow
    if (isMe) {
      const gP = camSpace(car.x - fx * 20, 8, car.y - fz * 20);
      if (gP.z > NEAR) {
        const p = proj(gP);
        const s = focal / gP.z;
        const r = clamp(34 * s, 6, W * 0.4);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        g.addColorStop(0, 'rgba(45,224,255,.28)');
        g.addColorStop(1, 'rgba(45,224,255,0)');
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }

    // name tag
    if (!isMe && car.n) {
      const top = camSpace(car.x, roof + 26, car.y);
      if (top.z > NEAR) {
        const p = proj(top);
        if (p.x > -80 && p.x < W + 80 && p.y > -40 && p.y < H + 40) {
          ctx.font = 'bold 11px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const tw = ctx.measureText(car.n).width;
          const bw = tw + 14, bh = 16;
          ctx.fillStyle = 'rgba(6,9,18,.7)';
          ctx.beginPath();
          const rr = 7, bx = p.x - bw / 2, by = p.y - bh / 2;
          ctx.moveTo(bx + rr, by);
          ctx.arcTo(bx + bw, by, bx + bw, by + bh, rr);
          ctx.arcTo(bx + bw, by + bh, bx, by + bh, rr);
          ctx.arcTo(bx, by + bh, bx, by, rr);
          ctx.arcTo(bx, by, bx + bw, by, rr);
          ctx.fill();
          ctx.fillStyle = car.c || '#fff';
          ctx.fillText(car.n, p.x, by + 9);
        }
      }
    }
  }

  /* =========================================================
     MAIN DRAW
     ========================================================= */
  function draw(ctx, w, h, view, dt, state) {
    const track = state.track;
    if (!track) return;
    prepare(track);
    const q = QUALITY[window.Render.quality] || QUALITY.high;
    const my = view.myCar;
    const cars = view.cars || [];
    const th = track.def.theme;
    const night = !!track.def.night;
    const HW = track.halfWidth;

    W = w; H = h;
    focal = H * 0.95;

    /* ---------- camera (chase) ---------- */
    const ref = my || cars[0] || null;
    const cam = S.cam;
    const cdt = clamp(dt, 0, 0.06);         // one long frame must not jump the view
    let yaw = 0;
    if (ref) {
      yaw = ref.angle || 0;
      const sp = Math.hypot(ref.vx || 0, ref.vy || 0);
      const targetDist = 225 + Math.min(1, sp / 900) * 55 + clamp(ref.boostPunch || 0, 0, 1) * 12;
      const targetH = 98 + Math.min(1, sp / 900) * 16;
      cam.dist += (targetDist - cam.dist) * (1 - Math.exp(-cdt * 3));
      cam.height += (targetH - cam.height) * (1 - Math.exp(-cdt * 3));
      if (cam.yaw == null) cam.yaw = yaw;
      let d = ((yaw - cam.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI;
      // cap the turn rate: a wall hit or a spin must not whip the camera
      let step = d * (1 - Math.exp(-cdt * 6.5));
      const maxStep = 7 * cdt;
      if (step > maxStep) step = maxStep;
      else if (step < -maxStep) step = -maxStep;
      cam.yaw = (cam.yaw + step + TAU) % TAU;
      if (ref.bump > cam.shake) cam.shake = Math.min(1, ref.bump);
    } else {
      const p = track.pointAt(0);
      if (cam.yaw == null) cam.yaw = Math.atan2(p.ty, p.tx);
      cam.dist = 240; cam.height = 110;
    }
    cam.shake = Math.max(0, cam.shake - dt * 2.4);

    // follow point: snap after a big jump, smooth the rest
    if (!ref) {
      if (cam.x == null) { cam.x = 0; cam.z = 0; }
    } else if (cam.x == null || Math.hypot(ref.x - cam.x, ref.y - cam.z) > 150) {
      cam.x = ref.x; cam.z = ref.y;
    } else {
      const kf = 1 - Math.exp(-cdt * 40);
      cam.x += (ref.x - cam.x) * kf;
      cam.z += (ref.y - cam.z) * kf;
    }

    const cx = cam.x == null ? 0 : cam.x, cz = cam.z == null ? 0 : cam.z;
    const yw = cam.yaw;
    const ffx = Math.cos(yw), ffz = Math.sin(yw);

    eye = {
      x: cx - ffx * cam.dist,
      y: cam.height + (Math.random() - 0.5) * cam.shake * 10,
      z: cz - ffz * cam.dist
    };
    const aim = {
      x: cx + ffx * 330 + (Math.random() - 0.5) * cam.shake * 16,
      y: 10 + (Math.random() - 0.5) * cam.shake * 8,
      z: cz + ffz * 330
    };
    fwd = norm(sub(aim, eye));
    right = norm(cross(fwd, { x: 0, y: 1, z: 0 }));
    up = cross(right, fwd);

    const hfwd = Math.hypot(fwd.x, fwd.z) || 1e-6;
    const tanPitch = -fwd.y / hfwd;
    const horizon = clamp(H * 0.5 - tanPitch * focal, -H, H * 0.9);

    /* ---------- sky ---------- */
    const sky = th.sky || ['#1b2140', '#3a2b57', '#7b3f6b'];
    const fogCol = mixHex(th.grass, sky[2] || sky[1] || '#000000', 0.62);
    const skyG = ctx.createLinearGradient(0, 0, 0, Math.max(horizon, 1));
    skyG.addColorStop(0, sky[0]);
    skyG.addColorStop(0.65, sky[1] || sky[0]);
    skyG.addColorStop(1, fogCol);
    ctx.fillStyle = skyG;
    ctx.fillRect(0, 0, W, Math.max(0, horizon));

    if (night && S.stars.length) {
      ctx.fillStyle = 'rgba(255,255,255,.65)';
      for (const st of S.stars) {
        const sy = st.y * Math.max(1, horizon);
        if (sy > horizon - 4) continue;
        const a = 0.25 + st.r * 0.7;
        ctx.globalAlpha = a * clamp((horizon - sy) / 60, 0, 1);
        const r = st.r > 0.9 ? 1.6 : 1;
        ctx.fillRect(st.x * W, sy, r, r);
      }
      ctx.globalAlpha = 1;
    } else {
      // sun glow on daytime tracks, projected from a fixed world direction
      const sunDir = { x: -0.35, y: 0.22, z: -0.9 };
      const sp2 = camSpace(eye.x + sunDir.x * 6000, eye.y + sunDir.y * 6000, eye.z + sunDir.z * 6000);
      if (sp2.z > 0) {
        const p = proj(sp2);
        const r = Math.max(60, H * 0.32);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        g.addColorStop(0, 'rgba(255,226,170,.55)');
        g.addColorStop(0.4, 'rgba(255,180,120,.18)');
        g.addColorStop(1, 'rgba(255,160,110,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, TAU);
        ctx.fill();
      }
    }

    /* ---------- ground ---------- */
    if (horizon < H) {
      const gg = ctx.createLinearGradient(0, horizon, 0, H);
      gg.addColorStop(0, fogCol);
      gg.addColorStop(0.42, th.grass);
      gg.addColorStop(1, th.grassAlt || th.grass);
      ctx.fillStyle = gg;
      ctx.fillRect(0, horizon, W, H - horizon);
    }

    /* ---------- road geometry ---------- */
    const smp = track.samples, N = smp.length;
    const avgLen = track.total / N;
    const stride = Math.max(1, Math.round(q.step / Math.max(0.5, avgLen)));
    const maxD = q.dist;
    const ground = [];

    for (let i = 0; i < N; i += stride) {
      const j = (i + stride) % N;
      const a = smp[i], b = smp[j];
      const dx = a.x - eye.x, dz = a.y - eye.z;
      if (dx * dx + dz * dz > maxD * maxD) continue;
      const ca = camSpace(a.x, 0, a.y);
      if (ca.z < -80 || ca.z > maxD) continue;
      const cb = camSpace(b.x, 0, b.y);
      ground.push({
        z: (ca.z + cb.z) * 0.5,
        ca, cb,
        na: camDir(-a.ty, 0, a.tx),
        nb: camDir(-b.ty, 0, b.tx),
        i
      });
    }
    ground.sort((p, r) => r.z - p.z);

    const asphalt = th.road;
    const asphaltAlt = shade(th.road, 1.06);
    const shoulder = 'rgba(0,0,0,.34)';

    for (const g of ground) {
      // dissolve the last stretch of road into the haze so the far cut never pops
      ctx.globalAlpha = clamp((maxD - g.z) / (maxD * 0.24), 0, 1);
      const A = (o) => ({
        x: g.ca.x + g.na.x * o, y: g.ca.y + g.na.y * o, z: g.ca.z + g.na.z * o
      });
      const B = (o) => ({
        x: g.cb.x + g.nb.x * o, y: g.cb.y + g.nb.y * o, z: g.cb.z + g.nb.z * o
      });
      const quad = (o1, o2, col) => {
        fillPoly(ctx, [B(o1), B(o2), A(o2), A(o1)], col);
      };

      // verge / shoulder shadow
      quad(-HW - 22, HW + 22, shoulder);
      // asphalt (subtle alternating tone reads as grain)
      quad(-HW, HW, (g.i / stride) % 2 ? asphaltAlt : asphalt);

      // edge lines
      quad(-(HW - 0.5), -(HW - 4), 'rgba(255,255,255,.62)');
      quad(HW - 4, HW - 0.5, 'rgba(255,255,255,.62)');

      // kerbs on corners
      if (q.kerbs) {
        const c = S.curv ? S.curv[g.i] : 0;
        if (c > 0.06) {
          const on = Math.floor(g.i / stride) % 2 === 0;
          const col = on ? '#ff4d5a' : '#f2f4ff';
          quad(-(HW + 9), -(HW - 1), col);
          quad(HW - 1, HW + 9, col);
        }
      }

      // centre dashes
      if (Math.floor(g.i / stride) % 2 === 0) quad(-2.2, 2.2, th.line);

      // start / finish line
      if (g.i < stride) quad(-HW, HW, 'rgba(245,248,255,.9)');
    }
    ctx.globalAlpha = 1;

    /* ---------- skid marks ---------- */
    const skids = [];
    if (state.skidMarks && state.skidMarks.length) {
      for (const m of state.skidMarks) {
        const dx = m.x - eye.x, dz = m.y - eye.z;
        if (dx * dx + dz * dz > maxD * maxD) continue;
        const c = camSpace(m.x, 1, m.y);
        if (c.z < NEAR || c.z > maxD) continue;
        skids.push({ z: c.z, m, c });
      }
      skids.sort((a, b) => b.z - a.z);
      for (const s of skids) {
        const m = s.m;
        const ca = Math.cos(m.angle), sa = Math.sin(m.angle);
        const pw = (m.w || 8) / 2, pl = 6;
        const P = (a, b) => camSpace(m.x + ca * a - sa * b, 1, m.y + sa * a + ca * b);
        const pts = [P(-pl, -pw), P(pl, -pw), P(pl, pw), P(-pl, pw)];
        ctx.globalAlpha = clamp(m.life / 2.6, 0, 1) * 0.42;
        fillPoly(ctx, pts, '#05060a');
        ctx.globalAlpha = 1;
      }
    }

    /* ---------- objects: scenery + cars (far → near) ---------- */
    const objs = [];
    const sc = q.scenery;
    for (const it of S.scenery) {
      const dx = it.x - eye.x, dz = it.y - eye.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > maxD * maxD) continue;
      const c = camSpace(it.x, 0.5, it.y);
      if (c.z < NEAR + 2) continue;
      objs.push({ z: c.z, kind: 0, it, s: (it.r * focal) / c.z });
    }
    for (const bd of S.boards) {
      const dx = bd.x - eye.x, dz = bd.y - eye.z;
      if (dx * dx + dz * dz > maxD * maxD) continue;
      const c = camSpace(bd.x, 0.5, bd.y);
      if (c.z < NEAR + 2) continue;
      objs.push({ z: c.z, kind: 1, it: bd });
    }
    for (const c of cars) {
      const cs = camSpace(c.x, 12, c.y);
      if (cs.z < NEAR + 4) continue;
      objs.push({ z: cs.z, kind: 2, it: c });
    }
    objs.sort((a, b) => b.z - a.z);

    let drawnScenery = 0;
    for (const o of objs) {
      const fade = clamp((maxD - o.z) / (maxD * 0.3), 0, 1);
      if (o.kind === 2) {
        const isMe = !!(o.it.isMe || (my && o.it.id === my.id));
        drawCar(ctx, o.it, night, isMe);
      } else if (o.kind === 1) {
        drawBillboard(ctx, o.it, o.s, fade);
      } else {
        // thin out far scenery on lower quality levels
        if (sc < 1 && (o.z > maxD * 0.45) && ((drawnScenery++ & 1) === 0) && sc < 0.5) continue;
        drawScenery(ctx, o.it, o.s, night, fade);
        drawnScenery++;
      }
    }
    ctx.globalAlpha = 1;

    /* ---------- particles ---------- */
    if (state.particles && state.particles.length) {
      const ps = [];
      for (const p of state.particles) {
        const c = camSpace(p.x, 10, p.y);
        if (c.z < NEAR || c.z > maxD) continue;
        ps.push({ z: c.z, p, c });
      }
      ps.sort((a, b) => b.z - a.z);
      for (const s of ps) {
        const p = s.p;
        const a = clamp(p.life / p.max, 0, 1);
        const sc2 = focal / s.c.z;
        const r = clamp(p.r * sc2 * 1.6, 1, W * 0.35);
        const sp = proj(s.c);
        if (p.type === 'spark') {
          ctx.globalAlpha = a;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, Math.max(1, r * 0.5), 0, TAU);
          ctx.fill();
        } else if (p.type === 'smoke' || p.type === 'dust') {
          const g = ctx.createRadialGradient(sp.x, sp.y, 1, sp.x, sp.y, r);
          g.addColorStop(0, p.color);
          g.addColorStop(1, 'rgba(210,210,215,0)');
          ctx.globalAlpha = a * 0.85;
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, r, 0, TAU);
          ctx.fill();
        } else {
          ctx.globalCompositeOperation = 'lighter';
          const g = ctx.createRadialGradient(sp.x, sp.y, 1, sp.x, sp.y, r * 2.2);
          g.addColorStop(0, '#ffffff');
          g.addColorStop(0.35, p.color);
          g.addColorStop(1, 'rgba(60,120,255,0)');
          ctx.globalAlpha = a;
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, r * 2.2, 0, TAU);
          ctx.fill();
          ctx.globalCompositeOperation = 'source-over';
        }
      }
      ctx.globalAlpha = 1;
    }

    /* ---------- distance fog ---------- */
    if (horizon < H) {
      const fogTop = Math.min(H, Math.max(horizon, 0));
      const fg = ctx.createLinearGradient(0, fogTop, 0, Math.min(H, fogTop + H * 0.55));
      fg.addColorStop(0, fogCol);
      fg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.62;
      ctx.fillStyle = fg;
      ctx.fillRect(0, fogTop, W, Math.max(0, H - fogTop));
      ctx.globalAlpha = 1;
    }

    /* ---------- boost rays ---------- */
    if (view.boosting) {
      const tier = view.boostTier || 1;
      const rgb = tier >= 3 ? '255,190,110' : tier === 2 ? '205,155,255' : '160,225,255';
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(' + rgb + ',0.17)';
      ctx.lineWidth = 2;
      const cxp = W / 2, cyp = H / 2;
      const R = Math.hypot(W, H) * 0.5;
      for (let i = 0; i < 18; i++) {
        const a = Math.random() * TAU;
        const r0 = R * (0.45 + Math.random() * 0.35);
        const len = R * (0.12 + Math.random() * 0.24);
        ctx.beginPath();
        ctx.moveTo(cxp + Math.cos(a) * r0, cyp + Math.sin(a) * r0);
        ctx.lineTo(cxp + Math.cos(a) * (r0 + len), cyp + Math.sin(a) * (r0 + len));
        ctx.stroke();
      }
      ctx.restore();
    }

    /* ---------- speed tint, flash, vignette ---------- */
    const spd = ref ? Math.hypot(ref.vx || 0, ref.vy || 0) : 0;
    if (spd > 480) {
      ctx.fillStyle = 'rgba(90,175,255,' + clamp((spd - 480) / 1500, 0, 0.13) + ')';
      ctx.fillRect(0, 0, W, H);
    }
    if (state.flash > 0) {
      ctx.fillStyle = 'rgba(255,200,120,' + state.flash * 0.5 + ')';
      ctx.fillRect(0, 0, W, H);
    }
    if (night) {
      ctx.fillStyle = 'rgba(6,8,34,.34)';
      ctx.fillRect(0, 0, W, H);
    }
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.32, W / 2, H / 2, Math.max(W, H) * 0.8);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.6)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }

  function reset() {
    S.trackId = null;
    S.cam.yaw = null;
    S.cam.dist = 210;
    S.cam.height = 84;
    S.cam.shake = 0;
    S.cam.x = null;
    S.cam.z = 0;
  }

  return { draw, reset };
})();
