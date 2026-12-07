/* =========================================================
   Car sprites — procedurally drawn top-down cars
   (canvas, nose pointing +X, centered on 0,0)

   16 models in two families:
     • 0-7  international sport / super / muscle cars
     • 8-15 Iranian cars: Paykan, Pride, Samand, Peugeot 405,
            Dena, Tara, Shahin, Zamyad pickup — each with 🇮🇷

   Geometry: one readable generator (flat tail, tapered nose,
   bonnet → cabin → boot) driven by per-model proportions.
   ========================================================= */
window.CarSprites = (function () {

  const MODELS = [
    /* ---------------- international ---------------- */
    { id: 0, name: 'GT', cls: 'intl', L: 1.02, W: 0.98, rear: 0.96, front: 0.70, cabin: [-0.02, 0.46], wheelX: 0.56, wheelW: 1.00, lamps: 'slim', spoiler: 0.85, stripe: true },
    { id: 1, name: 'F1', cls: 'intl', L: 1.12, W: 0.80, rear: 1.00, front: 0.42, cabin: [0.00, 0.34], wheelX: 0.58, wheelW: 1.20, lamps: 'round', wing: true },
    { id: 2, name: 'Rally', cls: 'intl', L: 0.98, W: 1.08, rear: 0.94, front: 0.80, cabin: [0.00, 0.48], wheelX: 0.58, wheelW: 1.10, lamps: 'round', spoiler: 0.55, roofLight: true },
    { id: 3, name: 'Muscle', cls: 'intl', L: 1.06, W: 1.06, rear: 0.98, front: 0.84, cabin: [-0.08, 0.44], wheelX: 0.57, wheelW: 1.06, lamps: 'round', spoiler: 0.70, stripe: true },
    { id: 4, name: 'Hyper', cls: 'intl', L: 1.08, W: 0.98, rear: 1.00, front: 0.52, cabin: [0.04, 0.40], wheelX: 0.58, wheelW: 1.12, lamps: 'slim', wing: true },
    { id: 5, name: 'Truck', cls: 'intl', L: 1.02, W: 1.14, rear: 0.92, front: 0.92, cabin: [0.08, 0.42], wheelX: 0.58, wheelW: 1.12, lamps: 'wrap' },
    { id: 6, name: 'Classic', cls: 'intl', L: 0.98, W: 1.00, rear: 0.92, front: 0.78, cabin: [-0.06, 0.46], wheelX: 0.56, wheelW: 1.00, lamps: 'round', chrome: true },
    { id: 7, name: 'Neon', cls: 'intl', L: 1.04, W: 0.98, rear: 0.98, front: 0.60, cabin: [0.02, 0.44], wheelX: 0.57, wheelW: 1.08, lamps: 'slim', spoiler: 0.90, stripe: true },

    /* ---------------- Iranian ---------------- */
    // Paykan — tall upright boxy saloon, chrome bumpers, round lamps
    { id: 8, name: 'پیکان', cls: 'ir', L: 1.00, W: 0.94, rear: 0.90, front: 0.84, cabin: [-0.10, 0.46], wheelX: 0.55, wheelW: 0.96, lamps: 'round', chrome: true, flag: true },
    // Pride — tiny hatchback
    { id: 9, name: 'پراید', cls: 'ir', L: 0.84, W: 0.90, rear: 0.92, front: 0.86, cabin: [-0.02, 0.56], wheelX: 0.62, wheelW: 0.94, lamps: 'round', flag: true },
    // Samand — rounded family sedan
    { id: 10, name: 'سمند', cls: 'ir', L: 1.00, W: 1.02, rear: 0.94, front: 0.84, cabin: [-0.04, 0.52], wheelX: 0.58, wheelW: 1.00, lamps: 'wrap', flag: true },
    // Peugeot 405 — long bonnet, wedge, chrome grille
    { id: 11, name: 'پژو ۴۰۵', cls: 'ir', L: 1.04, W: 1.00, rear: 0.90, front: 0.80, cabin: [-0.08, 0.50], wheelX: 0.57, wheelW: 1.00, lamps: 'wrap', chrome: true, flag: true },
    // Dena — sporty modern sedan
    { id: 12, name: 'دنا', cls: 'ir', L: 1.04, W: 1.04, rear: 0.94, front: 0.78, cabin: [0.00, 0.46], wheelX: 0.57, wheelW: 1.04, lamps: 'slim', spoiler: 0.55, flag: true },
    // Tara — new generation, sharp lines
    { id: 13, name: 'تارا', cls: 'ir', L: 1.06, W: 1.04, rear: 0.96, front: 0.76, cabin: [0.02, 0.44], wheelX: 0.57, wheelW: 1.04, lamps: 'slim', spoiler: 0.40, flag: true },
    // Shahin — compact sporty sedan
    { id: 14, name: 'شاهین', cls: 'ir', L: 0.98, W: 1.00, rear: 0.92, front: 0.78, cabin: [0.00, 0.46], wheelX: 0.58, wheelW: 1.02, lamps: 'slim', spoiler: 0.45, flag: true },
    // Zamyad — pickup with an open bed
    { id: 15, name: 'زامیاد', cls: 'ir', L: 1.06, W: 1.08, rear: 0.96, front: 0.90, cabin: [0.22, 0.38], wheelX: 0.60, wheelW: 1.06, lamps: 'round', chrome: true, flag: true, bed: true }
  ];

  /* ---------------- helpers ---------------- */

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function shade(hex, amt) {
    let src = String(hex || '');
    if (src[0] !== '#' || src.length < 7) src = '#cccccc';
    const n = parseInt(src.slice(1, 7), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    r = Math.max(0, Math.min(255, Math.round(r + amt)));
    g = Math.max(0, Math.min(255, Math.round(g + amt)));
    b = Math.max(0, Math.min(255, Math.round(b + amt)));
    return `rgb(${r},${g},${b})`;
  }

  function drawWheels(ctx, wheelX, hw, wheelW, steer, spin) {
    ctx.save();
    ctx.fillStyle = '#0b0c13';
    [[wheelX, -hw, steer], [wheelX, hw, steer], [-wheelX, -hw, 0], [-wheelX, hw, 0]]
      .forEach(([x, y, rot]) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot * 0.42);
        roundRect(ctx, -wheelW / 2, -2.5, wheelW, 5.0, 1.8);
        ctx.fill();
        // rim (spins with speed)
        ctx.fillStyle = 'rgba(198,206,226,.34)';
        roundRect(ctx, -wheelW * 0.24, -1.15, wheelW * 0.48, 2.3, 0.9);
        ctx.fill();
        ctx.strokeStyle = 'rgba(240,246,255,.35)';
        ctx.lineWidth = 0.55;
        for (let k = 0; k < 3; k++) {
          const a = spin + k * (Math.PI / 3);
          ctx.beginPath();
          ctx.moveTo(-Math.cos(a) * wheelW * 0.22, -Math.sin(a) * 1.15);
          ctx.lineTo(Math.cos(a) * wheelW * 0.22, Math.sin(a) * 1.15);
          ctx.stroke();
        }
        ctx.fillStyle = '#0b0c13';
        ctx.restore();
      });
    ctx.restore();
  }

  function drawFlag(ctx, cx, cy, s) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#1fa64a';
    ctx.fillRect(-s / 2, -s * 0.55, s, s * 0.37);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-s / 2, -s * 0.18, s, s * 0.36);
    ctx.fillStyle = '#d81e1e';
    ctx.fillRect(-s / 2, s * 0.18, s, s * 0.37);
    ctx.strokeStyle = 'rgba(0,0,0,.42)';
    ctx.lineWidth = 0.5;
    ctx.strokeRect(-s / 2, -s * 0.55, s, s * 1.10);
    ctx.restore();
  }

  /* ---------------- body generator ---------------- */
  function drawBody(ctx, m, color, opts) {
    const L = 48 * m.L, W = 23 * m.W;
    const hl = L / 2, hw = W / 2;
    const steer = opts.steer || 0;
    const brake = opts.brake;
    const glow = opts.glow || 0;

    const frontX = hl;
    const number = (m.id * 7 + 3) % 99 + 1;      // stable race number per model
    const rearX = -hl;
    const frontW = hw * (m.front != null ? m.front : 0.8);
    const rearW = hw * (m.rear != null ? m.rear : 0.92);
    const shoulderX = hl * 0.34;

    // ---------- shadow
    ctx.save();
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(1.6, 3.4, hl * 0.98, hw * 1.08, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // ---------- wheels
    drawWheels(ctx, hl * m.wheelX, hw - 0.5, 8 * (m.wheelW || 1), steer, opts.spin || 0);

    // ---------- body: straight flanks, flat tail, tapered nose
    const noseTaper = Math.min(hl * 0.34, frontW * 1.15);
    ctx.beginPath();
    ctx.moveTo(rearX + 2.2, -rearW);
    ctx.lineTo(shoulderX, -hw);                                   // left flank (straight)
    ctx.quadraticCurveTo(frontX - noseTaper * 0.55, -hw * 0.99,
      frontX - noseTaper, -frontW);                               // taper into the nose
    ctx.quadraticCurveTo(frontX - 1.2, -frontW * 0.86, frontX, -frontW * 0.42);
    ctx.quadraticCurveTo(frontX + 0.8, 0, frontX, frontW * 0.42);  // nose cap
    ctx.quadraticCurveTo(frontX - 1.2, frontW * 0.86, frontX - noseTaper, frontW);
    ctx.quadraticCurveTo(frontX - noseTaper * 0.55, hw * 0.99,
      shoulderX, hw);                                             // right flank (straight)
    ctx.lineTo(rearX + 2.2, rearW);
    ctx.quadraticCurveTo(rearX, rearW, rearX, rearW * 0.72);      // rear-right corner
    ctx.lineTo(rearX, -rearW * 0.72);                             // flat tail
    ctx.quadraticCurveTo(rearX, -rearW, rearX + 2.2, -rearW);
    ctx.closePath();

    const g = ctx.createLinearGradient(0, -hw, 0, hw);
    g.addColorStop(0.00, shade(color, 58));
    g.addColorStop(0.22, shade(color, 20));
    g.addColorStop(0.52, color);
    g.addColorStop(0.82, shade(color, -40));
    g.addColorStop(1.00, shade(color, -70));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(0,0,0,.55)';
    ctx.stroke();

    // ---------- bonnet shut-lines
    ctx.strokeStyle = 'rgba(0,0,0,.20)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(hl * 0.30, -hw * 0.74);
    ctx.lineTo(hl * 0.86, -frontW * 0.68);
    ctx.moveTo(hl * 0.30, hw * 0.74);
    ctx.lineTo(hl * 0.86, frontW * 0.68);
    ctx.stroke();

    // ---------- pickup bed
    if (m.bed) {
      const bx0 = rearX + 2.0, bx1 = -hl * 0.06;
      ctx.fillStyle = 'rgba(18,20,28,.94)';
      roundRect(ctx, bx0, -rearW * 0.90, bx1 - bx0, rearW * 1.80, 2.0);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.09)';
      ctx.lineWidth = 0.8;
      for (let i = 1; i < 4; i++) {
        const x = bx0 + (bx1 - bx0) * (i / 4);
        ctx.beginPath();
        ctx.moveTo(x, -rearW * 0.88);
        ctx.lineTo(x, rearW * 0.88);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(130,137,154,.9)';
      ctx.fillRect(bx0, -rearW * 0.98, bx1 - bx0, 1.8);
      ctx.fillRect(bx0, rearW * 0.98 - 1.8, bx1 - bx0, 1.8);
    }

    // ---------- cabin: compact greenhouse (windscreen → roof → rear window)
    const c0 = m.cabin[0] * hl;                 // windscreen base
    const c1 = c0 + m.cabin[1] * hl;            // rear window end
    const gw = hw * 0.74;

    // glass shell
    ctx.beginPath();
    ctx.moveTo(c0 + 2.2, -gw * 0.94);
    ctx.lineTo(c1 - 1.2, -gw * 0.80);
    ctx.quadraticCurveTo(c1 + 2.6, 0, c1 - 1.2, gw * 0.80);
    ctx.lineTo(c0 + 2.2, gw * 0.94);
    ctx.quadraticCurveTo(c0 - 2.6, 0, c0 + 2.2, -gw * 0.94);
    ctx.closePath();
    const gg = ctx.createLinearGradient(c0, -gw, c1, gw);
    gg.addColorStop(0.00, 'rgba(10,16,30,.97)');
    gg.addColorStop(0.34, 'rgba(64,106,152,.95)');
    gg.addColorStop(0.60, 'rgba(112,158,196,.92)');
    gg.addColorStop(1.00, 'rgba(10,17,32,.97)');
    ctx.fillStyle = gg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(190,214,244,.34)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // painted roof panel (middle third) → windows stay visible front & back
    const rx0 = c0 + (c1 - c0) * 0.34;
    const rx1 = c1 - (c1 - c0) * 0.16;
    ctx.beginPath();
    ctx.moveTo(rx0, -gw * 0.90);
    ctx.lineTo(rx1, -gw * 0.86);
    ctx.lineTo(rx1, gw * 0.86);
    ctx.lineTo(rx0, gw * 0.90);
    ctx.closePath();
    const rg = ctx.createLinearGradient(0, -gw, 0, gw);
    rg.addColorStop(0, shade(color, 34));
    rg.addColorStop(0.5, shade(color, -6));
    rg.addColorStop(1, shade(color, -46));
    ctx.fillStyle = rg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.35)';
    ctx.lineWidth = 0.7;
    ctx.stroke();

    // roof highlight + B-pillar line
    ctx.strokeStyle = 'rgba(255,255,255,.20)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(rx0 + 1.2, -gw * 0.70);
    ctx.lineTo(rx1 - 0.6, -gw * 0.66);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,.28)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo((rx0 + rx1) / 2, -gw * 0.88);
    ctx.lineTo((rx0 + rx1) / 2, gw * 0.88);
    ctx.stroke();

    // windscreen reflection
    ctx.save();
    ctx.globalAlpha = 0.42;
    ctx.strokeStyle = 'rgba(255,255,255,.7)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(c0 + (rx0 - c0) * 0.58, -gw * 0.42);
    ctx.lineTo(c0 + (rx0 - c0) * 0.34, gw * 0.34);
    ctx.stroke();
    ctx.restore();

    // ---------- Iranian flag decal on the roof
    if (m.flag) drawFlag(ctx, (rx0 + rx1) / 2, 0, 9.5);

    // ---------- racing stripes (international)
    if (m.stripe) {
      ctx.fillStyle = 'rgba(255,255,255,.34)';
      ctx.fillRect(rx1 + 1.5, -1.4, hl - rx1 - 5.5, 2.8);
      ctx.fillRect(rearX + 3.5, -1.4, (rx0 - 1.5) - (rearX + 3.5), 2.8);
    }

    // ---------- bumpers / trim
    if (m.chrome) {
      ctx.strokeStyle = 'rgba(238,242,255,.55)';
      ctx.lineWidth = 1.0;
      roundRect(ctx, rearX + 1.6, -rearW * 0.965, hl * 2 - 3.2, rearW * 1.93, rearW * 0.35);
      ctx.stroke();
      ctx.fillStyle = 'rgba(232,238,250,.95)';   // chrome bumpers
      roundRect(ctx, frontX - 4.0, -frontW * 0.95, 4.0, frontW * 1.90, 1.2);
      ctx.fill();
      roundRect(ctx, rearX + 0.2, -rearW * 0.95, 4.0, rearW * 1.90, 1.2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(26,30,42,.88)';      // dark plastic bumpers
      roundRect(ctx, frontX - 2.6, -frontW * 0.94, 2.8, frontW * 1.88, 1.1);
      ctx.fill();
      roundRect(ctx, rearX + 0.1, -rearW * 0.94, 2.8, rearW * 1.88, 1.1);
      ctx.fill();
    }

    // ---------- grille
    ctx.fillStyle = 'rgba(18,22,32,.95)';
    roundRect(ctx, frontX - 8.6, -frontW * 0.40, 4.8, frontW * 0.80, 1.2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.20)';
    ctx.lineWidth = 0.6;
    for (let i = 1; i < 4; i++) {
      const y = -frontW * 0.40 + (frontW * 0.80) * (i / 4);
      ctx.beginPath();
      ctx.moveTo(frontX - 8.6, y);
      ctx.lineTo(frontX - 3.8, y);
      ctx.stroke();
    }

    // ---------- racing number roundel on the bonnet
    const rndY = 0;
    ctx.save();
    ctx.beginPath();
    ctx.arc(hl * 0.52, rndY, hw * 0.40, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(248,250,255,.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.35)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = '#12161f';
    ctx.font = 'bold 7.4px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(number), hl * 0.52, rndY + 0.4);
    ctx.restore();

    // ---------- door livery stripe
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#000';
    ctx.fillRect(-hl * 0.20, -hw * 0.98, hl * 0.34, 1.6);
    ctx.fillRect(-hl * 0.20, hw * 0.98 - 1.6, hl * 0.34, 1.6);
    ctx.restore();

    // ---------- wing mirrors
    ctx.fillStyle = shade(color, -16);
    roundRect(ctx, c0 + 1.2, -hw * 1.02, 3.0, 2.0, 0.8);
    ctx.fill();
    roundRect(ctx, c0 + 1.2, hw * 1.02 - 2.0, 3.0, 2.0, 0.8);
    ctx.fill();

    // ---------- rally roof lights
    if (m.roofLight) {
      ctx.fillStyle = 'rgba(255,250,220,.92)';
      roundRect(ctx, (rx0 + rx1) / 2 - 3.5, -gw * 0.62, 7, 2.0, 0.9);
      ctx.fill();
      roundRect(ctx, (rx0 + rx1) / 2 - 3.5, gw * 0.62 - 2.0, 7, 2.0, 0.9);
      ctx.fill();
    }

    // ---------- rear wing / boot lip
    if (m.wing) {
      ctx.fillStyle = 'rgba(15,18,28,.95)';
      roundRect(ctx, rearX - 1.4, -rearW * 1.02, 5.0, rearW * 2.04, 1.5);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.15)';
      ctx.fillRect(rearX - 1.4, -rearW * 1.02, 5.0, 1.3);
    } else if (m.spoiler > 0.3) {
      ctx.fillStyle = 'rgba(24,27,38,.88)';
      roundRect(ctx, rearX + 0.4, -rearW * (0.68 + m.spoiler * 0.28), 3.0, rearW * (1.36 + m.spoiler * 0.56), 1.1);
      ctx.fill();
    }

    // ---------- lamps
    const kind = m.lamps || 'round';
    ctx.save();
    if (kind === 'round') {
      ctx.fillStyle = '#fff8d2';
      ctx.shadowColor = 'rgba(255,246,200,.95)';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(frontX - 3.0, -frontW * 0.68, 2.5, 0, 7);
      ctx.arc(frontX - 3.0, frontW * 0.68, 2.5, 0, 7);
      ctx.fill();
    } else if (kind === 'wrap') {
      ctx.fillStyle = '#fff4c6';
      ctx.shadowColor = 'rgba(255,244,190,.9)';
      ctx.shadowBlur = 7;
      roundRect(ctx, frontX - 7.0, -frontW * 0.92, 5.4, 4.0, 1.5);
      ctx.fill();
      roundRect(ctx, frontX - 7.0, frontW * 0.92 - 4.0, 5.4, 4.0, 1.5);
      ctx.fill();
    } else {
      ctx.fillStyle = '#eaf8ff';
      ctx.shadowColor = 'rgba(185,238,255,.98)';
      ctx.shadowBlur = 10;
      roundRect(ctx, frontX - 7.6, -frontW * 0.94, 4.4, 3.6, 1.4);
      ctx.fill();
      roundRect(ctx, frontX - 7.6, frontW * 0.94 - 3.6, 4.4, 3.6, 1.4);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = brake ? '#ff2b2b' : '#8f2020';
    if (brake) { ctx.shadowColor = 'rgba(255,40,40,.95)'; ctx.shadowBlur = 11; }
    roundRect(ctx, rearX + 4.6, -rearW * 0.86, 3.2, 4.6, 1.3);
    ctx.fill();
    roundRect(ctx, rearX + 4.6, rearW * 0.86 - 4.6, 3.2, 4.6, 1.3);
    ctx.fill();
    ctx.restore();

    // ---------- number plate
    ctx.fillStyle = 'rgba(245,246,236,.82)';
    roundRect(ctx, rearX + 0.6, -2.1, 2.0, 4.2, 0.7);
    ctx.fill();

    // ---------- nitro flame
    if (glow > 0.02) {
      const fr = 14 + glow * 16;
      const fg = ctx.createRadialGradient(rearX - 4, 0, 1, rearX - 4, 0, fr);
      fg.addColorStop(0, 'rgba(180,240,255,.95)');
      fg.addColorStop(0.35, 'rgba(60,160,255,.62)');
      fg.addColorStop(1, 'rgba(40,110,255,0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.ellipse(rearX - 5 - glow * 6, 0, 8 + glow * 12, 5 + glow * 5, 0, 0, 7);
      ctx.fill();
    }
  }

  function draw(ctx, modelId, color, opts = {}) {
    const idx = ((parseInt(modelId, 10) || 0) % MODELS.length + MODELS.length) % MODELS.length;
    ctx.save();
    drawBody(ctx, MODELS[idx], color, opts);
    ctx.restore();
  }

  function drawIcon(canvas, modelId, color, scale = 1) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    const s = (Math.min(w, h) / 64) * scale;
    ctx.scale(s, s);
    draw(ctx, modelId, color, {});
    ctx.restore();
  }

  function byClass(cls) {
    return MODELS.filter(m => m.cls === cls);
  }

  return { MODELS, draw, drawIcon, byClass };
})();
