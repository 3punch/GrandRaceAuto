/* =========================================================
   Client game loop — local prediction, interpolation,
   HUD, input handling, race flow
   ========================================================= */
window.Game = (function () {
  const C = window.GR;
  const Phys = window.CarPhysics;
  const TrackKit = window.TrackKit;

  function freshSkill() {
    return {
      score: 0, best: 0, bestChain: 1, chain: 1, chainTimer: 0,
      driftTime: 0, driftPeak: 0, totalDrift: 0, tier: 1, crashLatch: false
    };
  }

  const G = {
    canvas: null, ctx: null, minimap: null,
    track: null,
    trackId: 'sunset',
    laps: 3,
    state: 'idle',          // idle | countdown | racing | finished
    myId: null,
    myCar: null,
    players: new Map(),     // id -> { id, name, color, carId, render:{x,y,angle}, lastSnap }
    lastSnapAt: 0,
    snapInterval: 50,
    raceTime: 0,
    countdown: 0,
    countdownShown: -1,
    paused: false,
    input: { up: false, down: false, left: false, right: false, handbrake: false, nitro: false },
    keys: {},
    running: false,
    lastFrame: 0,
    shakeT: 0,
    standings: [],
    myPlace: 1,
    myLap: 1,
    lastLapTime: null,
    sendAcc: 0,
    finishedShown: false,
    sound: true,
    boostAmt: 0,
    driftAmt: 0,
    accelSmokeT: 0,
    skill: freshSkill()
  };

  /* -------------------------------------------------------
     setup
     ------------------------------------------------------- */
  function detectQuality() {
    try {
      const saved = localStorage.getItem('gra.quality');
      if (saved) return saved;
    } catch (e) { }
    const small = Math.min(window.innerWidth, window.innerHeight) < 620;
    const cores = navigator.hardwareConcurrency || 4;
    if (small || cores <= 4) return 'medium';
    return 'high';
  }

  function init() {
    G.canvas = document.getElementById('game');
    G.ctx = G.canvas.getContext('2d');
    G.minimap = document.getElementById('minimap');
    resize();
    Render.setQuality(detectQuality());
    window.addEventListener('resize', resize);
    bindKeyboard();
  }

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = G.canvas.clientWidth || window.innerWidth;
    const h = G.canvas.clientHeight || window.innerHeight;
    G.canvas.width = Math.floor(w * dpr);
    G.canvas.height = Math.floor(h * dpr);
    G.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    G.w = w; G.h = h;
  }

  function loadTrack(trackId) {
    if (G.track && G.track.id === trackId) return G.track;
    G.trackId = trackId;
    G.track = TrackKit.buildTrack(C.TRACKS[trackId]);
    Render.setup(G.track);
    return G.track;
  }

  /* -------------------------------------------------------
     race flow
     ------------------------------------------------------- */
  function beginCountdown(data) {
    loadTrack(data.trackId);
    G.laps = data.laps;
    G.state = 'countdown';
    G.countdown = data.countdown != null ? data.countdown : 3.2;
    G.countdownShown = -1;
    G.raceTime = 0;
    G.finishedShown = false;
    G.paused = false;
    G.myCar = null;
    G.skill = freshSkill();
    const dp = UI.$('#drift-pop');
    if (dp) dp.classList.remove('show');
    UI.$('#overlay-results').classList.add('hidden');
    UI.$('#overlay-pause').classList.add('hidden');
    UI.show('game');
    UI.$('#countdown').classList.remove('hidden');
    document.body.classList.add('in-race');
    start();
    RaceAudio.resume();
  }

  function beginRacing(data) {
    G.state = 'racing';
    G.raceTime = 0;
    G.countdown = 0;
    UI.$('#countdown').classList.add('hidden');
    UI.bigMsg('<span style="color:#9dffcb">GO!</span>', 900);
    RaceAudio.countdownBeep(true);
  }

  function finishRace(data) {
    G.state = 'finished';
    RaceAudio.muteEngine();
    const list = data.standings || G.standings;
    showResults(list);
    document.body.classList.remove('in-race');
  }

  function showResults(list) {
    if (G.finishedShown) return;
    G.finishedShown = true;
    const box = UI.$('#results');
    box.innerHTML = '';
    list.forEach((r) => {
      const row = UI.el('div', 'res-row');
      row.innerHTML = `
        <span class="rp">${r.place}</span>
        <span class="rbar" style="background:${r.color || '#fff'}"></span>
        <span class="rn">${escapeHtml(r.name)}${r.id === G.myId ? ' <small style="color:#2de0ff">(تو)</small>' : ''}</span>
        <span class="rtime">${r.finished && r.finishTime != null ? UI.fmtTime(r.finishTime * 1000) : 'DNF'}</span>`;
      box.appendChild(row);
    });
    if (!list.length) box.innerHTML = '<li class="res-row">نتیجه‌ای نیست</li>';

    // ---- festival reward card: skill score → XP → driver level
    const st = G.skill;
    const me = list.find(r => r.id === G.myId);
    const placeBonus = me && me.finished ? Math.max(0, 500 - (me.place - 1) * 80) : 60;
    const xp = 120 + placeBonus + st.score;
    let lvl = null;
    try {
      if (window.App && App.addXp) lvl = App.addXp(xp);
    } catch (e) { }
    const sum = UI.$('#res-summary');
    if (sum) {
      sum.innerHTML = `
        <div class="rs-item"><small>امتیاز مهارت</small><b>${st.score.toLocaleString('en-US')}</b></div>
        <div class="rs-item"><small>بهترین دریفت</small><b>${st.best.toLocaleString('en-US')}</b></div>
        <div class="rs-item"><small>بیشترین زنجیره</small><b>x${st.bestChain}</b></div>
        <div class="rs-item xp"><small>XP مسابقه</small><b>+${xp.toLocaleString('en-US')}</b></div>
        ${lvl ? `<div class="rs-level${lvl.leveled ? ' up' : ''}">${lvl.leveled ? '⭐ LEVEL UP — ' : ''}سطح ${lvl.level} · ${lvl.xp} / ${lvl.need} XP<div class="rs-bar"><i style="width:${Math.min(100, (lvl.xp / lvl.need) * 100)}%"></i></div></div>` : ''}`;
    }
    UI.$('#overlay-results').classList.remove('hidden');
    UI.$('#countdown').classList.add('hidden');
    stop();
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[<>]/g, '');
  }

  /* -------------------------------------------------------
     network events
     ------------------------------------------------------- */
  function onRace(data) {
    if (!data) return;
    if (data.state === 'countdown') {
      beginCountdown(data);
    } else if (data.state === 'racing') {
      if (G.state !== 'racing') beginRacing(data);
    } else if (data.state === 'finished') {
      finishRace(data);
    } else if (data.state === 'lobby') {
      reset();
      UI.$('#overlay-results').classList.add('hidden');
      UI.$('#overlay-pause').classList.add('hidden');
      UI.$('#countdown').classList.add('hidden');
      document.body.classList.remove('in-race');
      stop();
      UI.show('lobby');
    }
  }

  function onSnapshot(snap) {
    G.lastSnapAt = performance.now();
    const now = performance.now();
    const prev = G.snapPrev || now - 50;
    G.snapInterval = Math.min(200, Math.max(30, now - prev));
    G.snapPrev = now;
    G.serverTime = snap.t;

    if (snap.st === 'countdown') {
      G.countdown = snap.cd;
    } else if (snap.st === 'racing' && G.state === 'countdown') {
      beginRacing({});
    }

    for (const c of snap.cars) {
      if (c.id === G.myId && !G.myCar && G.track) {
        // spawn local predictor exactly where the server put us
        const mc = Phys.newCar(G.track, 0, 0, c.c);
        mc.x = c.x; mc.y = c.y; mc.angle = c.a; mc.vx = c.vx || 0; mc.vy = c.vy || 0;
        mc.carId = c.k; mc.nitro = 1; mc.raceDist = 0;
        G.myCar = mc;
        G.camInit = false;
      }
      let p = G.players.get(c.id);
      if (!p) {
        p = {
          id: c.id, name: c.n, color: c.c, carId: c.k,
          render: { x: c.x, y: c.y, angle: c.a },
          auth: { x: c.x, y: c.y, angle: c.a, prev: { x: c.x, y: c.y, angle: c.a } }
        };
        G.players.set(c.id, p);
      }
      p.name = c.n; p.color = c.c; p.carId = c.k;
      p.auth.prev = { x: p.auth.x, y: p.auth.y, angle: p.auth.angle };
      p.auth.x = c.x; p.auth.y = c.y; p.auth.angle = c.a;
      p.lap = c.lp; p.place = c.pl; p.finished = !!c.fin;
      p.nitro = c.ni;
      p.boostTier = c.bt | 0;
      p.drift = c.dr;
      p.auth.vx = c.vx; p.auth.vy = c.vy;

      if (c.id === G.myId) {
        const mc = G.myCar;
        if (!mc) continue;
        const dist = Math.hypot(mc.x - c.x, mc.y - c.y);
        // hard resync if prediction drifted too far
        if (dist > 170) {
          mc.x = c.x; mc.y = c.y; mc.angle = c.a; mc.vx = c.vx; mc.vy = c.vy;
        } else {
          mc.x += (c.x - mc.x) * 0.12;
          mc.y += (c.y - mc.y) * 0.12;
          mc.angle += (((c.a - mc.angle + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI) * 0.12;
          mc.vx = c.vx; mc.vy = c.vy;
        }
        mc.nitro = c.ni;
        if (c.ll != null) G.lastLapTime = c.ll;
        if (G.lastMyDist != null) {
          G.myRaceDist = (G.myRaceDist || 0) + G.track.wrapDelta(mc.lastS - G.lastMyDist);
        }
        G.lastMyDist = mc.lastS;
        G.serverLap = c.lp - 1;
        mc.lap = c.lp - 1;
        mc.color = c.c;
        mc.place = c.pl;
        mc.finished = !!c.fin;
      }
    }
    // remove players that left
    for (const id of [...G.players.keys()]) {
      if (!snap.cars.find(c => c.id === id)) G.players.delete(id);
    }
    G.myPlace = snap.cars.find(c => c.id === G.myId)?.pl || 1;
    G.playerCount = snap.cars.length;

    // place order for HUD
    G.standings = snap.cars.slice().sort((a, b) => (a.pl || 99) - (b.pl || 99));
    updateHudStatic();
  }

  /* -------------------------------------------------------
     input
     ------------------------------------------------------- */
  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up', KeyZ: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left', KeyQ: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Space: 'nitro', ShiftLeft: 'handbrake', ShiftRight: 'handbrake',
    KeyN: 'nitro', KeyB: 'handbrake'
  };

  function bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (UI.screen !== 'game') return;
      if (e.code === 'Escape') { togglePause(); return; }
      const act = KEYMAP[e.code];
      if (act) {
        G.input[act] = true;
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => {
      const act = KEYMAP[e.code];
      if (act) { G.input[act] = false; e.preventDefault(); }
    });
    window.addEventListener('blur', () => {
      for (const k of Object.keys(G.input)) G.input[k] = false;
    });
  }

  function bindTouch() {
    const root = document.getElementById('touch-controls');
    if (!root) return;
    for (const btn of root.querySelectorAll('[data-act]')) {
      const act = btn.dataset.act;
      const on = (e) => { e.preventDefault(); G.input[act] = true; btn.classList.add('pressed'); };
      const off = (e) => { e.preventDefault(); G.input[act] = false; btn.classList.remove('pressed'); };
      btn.addEventListener('touchstart', on, { passive: false });
      btn.addEventListener('touchend', off, { passive: false });
      btn.addEventListener('touchcancel', off, { passive: false });
      btn.addEventListener('mousedown', on);
      btn.addEventListener('mouseup', off);
      btn.addEventListener('mouseleave', off);
    }
  }

  /* -------------------------------------------------------
     loop
     ------------------------------------------------------- */
  function start() {
    if (G.running) return;
    G.running = true;
    G.lastFrame = performance.now();
    requestAnimationFrame(frame);
  }

  function stop() {
    G.running = false;
    RaceAudio.muteEngine();
  }

  /* -------------------------------------------------------
     Skill chain (Horizon-style) — drift long, bank more,
     keep the chain alive between corners, crash and lose it.
     ------------------------------------------------------- */
  function driftPopup(html, chain) {
    const el = UI.$('#drift-pop');
    if (!el) return;
    el.innerHTML = `<span class="dp-main">${html}</span>` +
      (chain > 1 ? `<span class="dp-chain">x${chain}</span>` : '');
    el.classList.toggle('perfect', /PERFECT/.test(html));
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  function scoreDrift(mc, sp) {
    const st = G.skill;
    const t = st.driftTime;
    st.driftTime = 0;
    if (t < 0.55) { st.driftPeak = 0; return; }
    const quality = Math.min(1, st.driftPeak / 260);
    let pts = Math.round((55 + sp * 0.30) * t * (0.8 + quality * 0.9));
    const perfect = t > 1.35 && quality > 0.3;
    if (perfect) pts = Math.round(pts * 1.6);
    st.chain = Math.min(9, st.chain + 1);
    st.chainTimer = 4.5;
    st.bestChain = Math.max(st.bestChain, st.chain);
    const gain = pts * st.chain;
    st.score += gain;
    st.best = Math.max(st.best, gain);
    st.totalDrift += t;
    st.driftPeak = 0;
    driftPopup(`${perfect ? 'PERFECT DRIFT' : 'DRIFT'} <b>+${gain.toLocaleString('en-US')}</b>`, st.chain);
    RaceAudio.blip(perfect ? 780 : 540, 0.09, 'triangle', 0.1);
  }

  function frame(now) {
    if (!G.running) return;
    let dt = (now - G.lastFrame) / 1000;
    G.lastFrame = now;
    if (dt > 0.1) dt = 0.1;
    update(dt);
    render(dt);
    requestAnimationFrame(frame);
  }

  function update(dt) {
    if (G.state === 'countdown') {
      G.countdown = Math.max(0, G.countdown - dt);
      const num = Math.ceil(G.countdown - 0.2);
      if (num !== G.countdownShown && num >= 0) {
        G.countdownShown = num;
        const label = num <= 0 ? 'GO' : String(num);
        UI.$('#countdown-num').textContent = label;
        UI.$('#countdown-num').style.animation = 'none';
        void UI.$('#countdown-num').offsetWidth;
        UI.$('#countdown-num').style.animation = '';
        if (num > 0) RaceAudio.countdownBeep(false);
      }
      if (G.countdown <= 0.05 && G.countdownShown !== 0) {
        G.countdownShown = 0;
        UI.$('#countdown-num').textContent = 'GO';
        RaceAudio.countdownBeep(true);
      }
    }

    if (G.state === 'racing' && !G.paused) {
      G.raceTime += dt;
      // ---- wheel spin (visual)
      if (G.myCar) {
        const spd = Math.hypot(G.myCar.vx, G.myCar.vy);
        G.wheelSpin = (G.wheelSpin || 0) + spd * dt * 0.09;
      }
      // ---- local prediction
      if (G.myCar && G.track) {
        const steps = Math.min(4, Math.max(1, Math.round(dt / (1 / 30))));
        const sdt = dt / steps;
        for (let i = 0; i < steps; i++) {
          Phys.stepCar(G.myCar, G.input, G.track, sdt);
        }
        // steer visual
        G.myCar.steerVis = G.myCar.steer;
      }
      // ---- send input (only when changed, at 30hz)
      G.sendAcc += dt;
      if (G.sendAcc > 1 / 30) {
        G.sendAcc = 0;
        Net.send('input', {
          u: G.input.up ? 1 : 0, d: G.input.down ? 1 : 0,
          l: G.input.left ? 1 : 0, r: G.input.right ? 1 : 0,
          h: G.input.handbrake ? 1 : 0, n: G.input.nitro ? 1 : 0
        });
      }
      // ---- effects + skill chain
      if (G.myCar) {
        const mc = G.myCar;
        const st = G.skill;
        const sp = Math.hypot(mc.vx, mc.vy);
        const vLat = Math.abs(-mc.vx * Math.sin(mc.angle) + mc.vy * Math.cos(mc.angle));
        const boosting = G.input.nitro && (mc.nitro || 0) > 0.03 && sp > 60;
        G.boostAmt += ((boosting ? 1 : 0) - G.boostAmt) * Math.min(1, dt * 8);

        // drift scoring: hold a slide, bank it when the car straightens out
        if (vLat > 68 && sp > 165 && mc.bump < 0.2) {
          st.driftTime += dt;
          st.driftPeak = Math.max(st.driftPeak, vLat);
        } else if (st.driftTime > 0) {
          scoreDrift(mc, sp);
        }

        // chain upkeep / wall crashes break the combo
        if (mc.bump > 0.2) {
          if (!st.crashLatch) {
            st.crashLatch = true;
            if (st.chain > 1) {
              st.chain = 1;
              st.chainTimer = 0;
              driftPopup('CHAIN LOST', 0);
            }
          }
        } else if (mc.bump < 0.04) {
          st.crashLatch = false;
        }
        if (st.chainTimer > 0) {
          st.chainTimer = Math.max(0, st.chainTimer - dt);
          if (st.chainTimer === 0 && st.chain > 1) st.chain = 1;
        }
        st.tier = mc.boostTier || 0;
        if ((mc.boostTier || 0) > 0 && G.lastBoostTier !== mc.boostTier) RaceAudio.nitroBlast();
        G.lastBoostTier = mc.boostTier || 0;

        const drifting = mc.drift || 0;
        const pr = G.track.project(mc.x, mc.y);
        const offroad = pr.dist > G.track.halfWidth - 6;
        Render.spawnParticles(mc, dt, boosting, drifting, mc.color, {
          offroad, tier: mc.boostTier || 1, slide: vLat
        });
        RaceAudio.setEngine(Math.min(1, sp / 780), G.input.up ? 1 : 0, boosting);
        RaceAudio.setSkid(Math.min(1, drifting * 0.45));
      }
    } else if (G.state !== 'racing') {
      RaceAudio.setSkid(0);
    }
    Render.updateParticles(dt);
  }

  function render(dt) {
    if (!G.track || !G.ctx) return;

    // --- build render list
    const cars = [];
    for (const p of G.players.values()) {
      if (p.id === G.myId && G.myCar) {
        const mc = G.myCar;
        cars.push({
          id: 'me', key: p.id, x: mc.x, y: mc.y, angle: mc.angle,
          c: p.color, k: p.carId, n: p.name,
          steer: mc.steer, brake: G.input.down,
          glow: G.boostAmt, drift: mc.drift, isMe: true,
          spin: G.wheelSpin || 0, vx: mc.vx, vy: mc.vy,
          boostTier: mc.boostTier || 0, boostPunch: mc.boostPunch || 0
        });
      } else {
        const a = p.auth;
        // interpolate between last two snapshots
        const t = Math.min(1, (performance.now() - G.lastSnapAt) / Math.max(30, G.snapInterval));
        const x = a.prev.x + (a.x - a.prev.x) * t;
        const y = a.prev.y + (a.y - a.prev.y) * t;
        let d = ((a.angle - a.prev.angle + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
        const angle = a.prev.angle + d * t;
        p.render = { x, y, angle };
        cars.push({
          id: p.id, key: p.id, x, y, angle,
          c: p.color, k: p.carId, n: p.name,
          steer: 0, brake: false, glow: p.boostTier ? 0.85 : 0, drift: p.drift || 0,
          boostTier: p.boostTier || 0
        });
        void sp;
      }
    }

    const myView = cars.find(c => c.id === 'me') || null;
    if (myView && !G.camInit && Render.state.camera) {
      Render.state.camera.x = myView.x;
      Render.state.camera.y = myView.y;
      G.camInit = true;
    }
    Render.draw(G.ctx, G.w, G.h, {
      myCar: myView,
      cars: cars.map(c => ({ ...c, id: c.key })),
      boosting: G.boostAmt > 0.4,
      boostTier: (myView && myView.boostTier) || (G.myCar && G.myCar.boostTier) || 0,
      raceTime: G.raceTime,
      state: G.state
    }, dt);

    // minimap
    if (G.minimap) {
      Render.drawMinimap(G.minimap, G.track, cars.map(c => ({
        id: c.key, x: c.x, y: c.y, c: c.c, angle: c.angle
      })), G.myId);
    }

    // HUD
    updateHud();
  }

  /* -------------------------------------------------------
     HUD
     ------------------------------------------------------- */
  let lastPosSig = '';
  function updateHudStatic() {
    const sig = G.standings.map(s => s.id + s.pl).join(',');
    if (sig === lastPosSig) return;
    lastPosSig = sig;
    const box = UI.$('#pos-list');
    if (!box) return;
    box.innerHTML = G.standings.map(s => `
      <div class="pos-row ${s.id === G.myId ? 'me' : ''}">
        <span class="pl">${s.pl}</span>
        <span class="b" style="background:${s.c}"></span>
        <span class="nm">${escapeHtml(s.n)}</span>
      </div>`).join('');
  }

  let hudAcc = 0;
  function updateHud() {
    const mc = G.myCar;
    if (!mc) return;
    const sp = Math.hypot(mc.vx, mc.vy);
    const kmh = Math.round(sp * 0.26);

    UI.els['hud-speed'].textContent = kmh;
    const arc = (UI.els['arc-fg']);
    if (arc) {
      const frac = Math.min(1, sp / 900);
      const len = 386 * frac;
      arc.style.strokeDasharray = `${len} 515`;
      arc.style.stroke = sp > 700 ? '#ff8a3d' : '#2de0ff';
    }
    UI.els['hud-gear'].textContent = mc.vx * Math.cos(mc.angle) + mc.vy * Math.sin(mc.angle) < -15
      ? 'R' : (sp < 12 ? 'N' : String(1 + Math.min(5, Math.floor(sp / 150))));

    UI.els['hud-place'].textContent = G.myPlace || 1;
    UI.els['hud-place-suffix'].textContent = UI.ordinal(G.myPlace || 1);
    UI.els['hud-total'].textContent = Math.max(1, G.standings.length);
    let lapDone = Math.max(0, Math.floor((G.myRaceDist || 0) / G.track.total));
    if (G.state === 'racing' && G.serverLap != null) lapDone = Math.max(lapDone, Math.min(G.laps - 1, G.serverLap));
    const lap = Math.max(1, Math.min(G.laps, lapDone + 1));
    UI.els['hud-lap'].textContent = `${lap}/${G.laps}`;
    UI.els['hud-time'].textContent = UI.fmtTime(G.raceTime * 1000);
    if (G.lastLapTime != null) UI.els['hud-lastlap'].textContent = UI.fmtTime(G.lastLapTime * 1000);

    const nitro = mc.nitro != null ? mc.nitro : 1;
    const tier = mc.boostTier || (nitro >= 0.92 ? 3 : nitro >= 0.55 ? 2 : 1);
    const nf = UI.els['nitro-fill'];
    if (nf) {
      nf.style.height = `${Math.round(nitro * 100)}%`;
      nf.className = 'nitro-fill tier' + tier;
    }
    const chip = UI.els['boost-tier'];
    if (chip) {
      chip.className = 'boost-chip tier' + tier;
      chip.textContent = 'BOOST ' + ['I', 'II', 'III'][tier - 1];
    }

    const st = G.skill;
    if (UI.els['skill-score']) UI.els['skill-score'].textContent = st.score.toLocaleString('en-US');
    if (UI.els['skill-chain']) {
      UI.els['skill-chain'].textContent = 'x' + st.chain;
      UI.els['skill-chain'].classList.toggle('hot', st.chain > 1);
    }

    hudAcc++;
    if (hudAcc % 6 === 0 && G.track) {
      // pips = laps
      const pips = UI.els['pips'];
      const done = Math.max(0, Math.min(G.laps, mc.lap | 0));
      if (pips && pips.children.length !== G.laps) {
        pips.innerHTML = '';
        for (let i = 0; i < G.laps; i++) pips.appendChild(UI.el('span', 'pip'));
      }
      if (pips) {
        [...pips.children].forEach((p, i) => p.classList.toggle('done', i < done));
      }
    }
  }

  /* -------------------------------------------------------
     pause / quit
     ------------------------------------------------------- */
  function togglePause() {
    if (G.state !== 'racing' && G.state !== 'countdown') return;
    G.paused = !G.paused;
    UI.$('#overlay-pause').classList.toggle('hidden', !G.paused);
    if (G.paused) {
      for (const k of Object.keys(G.input)) G.input[k] = false;
      RaceAudio.muteEngine();
      Net.send('input', { u: 0, d: 0, l: 0, r: 0, h: 0, n: 0 });
    }
  }

  function quit() {
    stop();
    G.state = 'idle';
    G.paused = false;
    UI.$('#overlay-pause').classList.add('hidden');
    UI.$('#overlay-results').classList.add('hidden');
    document.body.classList.remove('in-race');
    for (const k of Object.keys(G.input)) G.input[k] = false;
    RaceAudio.muteEngine();
    Net.send('input', { u: 0, d: 0, l: 0, r: 0, h: 0, n: 0 });
    Net.send('room:leaveRace');
    UI.show('lobby');
  }

  function reset() {
    G.track = null;
    G.myCar = null;
    G.players.clear();
    G.auth.clear();
    G.standings = [];
    G.myRaceDist = 0;
    G.lastMyDist = null;
    G.serverLap = null;
    G.camInit = false;
    G.lastLapTime = null;
    lastPosSig = '';
    UI.els['hud-lastlap'] && (UI.els['hud-lastlap'].textContent = '--');
    G.state = 'idle';
  }

  function setQuality(level) {
    try { localStorage.setItem('gra.quality', level); } catch (e) { }
    Render.setQuality(level);
    return Render.quality;
  }

  function cycleQuality() {
    const order = ['high', 'medium', 'low'];
    const next = order[(order.indexOf(Render.quality) + 1) % order.length];
    return setQuality(next);
  }

  return {
    init, bindTouch, loadTrack, start, stop, onRace, onSnapshot,
    setQuality, cycleQuality,
    togglePause, quit, reset, showResults,
    get myId() { return G.myId; },
    set myId(v) { G.myId = v; if (G.myCar) G.myCar.id = v; },
    G
  };
})();
