/* =========================================================
   Bootstrap — home menu, lobby binding, routing
   ========================================================= */
(function () {
  const C = window.GR;
  const TrackKit = window.TrackKit;
  const A = window.App = {
    profile: { name: '', color: C.PALETTE[0], carId: 0, level: 1, xp: 0 },
    room: null,
    roomCode: null,
    isHost: false,
    trackId: 'sunset',
    laps: 3,
    tracks: {}
  };

  // ---- build track objects once (thumbnails etc.)
  for (const id of Object.keys(C.TRACKS)) A.tracks[id] = TrackKit.buildTrack(C.TRACKS[id]);

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];

  /* -------------------------------------------------------
     profile persistence
     ------------------------------------------------------- */
  function loadProfile() {
    try {
      const saved = JSON.parse(localStorage.getItem('gra.profile') || '{}');
      if (saved.name) A.profile.name = saved.name;
      if (saved.color) A.profile.color = saved.color;
      if (saved.carId != null) A.profile.carId = saved.carId;
      if (saved.level > 0) A.profile.level = saved.level | 0;
      if (saved.xp >= 0) A.profile.xp = saved.xp | 0;
      if (saved.trackId && C.TRACKS[saved.trackId]) A.trackId = saved.trackId;
    } catch (e) { /* ignore */ }
    if (!A.profile.name) {
      const names = ['Speedy', 'Turbo', 'Nitro', 'Ghost', 'Blaze', 'Rocket', 'Drift', 'Apex'];
      A.profile.name = names[(Math.random() * names.length) | 0] + Math.floor(10 + Math.random() * 89);
    }
  }
  function saveProfile() {
    try {
      localStorage.setItem('gra.profile', JSON.stringify({ ...A.profile }));
    } catch (e) { /* ignore */ }
  }

  /* -------------------------------------------------------
     driver level / XP (festival progression)
     ------------------------------------------------------- */
  function levelNeed(l) { return 1000 + (Math.max(1, l) - 1) * 750; }

  function renderLevel() {
    const lvl = A.profile.level || 1;
    const xp = A.profile.xp || 0;
    const need = levelNeed(lvl);
    const badge = $('#lvl-badge');
    const fill = $('#xp-fill');
    const text = $('#xp-text');
    if (badge) badge.textContent = 'LV ' + lvl;
    if (fill) fill.style.width = Math.min(100, (xp / need) * 100) + '%';
    if (text) text.textContent = `${xp.toLocaleString('en-US')} / ${need.toLocaleString('en-US')} XP`;
  }

  A.addXp = function (amount) {
    A.profile.xp = (A.profile.xp || 0) + Math.max(0, Math.round(amount || 0));
    let leveled = false;
    while (A.profile.xp >= levelNeed(A.profile.level || 1)) {
      A.profile.xp -= levelNeed(A.profile.level || 1);
      A.profile.level = (A.profile.level || 1) + 1;
      leveled = true;
    }
    saveProfile();
    renderLevel();
    return {
      level: A.profile.level || 1,
      xp: A.profile.xp || 0,
      need: levelNeed(A.profile.level || 1),
      leveled
    };
  };

  /* -------------------------------------------------------
     home UI
     ------------------------------------------------------- */
  function renderProfile() {
    const nameInput = $('#inp-name');
    if (nameInput && document.activeElement !== nameInput) nameInput.value = A.profile.name;
    const hd = $('#home-driver');
    if (hd) hd.textContent = A.profile.name;

    const sw = $('#swatches');
    sw.innerHTML = '';
    C.PALETTE.forEach((col) => {
      const b = document.createElement('button');
      b.className = 'swatch' + (col === A.profile.color ? ' on' : '');
      b.style.background = col;
      b.style.color = col;
      b.onclick = () => {
        A.profile.color = col;
        saveProfile();
        renderProfile();
        syncProfileToServer();
      };
      sw.appendChild(b);
    });

    if (A.profile.carId >= 8) A.carTab = 'ir';
    renderCarPicker();
    renderLevel();

    const prev = $('#car-preview');
    if (prev) {
      const cv = prev.querySelector('canvas');
      if (cv) {
        const ctx = cv.getContext('2d');
        ctx.clearRect(0, 0, cv.width, cv.height);
        // floor glow
        const g = ctx.createRadialGradient(cv.width / 2, cv.height * 0.72, 4, cv.width / 2, cv.height * 0.72, 110);
        g.addColorStop(0, 'rgba(45,224,255,.28)');
        g.addColorStop(1, 'rgba(45,224,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.save();
        ctx.translate(cv.width / 2, cv.height / 2);
        ctx.rotate(-0.28);
        ctx.scale(4.1, 4.1);
        CarSprites.draw(ctx, A.profile.carId, A.profile.color, { glow: 0.45 });
        ctx.restore();
      }
    }
    if (A.room) renderLobby();
  }

  /** tabs: all / Iranian / international cars */
  A.carTab = A.carTab || 'ir';

  function carMeta(id) {
    return CarSprites.MODELS.find(m => m.id === id) || CarSprites.MODELS[0];
  }

  function renderCarPicker() {
    const cp = $('#car-picker');
    if (!cp) return;
    cp.innerHTML = '';

    // ---- tabs
    const tabs = document.createElement('div');
    tabs.className = 'car-tabs';
    const list = [
      { id: 'ir', label: '🇮🇷 ایرانی' },
      { id: 'intl', label: '🌍 جهانی' }
    ];
    list.forEach((t) => {
      const b = document.createElement('button');
      b.className = 'car-tab' + (A.carTab === t.id ? ' on' : '');
      b.textContent = t.label;
      b.onclick = () => {
        A.carTab = t.id;
        renderCarPicker();
      };
      tabs.appendChild(b);
    });
    cp.appendChild(tabs);

    // ---- grid of cars for the active tab
    const grid = document.createElement('div');
    grid.className = 'car-grid';
    CarSprites.MODELS.filter(m => m.cls === A.carTab).forEach((m) => {
      const b = document.createElement('button');
      b.className = 'car-card' + (m.id === A.profile.carId ? ' on' : '');
      b.title = m.name;
      const cv = document.createElement('canvas');
      cv.width = 132; cv.height = 78;
      CarSprites.drawIcon(cv, m.id, A.profile.color, 1.15);
      b.appendChild(cv);
      const name = document.createElement('span');
      name.textContent = m.name;
      b.appendChild(name);
      b.onclick = () => {
        A.profile.carId = m.id;
        saveProfile();
        renderProfile();
        syncProfileToServer();
        RaceAudio.blip(560, 0.07, 'triangle', 0.08);
      };
      grid.appendChild(b);
    });
    cp.appendChild(grid);

    // ---- selected car caption
    const cap = document.createElement('div');
    cap.className = 'car-caption';
    const m = carMeta(A.profile.carId);
    cap.innerHTML = `<b>${m.name}</b> <small>${m.cls === 'ir' ? 'ساخت ایران' : 'کلاس جهانی'}</small>`;
    cp.appendChild(cap);
  }

  function renderTracks(container, small) {
    if (!container) return;
    container.innerHTML = '';
    Object.values(C.TRACKS).forEach((t) => {
      const b = document.createElement('button');
      b.className = 'track' + (t.id === A.trackId ? ' on' : '');
      const cv = document.createElement('canvas');
      cv.width = 200; cv.height = 160;
      const tr = A.tracks[t.id];
      Render.drawTrackThumb(cv, tr, t.theme);
      b.appendChild(cv);
      const sp = document.createElement('span');
      sp.textContent = small ? t.nameFa : `${t.nameFa} · ${tr.total > 0 ? '' : ''}`;
      b.appendChild(sp);
      b.onclick = () => {
        A.trackId = t.id;
        saveProfile();
        renderTracks($('#tracks'));
        renderTracks($('#lobby-tracks'), true);
        if (A.isHost && A.roomCode) Net.send('room:track', t.id);
      };
      container.appendChild(b);
    });
  }

  function renderRooms(list) {
    const ul = $('#room-list');
    if (!ul) return;
    if (!list || !list.length) {
      ul.innerHTML = '<li class="empty">هنوز اتاقی باز نیست — یکی بساز!</li>';
      return;
    }
    ul.innerHTML = '';
    list.slice(0, 8).forEach((r) => {
      const li = document.createElement('li');
      li.className = 'room-item';
      li.innerHTML = `
        <span class="rc">${r.code}</span>
        <span class="rt">${r.trackNameFa || r.trackName}<br>${r.laps} دور</span>
        <span class="rp">${r.playerCount}/${r.max}</span>`;
      li.onclick = () => joinRoom({ code: r.code });
      ul.appendChild(li);
    });
  }

  /* -------------------------------------------------------
     hotspot / share address detection
     ------------------------------------------------------- */
  function renderAddresses() {
    const box = $('#addresses');
    const hint = $('#hs-hint');
    const qr = $('#qr');
    if (!box) return;
    const host = location.hostname;
    const port = location.port ? ':' + location.port : '';
    const isLocal = host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.') ||
      host.startsWith('10.') || host.startsWith('172.') || host.endsWith('.local') || host.startsWith('169.254.');
    const addrs = [];
    if (isLocal) addrs.push(location.host);
    // guess common hotspot gateway IPs so phones can try them
    if (host === 'localhost' || host === '127.0.0.1') {
      addrs.push('192.168.43.1' + port, '172.20.10.1' + port, '192.168.137.1' + port);
    }
    box.innerHTML = '';
    addrs.forEach((a) => {
      const s = document.createElement('span');
      s.className = 'addr';
      s.textContent = location.protocol + '//' + a;
      s.onclick = () => {
        navigator.clipboard?.writeText(s.textContent);
        UI.toast('آدرس کپی شد');
      };
      box.appendChild(s);
    });

    if (hint) {
      hint.textContent = 'برای بازی مشترک: یکی از گوشی‌ها هات‌سپات روشن کند، بقیه به همان وای‌فای وصل شوند، همین آدرس را باز کنند و با کد اتاق وارد شوند. اگر آدرس بالا باز نشد، IP میزبان را از تنظیمات هات‌سپات بردار.';
    }

    // QR of the first address
    // real QR code of the join address (vendored encoder, no CDN needed)
    if (qr && addrs.length && window.QR) {
      try {
        const q = QR.encode(location.protocol + '//' + addrs[0], 0);
        const n = q.size, pad = 3, cell = Math.floor(qr.width / (n + pad * 2));
        const off = Math.floor((qr.width - cell * n) / 2);
        const ctx = qr.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, qr.width, qr.height);
        ctx.fillStyle = '#0b1020';
        for (let y = 0; y < n; y++) {
          for (let x = 0; x < n; x++) {
            if (q.get(x, y)) ctx.fillRect(off + x * cell, off + y * cell, cell, cell);
          }
        }
      } catch (e) { /* ignore */ }
    }
  }

  /* tiny QR-ish placeholder: we only need a scannable URL, so use a
     minimal QR encoder would be big — instead show the URL clearly. */
  function drawQR(canvas, text) {
    const ctx = canvas.getContext('2d');
    const n = 25;
    const cell = canvas.width / n;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // deterministic pseudo-pattern (decorative; the text below is the real link)
    ctx.fillStyle = '#0b1020';
    let h = 0;
    for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        h = (h * 1664525 + 1013904223) >>> 0;
        if ((h >>> 24) > 128) ctx.fillRect(x * cell, y * cell, cell, cell);
      }
    }
    // finder patterns
    const finder = (fx, fy) => {
      ctx.fillStyle = '#0b1020';
      ctx.fillRect(fx, fy, cell * 7, cell * 7);
      ctx.fillStyle = '#fff';
      ctx.fillRect(fx + cell, fy + cell, cell * 5, cell * 5);
      ctx.fillStyle = '#0b1020';
      ctx.fillRect(fx + cell * 2, fy + cell * 2, cell * 3, cell * 3);
    };
    finder(0, 0); finder(canvas.width - cell * 7, 0); finder(0, canvas.height - cell * 7);
  }

  /* -------------------------------------------------------
     lobby
     ------------------------------------------------------- */
  function renderLobby() {
    if (!A.room) return;
    $('#lobby-code').textContent = A.room.code;
    const stateTxt = {
      lobby: 'انتظار برای شروع',
      countdown: 'شمارش معکوس…',
      racing: 'در حال مسابقه',
      finished: 'پایان مسابقه'
    }[A.room.state] || A.room.state;
    $('#lobby-state').textContent = stateTxt;
    $('#player-count').textContent = `${A.room.players.length}/${C.MAX_PLAYERS}`;

    const ul = $('#players');
    ul.innerHTML = '';
    A.room.players.forEach((p) => {
      const li = document.createElement('li');
      li.className = 'player-row' + (p.id === Net.id ? ' me' : '');
      li.innerHTML = `
        <span class="pc" style="background:${p.color};box-shadow:0 0 12px ${p.color}"></span>
        <span class="pn">${p.name}${p.id === Net.id ? ' (تو)' : ''}</span>
        ${p.host ? '<span class="ptag">میزبان</span>' : ''}
        <span class="pcar"></span>`;
      const cv = document.createElement('canvas');
      cv.width = 80; cv.height = 60;
      CarSprites.drawIcon(cv, p.carId, p.color);
      li.querySelector('.pcar').appendChild(cv);
      ul.appendChild(li);
    });

    A.isHost = A.room.hostId === Net.id;
    const startBtn = $('#btn-start');
    startBtn.disabled = !A.isHost;
    startBtn.style.opacity = A.isHost ? '1' : '.45';
    $('#start-hint').textContent = A.isHost ? 'همه آماده‌اند؟ بزن بریم!' : 'فقط میزبان می‌تواند مسابقه را شروع کند';

    const range = $('#laps-range');
    if (document.activeElement !== range) range.value = A.room.laps;
    $('#laps-out').textContent = A.room.laps;

    // track highlight
    A.trackId = A.room.trackId;
    $$('#lobby-tracks .track').forEach((el, i) => {
      const t = Object.values(C.TRACKS)[i];
      el.classList.toggle('on', t && t.id === A.room.trackId);
    });
    if (!$('#lobby-tracks').children.length) renderTracks($('#lobby-tracks'), true);
  }

  function joinRoom(opts) {
    Net.send('room:join', opts, (res) => {
      if (!res || res.error) {
        UI.toast(errMsg(res && res.error));
        return;
      }
      onJoined(res);
    });
  }

  function errMsg(code) {
    return {
      'room-not-found': 'اتاقی با این کد نیست',
      'room-full': 'اتاق پره',
      'race-in-progress': 'این اتاق وسط مسابقه است'
    }[code] || 'خطا در ورود به اتاق';
  }

  function onJoined(res) {
    A.room = res.room;
    A.roomCode = res.code;
    Net.roomCode = res.code;
    Game.myId = res.youId;
    Game.reset();
    renderLobby();
    UI.show('lobby');
    const url = new URL(location.href);
    url.searchParams.set('room', res.code);
    history.replaceState(null, '', url.toString());
  }

  /* -------------------------------------------------------
     network bindings
     ------------------------------------------------------- */
  function bindNet() {
    Net.on('conn', (s) => {
      const banner = $('#conn-banner');
      banner.classList.toggle('hidden', s.online);
      if (s.online) {
        Net.send('profile', A.profile);
        if (A.roomCode && !A.room) {
          // re-join after reconnect
          joinRoom({ code: A.roomCode });
        }
      }
    });

    Net.on('rooms', (list) => {
      renderRooms(list);
      const on = list ? list.reduce((a, r) => a + r.playerCount, 0) : 0;
      $('#online').textContent = on > 0 ? `${on} راننده آنلاین` : 'آنلاین';
    });

    Net.on('room', (room) => {
      if (!room) return;
      if (A.roomCode && room.code !== A.roomCode) return;
      A.room = room;
      A.isHost = room.hostId === Net.id;
      if (UI.screen === 'lobby' || UI.screen === 'home') {
        renderLobby();
        if (UI.screen === 'home') UI.show('lobby');
      }
    });

    Net.on('race', (data) => {
      Game.myId = Net.id;
      if (data.state === 'countdown') A.roomCode = A.roomCode || null;
      Game.onRace(data);
    });

    Net.on('snap', (snap) => Game.onSnapshot(snap));

    Net.on('event', (e) => {
      if (!e) return;
      if (e.type === 'lap' && e.id === Net.id) {
        const laps = (Game.G && Game.G.laps) || 3;
        if (e.lap > laps) return;
        UI.toast(e.lap === laps ? 'دور آخر! 🏁' : `دور ${e.lap}`);
        RaceAudio.blip(660, 0.12, 'triangle', 0.12);
      } else if (e.type === 'lap') {
        UI.toast(`${e.name} دور ${e.lap}`);
      } else if (e.type === 'finish') {
        if (e.id === Net.id) {
          UI.bigMsg(`<span style="color:#ffcf3a">پایان! مقام ${e.place}</span>`, 2200);
          RaceAudio.blip(880, 0.3, 'triangle', 0.16);
        } else {
          UI.toast(`${e.name} خط پایان — مقام ${e.place}`);
        }
      } else if (e.type === 'crash') {
        if (e.a === Net.id || e.b === Net.id) {
          RaceAudio.noiseHit(0.22, 0.18, 300);
          Game.G.shakeT = 0.2;
        }
      }
    });

    Net.on('chat', (m) => addChat(m));

    Net.on('left', () => {
      A.room = null;
      A.roomCode = null;
      Net.roomCode = null;
      Game.reset();
      UI.show('home');
      const url = new URL(location.href);
      url.searchParams.delete('room');
      history.replaceState(null, '', url.toString());
    });

    Net.on('ping', (p) => {
      const el = $('#online');
      if (el && p) el.title = p + 'ms';
    });
  }

  function syncProfileToServer() {
    Net.send('profile', A.profile);
    if (A.room) Net.send('room:update', A.profile);
  }

  function addChat(m) {
    const log = $('#chat-log');
    if (!log) return;
    const div = document.createElement('div');
    div.className = 'cm';
    div.innerHTML = `<b>${m.name}</b>: ${m.text.replace(/[<>&]/g, '')}`;
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
    while (log.children.length > 60) log.removeChild(log.firstChild);
    if (UI.screen !== 'lobby') UI.toast(`${m.name}: ${m.text}`, 2200);
  }

  /* -------------------------------------------------------
     home buttons
     ------------------------------------------------------- */
  function bindHome() {
    const nameInput = $('#inp-name');
    if (nameInput) {
      nameInput.addEventListener('input', (e) => {
        const v = e.target.value.slice(0, C.NAME_MAX);
        A.profile.name = v.trim() || 'Racer';
        const hd = $('#home-driver');
        if (hd) hd.textContent = A.profile.name;
      });
      nameInput.addEventListener('change', () => {
        saveProfile();
        syncProfileToServer();
        renderProfile();
      });
      nameInput.addEventListener('blur', () => {
        saveProfile();
        syncProfileToServer();
        if (!nameInput.value.trim()) renderProfile();
      });
    }

    const done = $('#btn-profile-done');
    if (done) done.onclick = () => {
      saveProfile();
      syncProfileToServer();
      A.seenGarage = true;
      try { localStorage.setItem('gra.seen', '1'); } catch (e) { }
      UI.show('home');
      renderProfile();
      RaceAudio.resume();
    };

    const openProfile = $('#btn-open-profile');
    if (openProfile) openProfile.onclick = () => { UI.show('profile'); renderProfile(); };

    $('#btn-quick').onclick = () => {
      RaceAudio.resume();
      Net.send('room:quick', { trackId: A.trackId }, (res) => {
        if (!res || res.error) return UI.toast(errMsg(res && res.error));
        onJoined(res);
      });
    };

    $('#btn-create').onclick = () => {
      RaceAudio.resume();
      Net.send('room:create', { trackId: A.trackId, isPrivate: true }, (res) => {
        if (!res || res.error) return UI.toast(errMsg(res && res.error));
        onJoined(res);
      });
    };

    $('#inp-code').addEventListener('input', (e) => {
      e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    });
    $('#inp-code').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $('#btn-join').click();
    });

    $('#btn-join').onclick = () => {
      const code = $('#inp-code').value.trim().toUpperCase();
      if (code.length < 4) return UI.toast('کد اتاق را کامل وارد کن');
      RaceAudio.resume();
      joinRoom({ code });
    };

    $('#btn-refresh').onclick = () => Net.send('rooms:list');
  }

  function bindLobby() {
    $('#btn-leave').onclick = () => {
      Net.send('room:leave');
      Game.reset();
      A.room = null;
      A.roomCode = null;
      UI.show('home');
    };

    $('#btn-start').onclick = () => {
      if (!A.isHost) return;
      RaceAudio.resume();
      Net.send('room:start');
    };

    $('#laps-range').addEventListener('input', (e) => {
      $('#laps-out').textContent = e.target.value;
      if (A.isHost) Net.send('room:laps', parseInt(e.target.value, 10));
    });

    $('#btn-copy').onclick = () => {
      const code = A.room ? A.room.code : '';
      const url = `${location.origin}${location.pathname}?room=${code}`;
      navigator.clipboard?.writeText(url);
      UI.toast('لینک دعوت کپی شد');
    };

    $('#btn-share').onclick = async () => {
      const code = A.room ? A.room.code : '';
      const url = `${location.origin}${location.pathname}?room=${code}`;
      if (navigator.share) {
        try { await navigator.share({ title: 'Grand Race Auto', text: `کد اتاق: ${code}`, url }); } catch (e) { }
      } else {
        navigator.clipboard?.writeText(url);
        UI.toast('لینک کپی شد');
      }
    };

    $('#chat-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = $('#chat-input');
      const text = inp.value.trim();
      if (text) Net.send('chat', text);
      inp.value = '';
    });
  }

  function bindGame() {
    $('#btn-pause').onclick = () => Game.togglePause();
    $('#btn-resume').onclick = () => Game.togglePause();
    $('#btn-quit').onclick = () => Game.quit();
    $('#btn-again').onclick = () => {
      $('#overlay-results').classList.add('hidden');
      Game.reset();
      UI.show('lobby');
      if (A.isHost) Net.send('room:restart');
    };
    $('#btn-back-lobby').onclick = () => {
      $('#overlay-results').classList.add('hidden');
      Game.reset();
      UI.show('lobby');
      if (A.isHost) Net.send('room:restart');
    };
    const qBtn = $('#btn-quality');
    const qLabel = { high: '✨ گرافیک: بالا', medium: '✨ گرافیک: متوسط', low: '⚡ گرافیک: سریع' };
    if (qBtn) {
      qBtn.textContent = qLabel[Render.quality] || qLabel.high;
      qBtn.onclick = () => {
        const q = Game.cycleQuality();
        qBtn.textContent = qLabel[q] || qLabel.high;
        UI.toast('کیفیت گرافیک: ' + (q === 'high' ? 'بالا' : q === 'medium' ? 'متوسط' : 'سریع'));
      };
    }

    $('#btn-sound').onclick = (e) => {
      const on = RaceAudio.toggle();
      e.currentTarget.textContent = on ? '🔊 صدا: روشن' : '🔇 صدا: خاموش';
    };

  }

  /* -------------------------------------------------------
     boot
     ------------------------------------------------------- */
  function boot() {
    loadProfile();
    UI.cache();
    Game.init();
    Game.bindTouch();
    if (UI.isTouch()) document.body.classList.add('touch');

    renderProfile();
    renderTracks($('#tracks'));
    renderTracks($('#lobby-tracks'), true);
    renderAddresses();

    Net.connect(A.profile);
    bindNet();
    bindHome();
    bindLobby();
    bindGame();

    // deep link ?room=CODE
    const params = new URLSearchParams(location.search);
    const code = params.get('room');
    if (code) {
      const tryJoin = () => {
        Net.send('room:join', { code: code.toUpperCase() }, (res) => {
          if (res && !res.error) onJoined(res);
        });
      };
      const waitForSocket = () => {
        if (Net.id) tryJoin();
        else setTimeout(waitForSocket, 250);
      };
      waitForSocket();
    }

    // unlock audio on first interaction
    const unlock = () => RaceAudio.resume();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });

    let seen = false;
    try { seen = localStorage.getItem('gra.seen') === '1'; } catch (e) { }
    UI.show(seen ? 'home' : 'profile');
    renderProfile();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
