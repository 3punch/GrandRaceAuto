/* =========================================================
   Audio — tiny WebAudio engine (no assets needed)
   engine hum, skid, nitro, impacts, UI blips, countdown
   ========================================================= */
window.RaceAudio = (function () {
  let ctx = null;
  let master = null;
  let enabled = true;
  let started = false;

  const nodes = {};

  function init() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.0;
    master.connect(ctx.destination);

    // ---- engine: two saw oscillators + lowpass
    const eng = ctx.createGain();
    eng.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    lp.Q.value = 1.2;
    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.value = 60;
    const o2 = ctx.createOscillator();
    o2.type = 'square';
    o2.frequency.value = 60.5;
    const o2g = ctx.createGain();
    o2g.gain.value = 0.35;
    o1.connect(lp);
    o2.connect(o2g).connect(lp);
    lp.connect(eng).connect(master);
    o1.start();
    o2.start();

    // ---- skid noise
    const sk = ctx.createBufferSource();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    sk.buffer = buf;
    sk.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1700;
    bp.Q.value = 1.6;
    const skg = ctx.createGain();
    skg.gain.value = 0;
    sk.connect(bp).connect(skg).connect(master);
    sk.start();

    Object.assign(nodes, { eng, lp, o1, o2, skg, bp });
    return ctx;
  }

  function resume() {
    init();
    if (ctx && ctx.state === 'suspended') ctx.resume();
    started = true;
    if (master) master.gain.setTargetAtTime(enabled ? 0.9 : 0, ctx.currentTime, 0.1);
  }

  function setEngine(speed01, throttle, boosting) {
    if (!ctx || !started) return;
    const f = 42 + speed01 * 150 + (boosting ? 28 : 0);
    nodes.o1.frequency.setTargetAtTime(f, ctx.currentTime, 0.06);
    nodes.o2.frequency.setTargetAtTime(f * 1.005, ctx.currentTime, 0.06);
    nodes.lp.frequency.setTargetAtTime(420 + speed01 * 2400 + throttle * 700, ctx.currentTime, 0.08);
    nodes.eng.gain.setTargetAtTime(enabled ? (0.05 + throttle * 0.075 + speed01 * 0.03) : 0, ctx.currentTime, 0.08);
  }

  function setSkid(amount) {
    if (!ctx || !started) return;
    nodes.skg.gain.setTargetAtTime(enabled ? Math.min(0.16, amount * 0.2) : 0, ctx.currentTime, 0.05);
    nodes.bp.frequency.setTargetAtTime(1400 + amount * 900, ctx.currentTime, 0.1);
  }

  function blip(freq = 520, dur = 0.09, type = 'sine', vol = 0.14) {
    if (!ctx || !enabled) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.linearRampToValueAtTime(vol, ctx.currentTime + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    o.connect(g).connect(master);
    o.start();
    o.stop(ctx.currentTime + dur + 0.02);
  }

  function noiseHit(vol = 0.3, dur = 0.22, freq = 260) {
    if (!ctx || !enabled) return;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = freq * 3;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(lp).connect(g).connect(master);
    src.start();
  }

  function nitroBlast() {
    if (!ctx || !enabled) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(120, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.35);
    g.gain.setValueAtTime(0.16, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    o.connect(g).connect(master);
    o.start();
    o.stop(ctx.currentTime + 0.45);
  }

  function countdownBeep(go) {
    blip(go ? 880 : 440, go ? 0.3 : 0.14, 'square', 0.13);
  }

  function toggle() {
    enabled = !enabled;
    if (master && ctx) master.gain.setTargetAtTime(enabled ? 0.9 : 0, ctx.currentTime, 0.05);
    return enabled;
  }

  function muteEngine() {
    if (!ctx) return;
    if (nodes.eng) nodes.eng.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    if (nodes.skg) nodes.skg.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
  }

  return {
    resume, setEngine, setSkid, blip, noiseHit, nitroBlast,
    countdownBeep, toggle, muteEngine,
    get enabled() { return enabled; }
  };
})();
