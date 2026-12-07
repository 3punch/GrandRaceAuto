/* =========================================================
   Car sprites — procedurally drawn top-down cars
   (canvas, drawn with nose pointing +X, centered on 0,0)
   ========================================================= */
window.CarSprites = (function () {

  const MODELS = [
    { id: 0, name: 'GT',   L: 1.00, W: 1.00, taper: 0.60, roof: 0.46, spoiler: 0.9,  wheel: 1.00, stripe: true  },
    { id: 1, name: 'F1',   L: 1.08, W: 0.86, taper: 0.38, roof: 0.36, spoiler: 1.0,  wheel: 1.15, stripe: true  },
    { id: 2, name: 'Rally',L: 0.98, W: 1.10, taper: 0.78, roof: 0.52, spoiler: 0.7,  wheel: 1.05, stripe: false },
    { id: 3, name: 'Muscle',L:1.04, W: 1.08, taper: 0.72, roof: 0.50, spoiler: 0.75, wheel: 1.05, stripe: true  },
    { id: 4, name: 'Hyper',L: 1.06, W: 0.96, taper: 0.48, roof: 0.40, spoiler: 1.0,  wheel: 1.10, stripe: true  },
    { id: 5, name: 'Truck',L: 1.02, W: 1.16, taper: 0.88, roof: 0.56, spoiler: 0.5,  wheel: 1.10, stripe: false },
    { id: 6, name: 'Classic',L:0.96,W: 1.00, taper: 0.70, roof: 0.48, spoiler: 0.55, wheel: 1.00, stripe: false },
    { id: 7, name: 'Neon', L: 1.02, W: 0.98, taper: 0.55, roof: 0.44, spoiler: 0.95, wheel: 1.05, stripe: true  }
  ];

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
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    r = Math.max(0, Math.min(255, Math.round(r + amt)));
    g = Math.max(0, Math.min(255, Math.round(g + amt)));
    b = Math.max(0, Math.min(255, Math.round(b + amt)));
    return `rgb(${r},${g},${b})`;
  }

  /**
   * Draw a car.
   * size: total length of body in px (width derived from model)
   */
  function draw(ctx, modelId, color, opts = {}) {
    const m = MODELS[modelId % MODELS.length] || MODELS[0];
    const L = 48 * m.L, W = 22 * m.W;
    const hl = L / 2, hw = W / 2;
    const steer = opts.steer || 0;
    const brake = opts.brake;
    const glow = opts.glow || 0;

    ctx.save();

    // ---- shadow
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(1.5, 3, hl * 0.98, hw * 1.12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // ---- wheels
    const wheelW = 8 * m.wheel, wheelH = 4.6 * m.wheel;
    const wheelX = hl * 0.56, wheelY = hw - 0.5;
    ctx.fillStyle = '#0a0b12';
    [[wheelX, -wheelY, steer], [wheelX, wheelY, steer], [-wheelX, -wheelY, 0], [-wheelX, wheelY, 0]]
      .forEach(([x, y, rot]) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot * 0.42);
        roundRect(ctx, -wheelW / 2, -wheelH / 2, wheelW, wheelH, 1.6);
        ctx.fill();
        ctx.restore();
      });

    // ---- body shape
    const nose = hl * m.taper;
    ctx.beginPath();
    ctx.moveTo(-hl, -hw * 0.82);
    ctx.quadraticCurveTo(-hl * 0.9, -hw, -hl * 0.62, -hw);
    ctx.lineTo(hl * 0.4, -hw);
    ctx.quadraticCurveTo(nose * 0.94, -hw * 0.94, hl, -hw * 0.36);
    ctx.quadraticCurveTo(hl * 1.01, 0, hl, hw * 0.36);
    ctx.quadraticCurveTo(nose * 0.94, hw * 0.94, hl * 0.4, hw);
    ctx.lineTo(-hl * 0.62, hw);
    ctx.quadraticCurveTo(-hl * 0.9, hw, -hl, hw * 0.82);
    ctx.quadraticCurveTo(-hl * 1.015, 0, -hl, -hw * 0.82);
    ctx.closePath();

    const g = ctx.createLinearGradient(0, -hw, 0, hw);
    g.addColorStop(0, shade(color, 52));
    g.addColorStop(0.42, color);
    g.addColorStop(0.8, shade(color, -34));
    g.addColorStop(1, shade(color, -62));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = 'rgba(0,0,0,.45)';
    ctx.stroke();

    // ---- stripe along the middle
    if (m.stripe) {
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.fillRect(-hl * 0.5, -1.4, hl * 1.25, 2.8);
      ctx.fillStyle = 'rgba(0,0,0,.18)';
      ctx.fillRect(-hl * 0.5, -1.4, hl * 1.25, 0.7);
    }

    // ---- cabin / windshield
    const roofX = -hl * 0.1, roofW = hl * m.roof;
    ctx.beginPath();
    ctx.moveTo(roofX - roofW * 0.5, -hw * 0.74);
    ctx.lineTo(roofX + roofW * 0.5, -hw * 0.62);
    ctx.quadraticCurveTo(roofX + roofW * 0.62, 0, roofX + roofW * 0.5, hw * 0.62);
    ctx.lineTo(roofX - roofW * 0.5, hw * 0.74);
    ctx.quadraticCurveTo(roofX - roofW * 0.62, 0, roofX - roofW * 0.5, -hw * 0.74);
    ctx.closePath();
    const gg = ctx.createLinearGradient(roofX - roofW * 0.5, 0, roofX + roofW * 0.6, 0);
    gg.addColorStop(0, 'rgba(12,18,34,.92)');
    gg.addColorStop(0.45, 'rgba(70,110,160,.85)');
    gg.addColorStop(1, 'rgba(20,30,52,.95)');
    ctx.fillStyle = gg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.16)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // ---- headlights
    ctx.fillStyle = '#fff6c9';
    ctx.shadowColor = 'rgba(255,244,190,.9)';
    ctx.shadowBlur = 7;
    ctx.beginPath();
    ctx.ellipse(hl * 0.93, -hw * 0.52, 2.1, 2.9, 0, 0, 7);
    ctx.ellipse(hl * 0.93, hw * 0.52, 2.1, 2.9, 0, 0, 7);
    ctx.fill();
    ctx.shadowBlur = 0;

    // ---- tail lights
    ctx.fillStyle = brake ? '#ff2b2b' : '#8e2020';
    if (brake) { ctx.shadowColor = 'rgba(255,40,40,.9)'; ctx.shadowBlur = 10; }
    ctx.beginPath();
    ctx.ellipse(-hl * 0.96, -hw * 0.6, 1.7, 2.4, 0, 0, 7);
    ctx.ellipse(-hl * 0.96, hw * 0.6, 1.7, 2.4, 0, 0, 7);
    ctx.fill();
    ctx.shadowBlur = 0;

    // ---- spoiler
    if (m.spoiler > 0.5) {
      ctx.fillStyle = 'rgba(15,18,30,.9)';
      roundRect(ctx, -hl - 1.5, -hw * 0.86, 4.2, hw * 1.72, 1.4);
      ctx.fill();
    }

    // ---- nitro glow at the back
    if (glow > 0.02) {
      const gg2 = ctx.createRadialGradient(-hl - 4, 0, 1, -hl - 4, 0, 15 + glow * 16);
      gg2.addColorStop(0, 'rgba(170,235,255,.95)');
      gg2.addColorStop(0.35, 'rgba(60,160,255,.65)');
      gg2.addColorStop(1, 'rgba(40,110,255,0)');
      ctx.fillStyle = gg2;
      ctx.beginPath();
      ctx.ellipse(-hl - 6 - glow * 6, 0, 9 + glow * 12, 5 + glow * 5, 0, 0, 7);
      ctx.fill();
    }

    ctx.restore();
  }

  /** small preview icon */
  function drawIcon(canvas, modelId, color, scale = 1) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    const s = (Math.min(w, h) / 60) * scale;
    ctx.scale(s, s);
    draw(ctx, modelId, color, {});
    ctx.restore();
  }

  return { MODELS, draw, drawIcon };
})();
