/* =========================================================
   Renderer — "max graphics" pass
   ---------------------------------------------------------
   • cached, super-sampled baked world (asphalt noise, kerbs,
     painted lines, grandstands, billboards, trees, lamps)
   • bloom pass (quarter-res emissive layer, additive)
   • per-track colour grading, vignette, film grain
   • night tracks: headlight cones + light pools
   • tyre smoke, dust, sparks, nitro flames, speed streaks
   • minimap with heading cone + glow
   ========================================================= */
window.Render = (function () {
  const TAU = Math.PI * 2;

  /* ---------------- quality settings ---------------- */
  const QUALITY = {
    high:   { bakeScale: 1.6, maxBakePixels: 14e6, bloom: true,  grain: true,  particles: 1.0, shadows: true, streaks: true },
    medium: { bakeScale: 1.15, maxBakePixels: 7e6, bloom: true,  grain: false, particles: 0.65, shadows: true, streaks: true },
    low:    { bakeScale: 1.0, maxBakePixels: 4e6, bloom: false, grain: false, particles: 0.35, shadows: false, streaks: false }
  };
  let qName = 'high';
  const Q = () => QUALITY[qName] || QUALITY.high;

  function setQuality(level) {
    qName = QUALITY[level] ? level : 'high';
    worldCache.clear();               // rebake at the new resolution
    if (state.track) setup(state.track, true);
    return qName;
  }

  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* ---------------- helpers ---------------- */
  function makeNoiseTile(size) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const c = cv.getContext('2d');
    const rnd = GR_RNG.make(1337);
    for (let i = 0; i < size * size * 0.5; i++) {
      const x = rnd() * size, y = rnd() * size;
      const a = 0.05 + rnd() * 0.16;
      c.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
      c.fillRect(x, y, 1 + (rnd() > 0.85 ? 1 : 0), 1 + (rnd() > 0.9 ? 1 : 0));
    }
    return cv;
  }
  let noiseTile = null;

  const worldCache = new Map();     // trackId -> { canvas, minX, minY, w, h, scale }

  /* =========================================================
     SCENERY
     ========================================================= */
  function makeScenery(track) {
    const rnd = GR_RNG.make(track.id.length * 977 + 13);
    const items = [];
    const HW = track.halfWidth;
    const tries = 1500;

    function free(x, y, extra) {
      const pr = track.project(x, y);
      return pr.dist > HW + (extra || 26);
    }

    for (let i = 0; i < tries; i++) {
      const s = rnd() * track.total;
      const side = rnd() > 0.5 ? 1 : -1;
      const off = HW + 26 + Math.pow(rnd(), 1.7) * 460;
      const p = track.pointAt(s);
      const x = p.x + p.nx * off * side;
      const y = p.y + p.ny * off * side;
      if (!free(x, y)) continue;
      const k = rnd();
      const type = k < 0.48 ? 'tree' : k < 0.63 ? 'bush' : k < 0.74 ? 'rock'
        : k < 0.80 ? 'tyre' : k < 0.86 ? 'lamp' : k < 0.90 ? 'stand' : 'stone';
      items.push({
        x, y, type, side,
        r: type === 'tree' ? 12 + rnd() * 20
          : type === 'bush' ? 7 + rnd() * 9
            : type === 'rock' ? 7 + rnd() * 13
              : type === 'tyre' ? 7 + rnd() * 4
                : type === 'stand' ? 26 + rnd() * 26
                  : 3 + rnd() * 6,
        rot: rnd() * TAU,
        tone: rnd(),
        tall: type === 'tree' ? 1 + rnd() * 1.4 : 1
      });
    }

    // billboards near the road
    const boards = [];
    for (let s = 200; s < track.total; s += 700 + rnd() * 620) {
      const side = rnd() > 0.5 ? 1 : -1;
      const p = track.pointAt(s);
      const off = HW + 54 + rnd() * 30;
      boards.push({
        x: p.x + p.nx * off * side,
        y: p.y + p.ny * off * side,
        rot: Math.atan2(p.ty, p.tx) + (side > 0 ? Math.PI / 2 : -Math.PI / 2),
        hue: Math.floor(rnd() * 360),
        text: ['GRAND RACE', 'SPEED', 'NITRO', 'TURBO', 'GO GO GO',
          'پیکان', 'سرعت', 'دریفت'][Math.floor(rnd() * 8)]
      });
    }
    return { items, boards };
  }

  function drawTree(ctx, it) {
    const r = it.r;
    // cast shadow
    ctx.fillStyle = 'rgba(0,0,0,.34)';
    ctx.beginPath();
    ctx.ellipse(r * 0.55, r * 0.62, r * 1.02, r * 0.72, 0.5, 0, TAU);
    ctx.fill();
    // canopy: three offset lobes lit from the upper-left
    const base = it.tone > 0.62 ? [64, 142, 92] : it.tone > 0.3 ? [50, 120, 78] : [38, 98, 66];
    const lobes = [
      [0, 0, 1.0],
      [-r * 0.34, -r * 0.30, 0.66],
      [r * 0.30, r * 0.26, 0.60]
    ];
    for (const [lx, ly, ls] of lobes) {
      const rr = r * ls;
      const g = ctx.createRadialGradient(lx - rr * 0.35, ly - rr * 0.38, rr * 0.10, lx, ly, rr);
      g.addColorStop(0, `rgb(${Math.min(255, base[0] + 62)},${Math.min(255, base[1] + 60)},${Math.min(255, base[2] + 54)})`);
      g.addColorStop(0.55, `rgb(${base[0]},${base[1]},${base[2]})`);
      g.addColorStop(1, `rgb(${base[0] * 0.42 | 0},${base[1] * 0.46 | 0},${base[2] * 0.44 | 0})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lx, ly, rr, 0, TAU);
      ctx.fill();
    }
    // rim light from the sun side
    ctx.strokeStyle = 'rgba(255,240,190,.16)';
    ctx.lineWidth = Math.max(1.2, r * 0.06);
    ctx.beginPath();
    ctx.arc(-r * 0.22, -r * 0.24, r * 0.78, Math.PI * 1.05, Math.PI * 1.62);
    ctx.stroke();
  }

  function drawStand(ctx, it) {
    const w = it.r * 1.6, h = it.r * 0.95;
    ctx.save();
    ctx.rotate(it.rot);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath(); ctx.ellipse(4, 6, w * 0.62, h * 0.62, 0, 0, TAU); ctx.fill();
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    g.addColorStop(0, '#3a4560');
    g.addColorStop(1, '#1c2233');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-w / 2, -h / 2);
    ctx.lineTo(w / 2, -h / 2);
    ctx.lineTo(w / 2 + 4, h / 2);
    ctx.lineTo(-w / 2 - 4, h / 2);
    ctx.closePath();
    ctx.fill();
    // crowd dots
    const rnd = GR_RNG.make(it.r * 100 | 0);
    for (let c = 0; c < 26; c++) {
      const x = -w / 2 + 6 + rnd() * (w - 12);
      const y = -h / 2 + 5 + rnd() * (h - 10);
      ctx.fillStyle = ['#ff6b6b', '#ffd23b', '#4fd1ff', '#b388ff', '#7dff9a', '#fff'][c % 6];
      ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.arc(x, y, 1.7, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawBillboard(ctx, b) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.rot);
    // legs + shadow
    ctx.fillStyle = 'rgba(0,0,0,.4)';
    ctx.fillRect(-44, 6, 88, 9);
    ctx.fillStyle = '#2a3145';
    ctx.fillRect(-34, 2, 5, 16);
    ctx.fillRect(29, 2, 5, 16);
    // panel
    const g = ctx.createLinearGradient(0, -16, 0, 12);
    g.addColorStop(0, `hsl(${b.hue} 62% 46%)`);
    g.addColorStop(1, `hsl(${(b.hue + 28) % 360} 58% 24%)`);
    ctx.fillStyle = g;
    ctx.fillRect(-42, -16, 84, 28);
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-42, -16, 84, 28);
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.fillRect(-42, 4, 84, 8);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.text, 0, -3);
    // glow
    ctx.globalCompositeOperation = 'lighter';
    const gg = ctx.createLinearGradient(0, -26, 0, 20);
    gg.addColorStop(0, `hsla(${b.hue},90%,65%,.20)`);
    gg.addColorStop(1, 'hsla(0,0%,0%,0)');
    ctx.fillStyle = gg;
    ctx.fillRect(-52, -26, 104, 46);
    ctx.restore();
  }

  function drawSceneryItem(ctx, it) {
    ctx.save();
    ctx.translate(it.x, it.y);
    if (it.type === 'tree') {
      drawTree(ctx, it);
    } else if (it.type === 'bush') {
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ctx.beginPath(); ctx.ellipse(3, 5, it.r, it.r * 0.66, 0, 0, TAU); ctx.fill();
      for (let k = 0; k < 4; k++) {
        const g = ctx.createRadialGradient(-it.r * 0.2, -it.r * 0.2, 1, 0, 0, it.r * 0.8);
        g.addColorStop(0, '#4d8f60');
        g.addColorStop(1, '#265c3d');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(Math.cos(k * 1.9) * it.r * 0.5, Math.sin(k * 1.9) * it.r * 0.42, it.r * 0.62, 0, TAU);
        ctx.fill();
      }
    } else if (it.type === 'rock' || it.type === 'stone') {
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.beginPath(); ctx.ellipse(3, 5, it.r, it.r * 0.7, 0, 0, TAU); ctx.fill();
      const g = ctx.createLinearGradient(-it.r, -it.r, it.r, it.r);
      g.addColorStop(0, it.tone > 0.5 ? '#8b90a3' : '#767b8d');
      g.addColorStop(1, '#42485a');
      ctx.fillStyle = g;
      ctx.beginPath();
      for (let k = 0; k < 7; k++) {
        const a = it.rot + (k / 7) * TAU;
        const rr = it.r * (0.66 + ((k * 37) % 10) / 22);
        const x = Math.cos(a) * rr, y = Math.sin(a) * rr * 0.8;
        k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.18)';
      ctx.beginPath();
      ctx.ellipse(-it.r * 0.25, -it.r * 0.3, it.r * 0.32, it.r * 0.2, -0.5, 0, TAU);
      ctx.fill();
    } else if (it.type === 'tyre') {
      // tyre stack
      ctx.fillStyle = 'rgba(0,0,0,.4)';
      ctx.beginPath(); ctx.ellipse(2, 4, it.r * 1.1, it.r * 0.8, 0, 0, TAU); ctx.fill();
      for (let k = 2; k >= 0; k--) {
        ctx.fillStyle = k % 2 ? '#1b1e28' : '#232733';
        ctx.beginPath(); ctx.arc(0, -k * 2.4, it.r, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.10)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    } else if (it.type === 'lamp') {
      // pole + head + light pool
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.beginPath(); ctx.arc(2, 4, it.r * 0.5, 0, TAU); ctx.fill();
      // lamp head + brightness only reads as a small warm dot; the real light
      // pool is drawn as an additive pass in draw(), not baked into the ground
      ctx.fillStyle = '#39425c';
      ctx.beginPath(); ctx.arc(0, 0, it.r * 0.30, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,240,190,.85)';
      ctx.beginPath(); ctx.arc(0, 0, it.r * 0.13, 0, TAU); ctx.fill();
    } else if (it.type === 'stand') {
      drawStand(ctx, it);
    }
    ctx.restore();
  }

  /* =========================================================
     BAKED WORLD
     ========================================================= */
  function trackBounds(track, pad) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of track.samples) {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
    }
    return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
  }

  function bakeWorld(track, scenery) {
    const q = Q();
    const pad = 320;
    const b = trackBounds(track, pad);
    let w = Math.ceil(b.maxX - b.minX), h = Math.ceil(b.maxY - b.minY);
    let scale = q.bakeScale;
    while (w * h * scale * scale > q.maxBakePixels && scale > 1) scale -= 0.1;
    scale = Math.max(1, Math.round(scale * 10) / 10);

    const cv = document.createElement('canvas');
    cv.width = Math.ceil(w * scale);
    cv.height = Math.ceil(h * scale);
    const ctx = cv.getContext('2d');
    ctx.scale(scale, scale);
    ctx.translate(-b.minX, -b.minY);

    const th = track.def.theme;
    const HW = track.halfWidth;
    const night = !!track.def.night;

    /* ---------- ground ---------- */
    const gg = ctx.createLinearGradient(b.minX, b.minY, b.maxX, b.maxY);
    gg.addColorStop(0, th.grassAlt || th.grass);
    gg.addColorStop(0.5, th.grass);
    gg.addColorStop(1, th.grassAlt || th.grass);
    ctx.fillStyle = gg;
    ctx.fillRect(b.minX, b.minY, w, h);

    // organic ground patches
    const rnd = GR_RNG.make(77);
    for (let i = 0; i < 900; i++) {
      const x = b.minX + rnd() * w, y = b.minY + rnd() * h;
      const r = 26 + rnd() * 130;
      ctx.globalAlpha = 0.03 + rnd() * 0.05;
      const light = rnd() > 0.72;
      ctx.fillStyle = light ? 'rgba(255,255,255,.55)' : (th.grassAlt || '#0f201a');
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // fine ground grain
    if (!noiseTile) noiseTile = makeNoiseTile(128);
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = ctx.createPattern(noiseTile, 'repeat');
    ctx.fillRect(b.minX, b.minY, w, h);
    ctx.restore();

    // dirt ripples
    ctx.globalAlpha = 0.07;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    for (let i = 0; i < 260; i++) {
      const x = b.minX + rnd() * w, y = b.minY + rnd() * h;
      const r = 20 + rnd() * 90;
      ctx.beginPath();
      ctx.arc(x, y, r, rnd() * TAU, rnd() * TAU + 1.2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    /* ---------- road ---------- */
    const path = new Path2D();
    const S = track.samples;
    path.moveTo(S[0].x, S[0].y);
    for (let i = 1; i < S.length; i++) path.lineTo(S[i].x, S[i].y);
    path.closePath();

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // wide soft shoulder shadow
    ctx.strokeStyle = 'rgba(0,0,0,.42)';
    ctx.lineWidth = HW * 2 + 30;
    ctx.stroke(path);

    // asphalt base with a subtle cross-gradient
    const ag = ctx.createLinearGradient(0, 0, 0, 1);
    ag.addColorStop(0, th.road);
    ag.addColorStop(1, th.road);
    ctx.strokeStyle = th.road;
    ctx.lineWidth = HW * 2;
    ctx.stroke(path);

    // asphalt grain (clipped)
    if (!noiseTile) noiseTile = makeNoiseTile(128);
    const pat = ctx.createPattern(noiseTile, 'repeat');
    ctx.save();
    ctx.clip(path);
    // darken the tarmac first so it separates from the ground
    ctx.fillStyle = 'rgba(0,0,0,.18)';
    ctx.fillRect(b.minX, b.minY, w, h);
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = pat;
    ctx.fillRect(b.minX, b.minY, w, h);
    ctx.globalAlpha = 1;
    // wet sheen strip in the middle
    ctx.globalAlpha = night ? 0.16 : 0.08;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = HW * 0.5;
    ctx.stroke(path);
    ctx.globalAlpha = 1;
    // tyre-polished racing line
    ctx.globalAlpha = 0.05;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = HW * 0.9;
    ctx.stroke(path);
    ctx.globalAlpha = 1;
    ctx.restore();

    // crisp tarmac outline (light rim so the track pops from the ground)
    ctx.strokeStyle = 'rgba(255,255,255,.16)';
    ctx.lineWidth = HW * 2 + 2.5;
    ctx.stroke(path);
    ctx.strokeStyle = th.road;
    ctx.lineWidth = HW * 2;
    ctx.stroke(path);

    // edge lines
    for (const side of [-1, 1]) {
      ctx.beginPath();
      for (let s = 0; s <= track.total; s += 14) {
        const p = track.pointAt(s % track.total);
        const x = p.x + p.nx * (HW - 3) * side;
        const y = p.y + p.ny * (HW - 3) * side;
        s === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(0,0,0,.45)';
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = th.roadEdge;
      ctx.lineWidth = 4.4;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      ctx.lineWidth = 2.0;
      ctx.stroke();
    }

    // centre dashes
    ctx.save();
    ctx.strokeStyle = th.line;
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 30]);
    ctx.beginPath();
    for (let s = 0; s <= track.total; s += 14) {
      const p = track.pointAt(s % track.total);
      s === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // kerbs on corners (shaded 3D rumble strips)
    for (let s = 0; s < track.total; s += 26) {
      const c = Math.abs(track.curvatureAt(s));
      if (c < 1 / 640) continue;
      const on = Math.floor(s / 26) % 2 === 0;
      const p = track.pointAt(s);
      const p2 = track.pointAt(s + 26);
      for (const side of [-1, 1]) {
        const x1 = p.x + p.nx * (HW - 5) * side, y1 = p.y + p.ny * (HW - 5) * side;
        const x2 = p2.x + p2.nx * (HW - 5) * side, y2 = p2.y + p2.ny * (HW - 5) * side;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = on ? '#ff4d5a' : '#f2f4ff';
        ctx.lineWidth = 8;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x1 + p.nx * 3 * side, y1 + p.ny * 3 * side);
        ctx.lineTo(x2 + p2.nx * 3 * side, y2 + p2.ny * 3 * side);
        ctx.strokeStyle = 'rgba(0,0,0,.28)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    /* ---------- start / finish ---------- */
    {
      const p = track.pointAt(0);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.atan2(p.ty, p.tx));
      const cell = 11;
      const cols = Math.floor(HW / cell);
      for (let row = 0; row < 2; row++) {
        for (let col = -cols; col < cols; col++) {
          ctx.fillStyle = (row + col) % 2 === 0 ? '#f7f9ff' : '#12172a';
          ctx.fillRect(row * cell - cell, col * cell, cell, cell);
        }
      }
      // gantry shadow
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.fillRect(-26, -HW, 10, HW * 2);
      ctx.restore();
    }

    /* ---------- grid slots ---------- */
    for (let i = 0; i < 8; i++) {
      const row = Math.floor(i / 2), col = i % 2;
      const s = track.wrapS(track.total - 90 - row * 78);
      const p = track.pointAt(s);
      const lat = col === 0 ? -34 : 34;
      ctx.save();
      ctx.translate(p.x + p.nx * lat, p.y + p.ny * lat);
      ctx.rotate(Math.atan2(p.ty, p.tx));
      ctx.strokeStyle = 'rgba(255,255,255,.20)';
      ctx.lineWidth = 2;
      ctx.strokeRect(-26, -15, 52, 30);
      ctx.restore();
    }

    /* ---------- scenery ---------- */
    // far items first for a nicer overlap
    const sorted = scenery.items.slice().sort((a, c) => a.y - c.y);
    for (const it of sorted) drawSceneryItem(ctx, it);
    for (const bd of scenery.boards) drawBillboard(ctx, bd);

    /* ---------- sky glow for night tracks ---------- */
    if (night) {
      const vg = ctx.createRadialGradient(
        b.minX + w * 0.5, b.minY + h * 0.5, Math.min(w, h) * 0.25,
        b.minX + w * 0.5, b.minY + h * 0.5, Math.max(w, h) * 0.75);
      vg.addColorStop(0, 'rgba(40,30,110,0)');
      vg.addColorStop(1, 'rgba(8,4,26,.55)');
      ctx.fillStyle = vg;
      ctx.fillRect(b.minX, b.minY, w, h);
    }

    return { canvas: cv, minX: b.minX, minY: b.minY, w, h, scale };
  }

  function getWorld(track) {
    const cached = worldCache.get(track.id);
    if (cached) return cached;
    const scenery = makeScenery(track);
    const world = bakeWorld(track, scenery);
    world.scenery = scenery;
    worldCache.set(track.id, world);
    return world;
  }

  /* =========================================================
     STATE
     ========================================================= */
  const state = {
    world: null,
    track: null,
    camera: { x: 0, y: 0, zoom: 0.75, shake: 0 },
    particles: [],
    skidMarks: [],
    time: 0,
    flash: 0,
    boostGlow: 0,
    grade: null
  };

  function setup(track, force) {
    if (!force && state.track && state.track.id === track.id) return;
    state.track = track;
    state.world = getWorld(track);
    if (window.Render3D) window.Render3D.reset();
    state.particles = [];
    state.skidMarks = [];
    const th = track.def.theme;
    state.grade = {
      night: !!track.def.night,
      tint: th.grade || null,
      sky: th.sky || ['#111', '#222', '#333']
    };
  }

  /* =========================================================
     PARTICLES
     ========================================================= */
  function spawnParticles(car, dt, boosting, drifting, color, opts) {
    const q = Q();
    const st = opts || {};
    const cos = Math.cos(car.angle), sin = Math.sin(car.angle);
    const rearX = car.x - cos * 20, rearY = car.y - sin * 20;

    // ---- nitro flames, colour-coded by boost tier (blue / purple / orange)
    if (boosting) {
      const tier = opts && opts.tier ? opts.tier : 1;
      const pal = tier >= 3 ? ['#ffe6a3', '#ff8a2b']
        : tier === 2 ? ['#e6b8ff', '#9a4bff']
          : ['#bdf7ff', '#4b8bff'];
      const n = Math.round(2 * q.particles) + 1;
      for (let i = 0; i < n; i++) {
        state.particles.push({
          x: car.x - cos * 26, y: car.y - sin * 26,
          vx: -cos * (80 + Math.random() * 120) + (Math.random() - 0.5) * 60,
          vy: -sin * (80 + Math.random() * 120) + (Math.random() - 0.5) * 60,
          life: 0.34, max: 0.34, r: 4 + Math.random() * 5,
          color: Math.random() > 0.4 ? pal[0] : pal[1],
          type: 'flame', emit: 1
        });
      }
    }
    // ---- drift sparks flicking off the rear tyres
    if ((st.slide || 0) > 120 && Math.random() < 0.42 * q.particles) {
      const side = Math.random() > 0.5 ? 1 : -1;
      state.particles.push({
        x: rearX - sin * 11 * side, y: rearY + cos * 11 * side,
        vx: -cos * 40 - sin * 70 * side + (Math.random() - 0.5) * 50,
        vy: -sin * 40 + cos * 70 * side + (Math.random() - 0.5) * 50,
        life: 0.26, max: 0.26, r: 1.6 + Math.random() * 1.7,
        color: Math.random() > 0.45 ? '#ffd27a' : '#ff9a3d', type: 'spark'
      });
    }
    // ---- tyre smoke while drifting
    if (drifting > 0.75) {
      if (Math.random() < 0.85 * q.particles) {
        state.particles.push({
          x: rearX + (Math.random() - 0.5) * 14,
          y: rearY + (Math.random() - 0.5) * 14,
          vx: (Math.random() - 0.5) * 55,
          vy: (Math.random() - 0.5) * 55,
          life: 0.8, max: 0.8, r: 6 + Math.random() * 10,
          color: 'rgba(226,228,238,0.5)', type: 'smoke'
        });
      }
      if (Math.random() < 0.95) {
        state.skidMarks.push({
          x: rearX, y: rearY, angle: car.angle, life: 2.6, w: 8.5, color
        });
        if (state.skidMarks.length > 900) state.skidMarks.shift();
      }
    }
    // ---- dust when off-road
    if (st.offroad && Math.hypot(car.vx, car.vy) > 90) {
      if (Math.random() < 0.75 * q.particles) {
        state.particles.push({
          x: rearX + (Math.random() - 0.5) * 18,
          y: rearY + (Math.random() - 0.5) * 18,
          vx: -cos * 60 + (Math.random() - 0.5) * 90,
          vy: -sin * 60 + (Math.random() - 0.5) * 90,
          life: 0.7, max: 0.7, r: 4 + Math.random() * 8,
          color: 'rgba(196,164,116,0.5)', type: 'dust'
        });
      }
    }
    // ---- sparks on wall hits
    if (car.bump > 0.25 && Math.random() < 0.8) {
      const n = 6;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU;
        state.particles.push({
          x: car.x + cos * 14, y: car.y + sin * 14,
          vx: Math.cos(a) * (90 + Math.random() * 220),
          vy: Math.sin(a) * (90 + Math.random() * 220),
          life: 0.28, max: 0.28, r: 1.6 + Math.random() * 1.8,
          color: Math.random() > 0.5 ? '#ffe08a' : '#ff9f43',
          type: 'spark'
        });
      }
      state.flash = Math.min(0.5, car.bump);
    }
    void dt;
  }

  function updateParticles(dt) {
    const ps = state.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) { ps.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const drag = p.type === 'spark' ? 0.90 : 0.955;
      p.vx *= drag; p.vy *= drag;
      if (p.type === 'smoke' || p.type === 'dust') p.r += dt * 26;
      if (p.type === 'spark') p.vy += 220 * dt;
    }
    for (let i = state.skidMarks.length - 1; i >= 0; i--) {
      const m = state.skidMarks[i];
      m.life -= dt;
      if (m.life <= 0) state.skidMarks.splice(i, 1);
    }
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 2.2);
  }

  /* =========================================================
     BLOOM LAYER
     ========================================================= */
  const fx = { cv: null, ctx: null, w: 0, h: 0, blur: null, bctx: null };

  function ensureFx(w, h) {
    const q = Q();
    if (!q.bloom) return false;
    const dw = Math.max(160, Math.round(w / 4));
    const dh = Math.max(120, Math.round(h / 4));
    if (!fx.cv) {
      fx.cv = document.createElement('canvas');
      fx.blur = document.createElement('canvas');
    }
    if (fx.w !== dw || fx.h !== dh) {
      fx.cv.width = dw; fx.cv.height = dh;
      fx.blur.width = dw; fx.blur.height = dh;
      fx.w = dw; fx.h = dh;
      fx.ctx = fx.cv.getContext('2d');
      fx.bctx = fx.blur.getContext('2d');
    }
    return true;
  }

  /* =========================================================
     MAIN DRAW
     ========================================================= */
  function draw(ctx, w, h, view, dt) {
    const track = state.track;
    if (!track) return;
    state.time += dt;
    if (window.Render3D) { window.Render3D.draw(ctx, w, h, view, dt, state); return; }
    const q = Q();

    const my = view.myCar;
    const cam = state.camera;
    const night = state.grade && state.grade.night;

    /* ---------- camera ---------- */
    if (my) {
      const sp = Math.hypot(my.vx, my.vy);
      const lookAhead = 80 + sp * 0.30;
      const tx = my.x + Math.cos(my.angle) * lookAhead * 0.55;
      const ty = my.y + Math.sin(my.angle) * lookAhead * 0.55;
      const k = 1 - Math.exp(-dt * 7);
      cam.x = lerp(cam.x, tx, k);
      cam.y = lerp(cam.y, ty, k);
      const base = Math.max(0.72, Math.min(w, h) / 980);
      const punch = (my.boostPunch || 0) * 0.05;
      const targetZoom = clamp(0.92 + sp / 3600, 0.88, 1.24) * base * (1 + punch);
      cam.zoom = lerp(cam.zoom, targetZoom, 1 - Math.exp(-dt * 2.2));
      if (my.bump > 0.05) cam.shake = Math.min(1, my.bump);
    }
    cam.shake = Math.max(0, cam.shake - dt * 2.6);
    const shakeX = (Math.random() - 0.5) * cam.shake * 18;
    const shakeY = (Math.random() - 0.5) * cam.shake * 18;

    /* ---------- background ---------- */
    const th = track.def.theme;
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.42, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.85);
    bg.addColorStop(0, th.bgLight || th.grass);
    bg.addColorStop(1, th.bg);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const camTx = (c) => c;   // readability helper

    /* ---------- world transform ---------- */
    const applyCam = (c) => {
      c.save();
      c.translate(w / 2 + shakeX, h / 2 + shakeY);
      c.scale(cam.zoom, cam.zoom);
      c.translate(-cam.x, -cam.y);
    };

    /* ---------- glow layer prepare ---------- */
    const useBloom = ensureFx(w, h);
    if (useBloom) {
      const g = fx.ctx;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, fx.w, fx.h);
      const s = fx.w / w;
      g.save();
      g.scale(s, s);
      g.translate(w / 2 + shakeX, h / 2 + shakeY);
      g.scale(cam.zoom, cam.zoom);
      g.translate(-cam.x, -cam.y);
      g.globalCompositeOperation = 'lighter';
    }

    /* ---------- world image ---------- */
    applyCam(ctx);
    const world = state.world;
    if (world) ctx.drawImage(world.canvas, world.minX, world.minY, world.w, world.h);

    /* ---------- skid marks ---------- */
    for (const m of state.skidMarks) {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);
      ctx.globalAlpha = clamp(m.life / 2.6, 0, 1) * 0.34;
      ctx.fillStyle = '#06060b';
      ctx.fillRect(-4, -m.w / 2, 8, m.w);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    /* ---------- headlight cones (night) ---------- */
    const carsList = view.cars || [];
    if (night && q.shadows) {
      for (const c of carsList) {
        const cone = ctx.createRadialGradient(
          c.x + Math.cos(c.angle) * 40, c.y + Math.sin(c.angle) * 40, 4,
          c.x + Math.cos(c.angle) * 40, c.y + Math.sin(c.angle) * 40, 190);
        cone.addColorStop(0, 'rgba(255,246,200,.20)');
        cone.addColorStop(0.45, 'rgba(255,240,180,.10)');
        cone.addColorStop(1, 'rgba(255,235,160,0)');
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.angle);
        ctx.beginPath();
        ctx.moveTo(10, -6);
        ctx.lineTo(210, -86);
        ctx.lineTo(210, 86);
        ctx.lineTo(10, 6);
        ctx.closePath();
        ctx.clip();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = cone;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const dpr = G._dpr || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      applyCam(ctx);
    }

    /* ---------- particles behind cars ---------- */
    for (const p of state.particles) {
      const a = clamp(p.life / p.max, 0, 1);
      if (p.type === 'smoke' || p.type === 'dust') {
        const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, p.r);
        g.addColorStop(0, p.color);
        g.addColorStop(1, 'rgba(210,210,215,0)');
        ctx.globalAlpha = a * 0.9;
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
      } else if (p.type === 'spark') {
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
      } else {
        const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, p.r * 2.4);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.35, p.color);
        g.addColorStop(1, 'rgba(60,120,255,0)');
        ctx.globalAlpha = a;
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 2.4, 0, TAU); ctx.fill();
        if (useBloom) {
          fx.ctx.globalAlpha = a * 0.9;
          fx.ctx.fillStyle = p.color;
          fx.ctx.beginPath(); fx.ctx.arc(p.x, p.y, p.r * 3.2, 0, TAU); fx.ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;

    /* ---------- cars ---------- */
    const sorted = carsList.slice().sort((a, b) => a.y - b.y);
    for (const c of sorted) {
      const isMine = !!(c.isMe || (my && c.id === my.id));
      const spd = Math.hypot(c.vx || 0, c.vy || 0);
      ctx.save();
      ctx.translate(c.x, c.y);

      // contact shadow
      if (q.shadows) {
        const sg = ctx.createRadialGradient(2, 4, 2, 2, 4, 30);
        sg.addColorStop(0, 'rgba(0,0,0,.55)');
        sg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.ellipse(2, 4, 30, 22, 0, 0, TAU);
        ctx.fill();
      }

      // name tag
      if (!isMine && c.n) {
        ctx.save();
        ctx.font = 'bold 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        const label = c.n;
        const tw = ctx.measureText(label).width;
        const bw = tw + 14, bh = 16;
        ctx.fillStyle = 'rgba(6,9,18,.68)';
        ctx.beginPath();
        const rr = 7, bx = -bw / 2, by = -42;
        ctx.moveTo(bx + rr, by);
        ctx.arcTo(bx + bw, by, bx + bw, by + bh, rr);
        ctx.arcTo(bx + bw, by + bh, bx, by + bh, rr);
        ctx.arcTo(bx, by + bh, bx, by, rr);
        ctx.arcTo(bx, by, bx + bw, by, rr);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.15)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = c.c || '#fff';
        ctx.fillText(label, 0, by + 11.5);
        ctx.restore();
      }

      ctx.rotate(c.angle);
      CarSprites.draw(ctx, c.k || 0, c.c || '#ff3b3b', {
        steer: c.steer || 0,
        brake: c.brake,
        glow: c.glow || 0,
        spin: c.spin || 0,
        speed: spd
      });

      // headlight glow blob
      if (night && useBloom) {
        fx.ctx.fillStyle = 'rgba(255,238,180,.5)';
        fx.ctx.beginPath();
        fx.ctx.ellipse(24, 0, 12, 6, 0, 0, TAU);
        fx.ctx.fill();
      }
      if ((c.glow || 0) > 0.05 && useBloom) {
        fx.ctx.fillStyle = 'rgba(110,220,255,.75)';
        fx.ctx.beginPath();
        fx.ctx.ellipse(-24, 0, 16 + c.glow * 10, 8, 0, 0, TAU);
        fx.ctx.fill();
      }

      if (isMine) {
        // underglow ring
        const ug = ctx.createRadialGradient(0, 0, 8, 0, 0, 34);
        ug.addColorStop(0, 'rgba(45,224,255,0)');
        ug.addColorStop(0.72, 'rgba(45,224,255,.14)');
        ug.addColorStop(1, 'rgba(45,224,255,0)');
        ctx.fillStyle = ug;
        ctx.beginPath(); ctx.ellipse(0, 0, 34, 24, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(45,224,255,.35)';
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.ellipse(0, 0, 30, 20, 0, 0, TAU); ctx.stroke();
      }
      ctx.restore();
    }

    /* ---------- speed streaks (always on while boosting) ---------- */
    if (q.streaks && my) {
      const sp = Math.hypot(my.vx, my.vy);
      const boost = view.boosting ? 1 : 0;
      if (sp > 520 || boost) {
        const k = clamp(Math.max((sp - 520) / 900, boost * 0.9), 0, 1);
        const tier = view.boostTier || 1;
        const rgb = tier >= 3 ? '255,190,110' : tier === 2 ? '205,155,255' : '160,225,255';
        ctx.save();
        ctx.strokeStyle = `rgba(${rgb},${0.08 + k * 0.26})`;
        ctx.lineWidth = 1.6;
        for (let i = 0; i < 24 * (0.4 + k); i++) {
          const a = my.angle + Math.PI + (Math.random() - 0.5) * 1.6;
          const d = 40 + Math.random() * 300;
          const x = my.x + Math.cos(a) * d;
          const y = my.y + Math.sin(a) * d;
          const len = (22 + Math.random() * 60) * (1 + boost * 0.7);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    ctx.restore();     // world transform

    /* ---------- boost rush: radial rays from the screen edge ---------- */
    if (view.boosting && q.streaks) {
      const tier = view.boostTier || 1;
      const rgb = tier >= 3 ? '255,190,110' : tier === 2 ? '205,155,255' : '160,225,255';
      const cx = w / 2, cy = h / 2;
      const R = Math.hypot(w, h) * 0.5;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(${rgb},0.16)`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 18; i++) {
        const a = Math.random() * TAU;
        const r0 = R * (0.45 + Math.random() * 0.35);
        const len = R * (0.12 + Math.random() * 0.25);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len));
        ctx.stroke();
      }
      ctx.restore();
    }

    if (useBloom) {
      fx.ctx.restore();
      // cheap blur: downsample then upsample
      const b = fx.bctx;
      b.setTransform(1, 0, 0, 1, 0, 0);
      b.clearRect(0, 0, fx.w, fx.h);
      b.globalAlpha = 0.75;
      b.drawImage(fx.cv, 0, 0, fx.w * 0.55, fx.h * 0.55);
      b.globalAlpha = 1;
      b.drawImage(fx.cv, fx.w * 0.06, fx.h * 0.06, fx.w * 0.88, fx.h * 0.88);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.85;
      ctx.drawImage(fx.cv, 0, 0, w, h);
      ctx.globalAlpha = 0.55;
      ctx.drawImage(fx.blur, 0, 0, w, h);
      ctx.restore();
    }

    /* ---------- colour grade ---------- */
    if (state.grade) {
      const gr = ctx.createLinearGradient(0, 0, 0, h);
      if (night) {
        gr.addColorStop(0, 'rgba(40,20,120,.18)');
        gr.addColorStop(0.5, 'rgba(20,10,60,.04)');
        gr.addColorStop(1, 'rgba(90,20,120,.16)');
      } else {
        gr.addColorStop(0, 'rgba(255,190,120,.10)');
        gr.addColorStop(0.6, 'rgba(255,140,90,.03)');
        gr.addColorStop(1, 'rgba(40,60,140,.10)');
      }
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, w, h);
    }

    /* ---------- speed tint & flash ---------- */
    const sp = my ? Math.hypot(my.vx, my.vy) : 0;
    if (sp > 480) {
      ctx.fillStyle = `rgba(90,175,255,${clamp((sp - 480) / 1500, 0, 0.14)})`;
      ctx.fillRect(0, 0, w, h);
    }
    if (state.flash > 0) {
      ctx.fillStyle = `rgba(255,200,120,${state.flash * 0.5})`;
      ctx.fillRect(0, 0, w, h);
    }
    if (view.boosting) {
      ctx.fillStyle = 'rgba(90,200,255,0.05)';
      ctx.fillRect(0, 0, w, h);
    }

    /* ---------- vignette ---------- */
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.max(w, h) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.62)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);

    /* ---------- film grain ---------- */
    if (q.grain) {
      if (!noiseTile) noiseTile = makeNoiseTile(128);
      ctx.save();
      ctx.globalAlpha = 0.035;
      const pat = ctx.createPattern(noiseTile, 'repeat');
      ctx.fillStyle = pat;
      ctx.translate(Math.random() * 128, Math.random() * 128);
      ctx.fillRect(-128, -128, w + 256, h + 256);
      ctx.restore();
    }
    void camTx;
  }

  /* =========================================================
     MINIMAP
     ========================================================= */
  function drawMinimap(cv, track, cars, myId) {
    const ctx = cv.getContext('2d');
    const w = cv.width, h = cv.height;
    ctx.clearRect(0, 0, w, h);

    const b = trackBounds(track, 0);
    const pad = 22;
    const s = Math.min((w - pad * 2) / (b.maxX - b.minX), (h - pad * 2) / (b.maxY - b.minY));
    const ox = (w - (b.maxX - b.minX) * s) / 2 - b.minX * s;
    const oy = (h - (b.maxY - b.minY) * s) / 2 - b.minY * s;

    // soft backdrop
    const bg = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, Math.max(w, h) * 0.7);
    bg.addColorStop(0, 'rgba(24,34,64,.9)');
    bg.addColorStop(1, 'rgba(8,11,22,.9)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    function path() {
      ctx.beginPath();
      const S = track.samples;
      for (let i = 0; i < S.length; i += 3) {
        const x = S[i].x * s + ox, y = S[i].y * s + oy;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath();
    }

    ctx.lineJoin = 'round';
    path();
    ctx.strokeStyle = 'rgba(10,14,26,.95)';
    ctx.lineWidth = 6.5;
    ctx.stroke();
    path();
    ctx.strokeStyle = 'rgba(150,190,255,.85)';
    ctx.lineWidth = 3.4;
    ctx.stroke();
    ctx.shadowColor = 'rgba(45,224,255,.75)';
    ctx.shadowBlur = 8;
    path();
    ctx.strokeStyle = 'rgba(120,220,255,.35)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // start line
    const p0 = track.pointAt(0);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(p0.x * s + ox, p0.y * s + oy, 2.8, 0, TAU);
    ctx.fill();

    for (const c of cars) {
      const x = c.x * s + ox, y = c.y * s + oy;
      const isMe = c.id === myId;
      if (isMe && c.angle != null) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(c.angle);
        const g = ctx.createLinearGradient(0, 0, 26, 0);
        g.addColorStop(0, 'rgba(45,224,255,.55)');
        g.addColorStop(1, 'rgba(45,224,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, -5);
        ctx.lineTo(26, -12);
        ctx.lineTo(26, 12);
        ctx.lineTo(0, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(x, y, isMe ? 4.4 : 3.1, 0, TAU);
      ctx.fillStyle = c.c || '#fff';
      ctx.shadowColor = c.c || '#fff';
      ctx.shadowBlur = isMe ? 10 : 5;
      ctx.fill();
      ctx.shadowBlur = 0;
      if (isMe) {
        ctx.strokeStyle = 'rgba(255,255,255,.9)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(x, y, 6.2, 0, TAU);
        ctx.stroke();
      }
    }
  }

  /* =========================================================
     TRACK THUMBNAILS
     ========================================================= */
  function drawTrackThumb(cv, track, theme) {
    const ctx = cv.getContext('2d');
    const w = cv.width, h = cv.height;
    ctx.clearRect(0, 0, w, h);
    const th = track.def.theme || theme;

    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, th.grassAlt || th.grass);
    g.addColorStop(0.55, th.grass);
    g.addColorStop(1, th.bg);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // sun / glow
    const sun = ctx.createRadialGradient(w * 0.72, h * 0.22, 2, w * 0.72, h * 0.22, w * 0.42);
    sun.addColorStop(0, 'rgba(255,190,120,.45)');
    sun.addColorStop(1, 'rgba(255,190,120,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);

    const b = trackBounds(track, 0);
    const pad = 12;
    const s = Math.min((w - pad * 2) / (b.maxX - b.minX), (h - pad * 2) / (b.maxY - b.minY));
    const ox = (w - (b.maxX - b.minX) * s) / 2 - b.minX * s;
    const oy = (h - (b.maxY - b.minY) * s) / 2 - b.minY * s;

    function path() {
      ctx.beginPath();
      const S = track.samples;
      for (let i = 0; i < S.length; i += 4) {
        const x = S[i].x * s + ox, y = S[i].y * s + oy;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath();
    }
    ctx.lineJoin = 'round';
    path();
    ctx.strokeStyle = 'rgba(0,0,0,.55)';
    ctx.lineWidth = Math.max(8, track.halfWidth * 2 * s) + 3;
    ctx.stroke();
    path();
    ctx.strokeStyle = th.road;
    ctx.lineWidth = Math.max(7, track.halfWidth * 2 * s);
    ctx.stroke();
    path();
    ctx.strokeStyle = 'rgba(120,220,255,.55)';
    ctx.shadowColor = 'rgba(120,220,255,.8)';
    ctx.shadowBlur = 10;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // start dot
    const p0 = track.pointAt(0);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(p0.x * s + ox, p0.y * s + oy, 2.6, 0, TAU);
    ctx.fill();
    return { ox, oy, s };
  }

  return {
    setup, draw, drawMinimap, drawTrackThumb, updateParticles, spawnParticles,
    setQuality, state, clamp,
    get quality() { return qName; }
  };
})();
