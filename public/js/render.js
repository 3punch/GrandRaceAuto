/* =========================================================
   Renderer — camera, track, scenery, effects, minimap
   ========================================================= */
window.Render = (function () {
  const TAU = Math.PI * 2;

  function lerp(a, b, t) { return a + (b - a) * t; }
  function angLerp(a, b, t) {
    let d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
    return a + d * t;
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* ---------------------------------------------------------
     Scenery generated once per track: trees, rocks, lights…
     --------------------------------------------------------- */
  function makeScenery(track) {
    const rnd = GR_RNG.make(track.id.length * 977 + 13);
    const items = [];
    const N = track.samples.length;
    const tries = 520;
    for (let i = 0; i < tries; i++) {
      const s = rnd() * track.total;
      const side = rnd() > 0.5 ? 1 : -1;
      const off = track.halfWidth + 34 + rnd() * 330;
      const p = track.pointAt(s);
      const x = p.x + p.nx * off * side;
      const y = p.y + p.ny * off * side;
      // skip if too close to the road anywhere else
      const pr = track.project(x, y);
      if (pr.dist < track.halfWidth + 26) continue;
      const kind = rnd();
      const type = kind < 0.55 ? 'tree' : kind < 0.75 ? 'rock' : kind < 0.9 ? 'bush' : 'lamp';
      items.push({
        x, y, type,
        r: 9 + rnd() * 15,
        rot: rnd() * TAU,
        tone: rnd(),
        side
      });
    }
    // tyre barriers / banners at some corners
    const marks = [];
    for (let s = 0; s < track.total; s += 26) {
      marks.push({ s });
    }
    return { items, marks, N };
  }

  /* ---------------------------------------------------------
     Draw static world into an offscreen canvas (one-time)
     --------------------------------------------------------- */
  function bakeWorld(track, scenery) {
    const pad = 300;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of track.samples) {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
    }
    minX -= pad; minY -= pad; maxX += pad; maxY += pad;
    const w = Math.ceil(maxX - minX), h = Math.ceil(maxY - minY);
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    const th = track.def.theme;
    const HW = track.halfWidth;

    ctx.translate(-minX, -minY);

    // ---- ground
    ctx.fillStyle = th.grass;
    ctx.fillRect(minX, minY, w, h);

    // ground texture stripes
    const rnd = GR_RNG.make(77);
    ctx.fillStyle = th.grassAlt;
    for (let i = 0; i < 900; i++) {
      const x = minX + rnd() * w, y = minY + rnd() * h;
      const r = 20 + rnd() * 90;
      ctx.globalAlpha = 0.08 + rnd() * 0.12;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // ---- outer glow of the road
    const path = new Path2D();
    const S = track.samples;
    path.moveTo(S[0].x, S[0].y);
    for (let i = 1; i < S.length; i++) path.lineTo(S[i].x, S[i].y);
    path.closePath();

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // shadow / kerb glow
    ctx.strokeStyle = 'rgba(0,0,0,.45)';
    ctx.lineWidth = HW * 2 + 26;
    ctx.stroke(path);

    // road base
    ctx.strokeStyle = th.road;
    ctx.lineWidth = HW * 2;
    ctx.stroke(path);

    // road surface noise
    ctx.save();
    ctx.globalAlpha = 0.05;
    ctx.strokeStyle = '#fff';
    for (let k = 0; k < 3; k++) {
      ctx.lineWidth = HW * 2 - 14 - k * 16;
      ctx.stroke(path);
    }
    ctx.restore();

    // ---- road edge lines
    for (const side of [-1, 1]) {
      ctx.beginPath();
      for (let s = 0; s <= track.total; s += 16) {
        const p = track.pointAt(s % track.total);
        const x = p.x + p.nx * (HW - 2) * side;
        const y = p.y + p.ny * (HW - 2) * side;
        s === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = th.roadEdge;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.22)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // dashed center line
    ctx.save();
    ctx.strokeStyle = th.line;
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 30]);
    ctx.beginPath();
    for (let s = 0; s <= track.total; s += 14) {
      const p = track.pointAt(s % track.total);
      if (s === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // kerbs (red/white) on corners
    for (let s = 0; s < track.total; s += 30) {
      const c = Math.abs(track.curvatureAt(s));
      if (c < 1 / 620) continue;
      const on = Math.floor(s / 30) % 2 === 0;
      if (!on) continue;
      const p = track.pointAt(s);
      const p2 = track.pointAt(s + 30);
      for (const side of [-1, 1]) {
        ctx.strokeStyle = '#ff5757';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(p.x + p.nx * (HW - 4) * side, p.y + p.ny * (HW - 4) * side);
        ctx.lineTo(p2.x + p2.nx * (HW - 4) * side, p2.y + p2.ny * (HW - 4) * side);
        ctx.stroke();
      }
    }

    // ---- start / finish line
    {
      const p = track.pointAt(0);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.atan2(p.ty, p.tx));
      const cell = 11;
      for (let row = 0; row < 2; row++) {
        for (let col = -Math.floor(HW / cell); col < Math.floor(HW / cell); col++) {
          ctx.fillStyle = (row + col) % 2 === 0 ? '#f4f6ff' : '#151a2b';
          ctx.fillRect(row * cell - cell, col * cell, cell, cell);
        }
      }
      ctx.restore();
    }

    // ---- grid slot marks
    for (let i = 0; i < 8; i++) {
      const row = Math.floor(i / 2), col = i % 2;
      const s = track.wrapS(track.total - 90 - row * 78);
      const p = track.pointAt(s);
      const lat = col === 0 ? -34 : 34;
      ctx.save();
      ctx.translate(p.x + p.nx * lat, p.y + p.ny * lat);
      ctx.rotate(Math.atan2(p.ty, p.tx));
      ctx.strokeStyle = 'rgba(255,255,255,.22)';
      ctx.lineWidth = 2;
      ctx.strokeRect(-26, -15, 52, 30);
      ctx.restore();
    }

    // ---- scenery
    for (const it of scenery.items) {
      ctx.save();
      ctx.translate(it.x, it.y);
      if (it.type === 'tree') {
        ctx.fillStyle = 'rgba(0,0,0,.35)';
        ctx.beginPath(); ctx.ellipse(4, 6, it.r, it.r * 0.8, 0, 0, TAU); ctx.fill();
        const g = ctx.createRadialGradient(-it.r * 0.3, -it.r * 0.3, 2, 0, 0, it.r);
        const hue = it.tone > 0.6 ? '#2c6b45' : it.tone > 0.3 ? '#245c3c' : '#1d4d36';
        g.addColorStop(0, it.tone > 0.5 ? '#4c9a63' : '#3d8355');
        g.addColorStop(1, hue);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(0, 0, it.r, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1.5; ctx.stroke();
      } else if (it.type === 'rock') {
        ctx.fillStyle = 'rgba(0,0,0,.3)';
        ctx.beginPath(); ctx.ellipse(3, 5, it.r, it.r * 0.7, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = it.tone > 0.5 ? '#6a6f82' : '#565b6c';
        ctx.beginPath();
        for (let k = 0; k < 7; k++) {
          const a = it.rot + (k / 7) * TAU;
          const r = it.r * (0.66 + ((k * 37) % 10) / 22);
          const x = Math.cos(a) * r, y = Math.sin(a) * r * 0.8;
          k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.closePath(); ctx.fill();
      } else if (it.type === 'bush') {
        ctx.fillStyle = 'rgba(0,0,0,.25)';
        ctx.beginPath(); ctx.ellipse(2, 4, it.r * 0.9, it.r * 0.6, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#2b6344';
        for (let k = 0; k < 4; k++) {
          ctx.beginPath();
          ctx.arc(Math.cos(k * 1.7) * it.r * 0.5, Math.sin(k * 1.7) * it.r * 0.4, it.r * 0.6, 0, TAU);
          ctx.fill();
        }
      } else {
        // lamp post
        ctx.fillStyle = 'rgba(0,0,0,.4)';
        ctx.beginPath(); ctx.arc(0, 0, it.r * 0.5, 0, TAU); ctx.fill();
        ctx.fillStyle = '#39405a';
        ctx.beginPath(); ctx.arc(0, 0, it.r * 0.34, 0, TAU); ctx.fill();
        const g = ctx.createRadialGradient(0, 0, 1, 0, 0, it.r * 2.6);
        g.addColorStop(0, 'rgba(255,226,150,.35)');
        g.addColorStop(1, 'rgba(255,226,150,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(0, 0, it.r * 2.6, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }

    return { canvas: cv, minX, minY, w, h };
  }

  /* ---------------------------------------------------------
     Camera
     --------------------------------------------------------- */
  function makeCamera() {
    return { x: 0, y: 0, zoom: 0.62, shake: 0 };
  }

  function zoomForSpeed(speed, w, h) {
    const base = Math.min(w, h) / 900;
    return clamp(0.66 + speed / 4200, 0.62, 0.98) * Math.max(0.75, base * 1.5);
  }

  /* ---------------------------------------------------------
     Main frame
     --------------------------------------------------------- */
  const state = {
    world: null,
    track: null,
    scenery: null,
    camera: makeCamera(),
    particles: [],
    skidMarks: [],
    banners: [],
    time: 0,
    flash: 0,
    boostGlow: 0
  };

  function setup(track) {
    state.track = track;
    state.scenery = makeScenery(track);
    state.world = bakeWorld(track, state.scenery);
    state.particles = [];
    state.skidMarks = [];
    buildBanners(track);
  }

  function buildBanners(track) {
    const rnd = GR_RNG.make(track.id.length * 31 + 7);
    state.banners = [];
    for (let s = 240; s < track.total; s += 900 + rnd() * 500) {
      const side = rnd() > 0.5 ? 1 : -1;
      const p = track.pointAt(s);
      const off = track.halfWidth + 46;
      state.banners.push({
        x: p.x + p.nx * off * side,
        y: p.y + p.ny * off * side,
        rot: Math.atan2(p.ty, p.tx) + (side > 0 ? Math.PI / 2 : -Math.PI / 2),
        hue: Math.floor(rnd() * 360),
        text: ['GRAND RACE', 'SPEED', 'NITRO', 'TURBO', 'GO GO GO', 'RACE AUTO'][Math.floor(rnd() * 6)]
      });
    }
  }

  function spawnParticles(car, dt, boosting, drifting, color) {
    // nitro flames
    if (boosting) {
      for (let i = 0; i < 2; i++) {
        state.particles.push({
          x: car.x - Math.cos(car.angle) * 26,
          y: car.y - Math.sin(car.angle) * 26,
          vx: -Math.cos(car.angle) * (60 + Math.random() * 90) + (Math.random() - 0.5) * 50,
          vy: -Math.sin(car.angle) * (60 + Math.random() * 90) + (Math.random() - 0.5) * 50,
          life: 0.35, max: 0.35, r: 4 + Math.random() * 5,
          color: Math.random() > 0.4 ? '#7ee8ff' : '#4b8bff', type: 'flame'
        });
      }
    }
    // tyre smoke
    if (drifting > 0.8) {
      const rearX = car.x - Math.cos(car.angle) * 20;
      const rearY = car.y - Math.sin(car.angle) * 20;
      if (Math.random() < 0.7) {
        state.particles.push({
          x: rearX + (Math.random() - 0.5) * 14,
          y: rearY + (Math.random() - 0.5) * 14,
          vx: (Math.random() - 0.5) * 40,
          vy: (Math.random() - 0.5) * 40,
          life: 0.7, max: 0.7, r: 6 + Math.random() * 9,
          color: 'rgba(220,220,230,0.5)', type: 'smoke'
        });
      }
      if (Math.random() < 0.9) {
        state.skidMarks.push({
          x: rearX, y: rearY, angle: car.angle, life: 2.4, w: 8, color
        });
        if (state.skidMarks.length > 700) state.skidMarks.shift();
      }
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
      p.vx *= 0.96; p.vy *= 0.96;
      if (p.type === 'smoke') p.r += dt * 26;
    }
    for (let i = state.skidMarks.length - 1; i >= 0; i--) {
      const m = state.skidMarks[i];
      m.life -= dt;
      if (m.life <= 0) state.skidMarks.splice(i, 1);
    }
  }

  /**
   * draw(ctx, view, dt)
   * view = { myCar, cars, track, raceTime, boosting, drifting }
   */
  function draw(ctx, w, h, view, dt) {
    const track = state.track;
    if (!track) return;
    state.time += dt;

    const my = view.myCar;
    const cam = state.camera;

    // ---- camera follow
    if (my) {
      const sp = Math.hypot(my.vx, my.vy);
      const lookAhead = 90 + sp * 0.28;
      const tx = my.x + Math.cos(my.angle) * lookAhead * 0.55;
      const ty = my.y + Math.sin(my.angle) * lookAhead * 0.55;
      const k = 1 - Math.exp(-dt * 6.5);
      cam.x = lerp(cam.x, tx, k);
      cam.y = lerp(cam.y, ty, k);
      const targetZoom = zoomForSpeed(sp, w, h);
      cam.zoom = lerp(cam.zoom, targetZoom, 1 - Math.exp(-dt * 2.4));
      if (my.bump > 0.05) cam.shake = Math.min(1, my.bump);
    }
    cam.shake = Math.max(0, cam.shake - dt * 2.6);

    const shakeX = (Math.random() - 0.5) * cam.shake * 16;
    const shakeY = (Math.random() - 0.5) * cam.shake * 16;

    // ---- clear
    const th = track.def.theme;
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.8);
    bg.addColorStop(0, th.grass);
    bg.addColorStop(1, th.bg);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w / 2 + shakeX, h / 2 + shakeY);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    // ---- world image
    const world = state.world;
    if (world) {
      ctx.drawImage(world.canvas, world.minX, world.minY);
    }

    // ---- banners (animated)
    for (const b of state.banners) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot);
      ctx.fillStyle = `hsl(${b.hue} 80% 52% / .85)`;
      ctx.fillRect(-42, -13, 84, 26);
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.fillRect(-42, 6, 84, 7);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.letterSpacing = '1px';
      ctx.fillText(b.text, 0, -2);
      ctx.restore();
    }

    // ---- skid marks
    for (const m of state.skidMarks) {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);
      ctx.globalAlpha = clamp(m.life / 2.4, 0, 1) * 0.35;
      ctx.fillStyle = '#0a0a10';
      ctx.fillRect(-4, -m.w / 2, 8, m.w);
      ctx.restore();
    }

    // ---- particles behind cars
    for (const p of state.particles) {
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      if (p.type === 'smoke') {
        const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, p.r);
        g.addColorStop(0, p.color);
        g.addColorStop(1, 'rgba(200,200,210,0)');
        ctx.fillStyle = g;
      } else {
        const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, p.r * 2.2);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.35, p.color);
        g.addColorStop(1, 'rgba(60,120,255,0)');
        ctx.fillStyle = g;
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (p.type === 'flame' ? 2.2 : 1), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // ---- cars
    const cars = view.cars || [];
    const sorted = cars.slice().sort((a, b) => a.y - b.y);
    for (const c of sorted) {
      const isMine = !!(c.isMe || (my && c.id === my.id));
      ctx.save();
      ctx.translate(c.x, c.y);
      // name tag for others
      if (!isMine && c.n) {
        ctx.save();
        ctx.rotate(0);
        ctx.font = 'bold 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        const label = c.n;
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = 'rgba(6,9,18,.62)';
        ctx.beginPath();
        const rr = 7;
        const bw = tw + 12, bh = 15;
        const bx = -bw / 2, by = -40;
        ctx.moveTo(bx + rr, by);
        ctx.arcTo(bx + bw, by, bx + bw, by + bh, rr);
        ctx.arcTo(bx + bw, by + bh, bx, by + bh, rr);
        ctx.arcTo(bx, by + bh, bx, by, rr);
        ctx.arcTo(bx, by, bx + bw, by, rr);
        ctx.fill();
        ctx.fillStyle = c.c || '#fff';
        ctx.fillText(label, 0, by + 11);
        ctx.restore();
      }
      ctx.rotate(c.angle);
      CarSprites.draw(ctx, c.k || 0, c.c || '#ff3b3b', {
        steer: c.steer || 0,
        brake: c.brake,
        glow: c.glow || 0
      });
      if (isMine) {
        // subtle highlight ring
        ctx.strokeStyle = 'rgba(45,224,255,.28)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(0, 0, 29, 19, 0, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }

    // ---- speed lines when boosting
    if (view.boosting && my) {
      ctx.save();
      ctx.strokeStyle = 'rgba(150,230,255,.5)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 16; i++) {
        const a = my.angle + Math.PI + (Math.random() - 0.5) * 1.4;
        const d = 60 + Math.random() * 240;
        const x = my.x + Math.cos(a) * d;
        const y = my.y + Math.sin(a) * d;
        ctx.globalAlpha = 0.15 + Math.random() * 0.45;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * 40, y + Math.sin(a) * 40);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();

    // ---- vignette
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.55)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);

    // ---- speed tint
    const sp = my ? Math.hypot(my.vx, my.vy) : 0;
    if (sp > 520) {
      ctx.fillStyle = `rgba(80,170,255,${clamp((sp - 520) / 1400, 0, 0.12)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  /* ---------------------------------------------------------
     Minimap
     --------------------------------------------------------- */
  function drawMinimap(cv, track, cars, myId) {
    const ctx = cv.getContext('2d');
    const w = cv.width, h = cv.height;
    ctx.clearRect(0, 0, w, h);

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of track.samples) {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
    }
    const pad = 30;
    const sx = (w - pad * 2) / (maxX - minX);
    const sy = (h - pad * 2) / (maxY - minY);
    const s = Math.min(sx, sy);
    const ox = (w - (maxX - minX) * s) / 2 - minX * s;
    const oy = (h - (maxY - minY) * s) / 2 - minY * s;

    ctx.beginPath();
    const S = track.samples;
    for (let i = 0; i < S.length; i += 3) {
      const x = S[i].x * s + ox, y = S[i].y * s + oy;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(160,190,255,.55)';
    ctx.lineWidth = 3.4;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = 'rgba(10,15,30,.9)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // start line
    const p0 = track.pointAt(0);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(p0.x * s + ox, p0.y * s + oy, 2.6, 0, TAU);
    ctx.fill();

    for (const c of cars) {
      const x = c.x * s + ox, y = c.y * s + oy;
      const isMe = c.id === myId;
      ctx.beginPath();
      ctx.arc(x, y, isMe ? 4.2 : 3, 0, TAU);
      ctx.fillStyle = c.c || '#fff';
      ctx.fill();
      if (isMe) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
  }

  /* ---------------------------------------------------------
     Track thumbnails for menues
     --------------------------------------------------------- */
  function drawTrackThumb(cv, track, theme) {
    const ctx = cv.getContext('2d');
    const w = cv.width, h = cv.height;
    ctx.clearRect(0, 0, w, h);
    const th = track.def.theme;

    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, th.grass);
    g.addColorStop(1, th.bg);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of track.samples) {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
    }
    const pad = 12;
    const s = Math.min((w - pad * 2) / (maxX - minX), (h - pad * 2) / (maxY - minY));
    const ox = (w - (maxX - minX) * s) / 2 - minX * s;
    const oy = (h - (maxY - minY) * s) / 2 - minY * s;

    function path() {
      ctx.beginPath();
      for (let i = 0; i < track.samples.length; i += 4) {
        const p = track.samples[i];
        const x = p.x * s + ox, y = p.y * s + oy;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath();
    }
    path();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = th.road;
    ctx.lineWidth = Math.max(7, track.halfWidth * 2 * s);
    ctx.stroke();
    path();
    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    return { ox, oy, s };
  }

  return {
    setup, draw, drawMinimap, drawTrackThumb, updateParticles, spawnParticles,
    state, zoomForSpeed, clamp
  };
})();
