'use strict';
/* =========================================================
   Grand Race Auto — game rooms & authoritative simulation
   ========================================================= */
const C = require('../shared/constants');
const { buildTrack } = require('../shared/track');
const Phys = require('../shared/physics');

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeCode() {
  let s = '';
  for (let i = 0; i < 5; i++) s += CODE_CHARS[(Math.random() * CODE_CHARS.length) | 0];
  return s;
}

function sanitizeName(raw) {
  let n = String(raw || '').replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim();
  if (!n) n = 'Racer';
  return n.slice(0, C.NAME_MAX);
}

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

class Room {
  constructor(code, hostId, io, opts = {}) {
    this.code = code;
    this.io = io;
    this.hostId = hostId;
    this.players = new Map();      // socketId -> player object
    this.trackId = opts.trackId && C.TRACKS[opts.trackId] ? opts.trackId : 'sunset';
    this.laps = clamp(parseInt(opts.laps, 10) || C.TRACKS[this.trackId].laps, 1, 8);
    this.isPrivate = !!opts.isPrivate;
    this.state = 'lobby';          // lobby | countdown | racing | finished
    this.track = buildTrack(C.TRACKS[this.trackId]);
    this.tick = 0;
    this.raceTime = 0;
    this.countdown = 0;
    this.timer = null;
    this.finishOrder = [];
    this.chatHistory = [];
    this.lastActivity = Date.now();
  }

  info() {
    return {
      code: this.code,
      isPrivate: this.isPrivate,
      state: this.state,
      trackId: this.trackId,
      trackName: C.TRACKS[this.trackId].name,
      laps: this.laps,
      hostId: this.hostId,
      playerCount: this.players.size,
      max: C.MAX_PLAYERS
    };
  }

  lobby() {
    return {
      code: this.code,
      hostId: this.hostId,
      state: this.state,
      trackId: this.trackId,
      laps: this.laps,
      isPrivate: this.isPrivate,
      players: [...this.players.values()].map(p => ({
        id: p.id, name: p.name, color: p.color, carId: p.carId,
        ready: p.ready, host: p.id === this.hostId
      }))
    };
  }

  broadcastLobby() {
    this.io.to(this.code).emit('room', this.lobby());
  }

  addPlayer(player) {
    this.players.set(player.id, player);
    this.lastActivity = Date.now();
    this.broadcastLobby();
  }

  removePlayer(id) {
    const wasHost = id === this.hostId;
    this.players.delete(id);
    this.finishOrder = this.finishOrder.filter(f => f.id !== id);
    if (wasHost && this.players.size) {
      this.hostId = this.players.keys().next().value;
    }
    if (!this.players.size) return;
    this.broadcastLobby();
    if (this.state !== 'lobby' && this.state !== 'finished') {
      const alive = [...this.players.values()].filter(p => p.car && !p.car.finished);
      if (!alive.length) this.endRace();
    }
  }

  setTrack(trackId) {
    if (this.state !== 'lobby' && this.state !== 'finished') return;
    if (!C.TRACKS[trackId]) return;
    this.trackId = trackId;
    this.track = buildTrack(C.TRACKS[trackId]);
    this.laps = C.TRACKS[trackId].laps;
    this.broadcastLobby();
  }

  startCountdown() {
    if (this.players.size === 0) return;
    if (this.state === 'countdown' || this.state === 'racing') return;
    if (!this.track) this.track = buildTrack(C.TRACKS[this.trackId]);
    this.state = 'countdown';
    this.countdown = 3.2;
    this.raceTime = 0;
    this.finishOrder = [];
    this.tick = 0;

    const total = this.track.total;
    const players = [...this.players.values()];
    // starting grid: two columns behind the line
    players.forEach((p, i) => {
      const row = Math.floor(i / 2);
      const col = i % 2;
      const s = this.track.wrapS(total - 90 - row * 78);
      const lateral = col === 0 ? -34 : 34;
      p.car = Phys.newCar(this.track, s, lateral, p.color);
      p.car.raceDist = -((total - s) % total); // distance is 0 at the line
      p.ready = false;
      p.input = {};
      p.seq = 0;
    });

    this.io.to(this.code).emit('race', {
      state: 'countdown',
      trackId: this.trackId,
      laps: this.laps,
      trackTotal: total,
      countdown: this.countdown,
      playerCount: this.players.size
    });
    this.broadcastLobby();
    this.lastActivity = Date.now();
  }

  beginRace() {
    this.state = 'racing';
    this.raceTime = 0;
    this.io.to(this.code).emit('race', {
      state: 'racing',
      trackId: this.trackId,
      laps: this.laps,
      trackTotal: this.track.total,
      serverTime: Date.now()
    });
  }

  endRace() {
    this.state = 'finished';
    this.countdown = 0;
    const table = this.standings();
    this.io.to(this.code).emit('race', { state: 'finished', standings: table });
    this.broadcastLobby();
  }

  standings() {
    return [...this.players.values()]
      .filter(p => p.car)
      .map(p => ({
        id: p.id, name: p.name, color: p.color, carId: p.carId,
        lap: Math.max(0, Math.min(this.laps, p.car.lap + 1)),
        finished: p.car.finished,
        finishTime: p.car.finishTime,
        bestLap: p.car.bestLap,
        dist: p.car.raceDist
      }))
      .sort((a, b) => {
        const af = a.finished && a.finishTime != null;
        const bf = b.finished && b.finishTime != null;
        if (af !== bf) return af ? -1 : 1;
        if (af) return a.finishTime - b.finishTime;
        if (a.finished !== b.finished) return a.finished ? 1 : -1;
        return b.dist - a.dist;
      })
      .map((r, i) => ({ ...r, place: i + 1 }));
  }

  step(dt) {
    this.lastActivity = Date.now();
    if (this.state === 'countdown') {
      this.countdown -= dt;
      if (this.countdown <= 0) this.beginRace();
      return;
    }
    if (this.state !== 'racing') return;

    this.raceTime += dt;
    const cars = [...this.players.values()].filter(p => p.car);
    for (const p of cars) {
      if (p.car.finished) continue;
      Phys.stepCar(p.car, p.input || {}, this.track, dt);
      const r = Phys.updateLaps(p.car, this.track, this.raceTime, this.laps);
      if (r === 'lap') {
        this.io.to(this.code).emit('event', {
          type: 'lap', id: p.id, name: p.name,
          lap: Math.min(this.laps, p.car.lap + 1), laps: this.laps
        });
      } else if (r === true) {
        this.finishOrder.push(p.id);
        this.io.to(this.code).emit('event', {
          type: 'finish', id: p.id, name: p.name,
          place: this.finishOrder.length, time: p.car.finishTime
        });
      }
    }
    this.resolveCarCollisions(cars);

    if (cars.length && cars.every(p => p.car.finished)) this.endRace();
  }

  resolveCarCollisions(players) {
    const R = 21;
    for (let i = 0; i < players.length; i++) {
      for (let j = i + 1; j < players.length; j++) {
        const a = players[i].car, b = players[j].car;
        let dx = b.x - a.x, dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d < 0.0001) { dx = 1; dy = 0; d = 1; }
        const min = R * 2;
        if (d < min) {
          const nx = dx / d, ny = dy / d;
          const overlap = (min - d) * 0.5;
          a.x -= nx * overlap; a.y -= ny * overlap;
          b.x += nx * overlap; b.y += ny * overlap;
          const av = a.vx * nx + a.vy * ny;
          const bv = b.vx * nx + b.vy * ny;
          if (av - bv > 0) {
            const imp = (av - bv) * 0.75;
            a.vx -= imp * nx; a.vy -= imp * ny;
            b.vx += imp * nx; b.vy += imp * ny;
            if (Math.abs(imp) > 110) {
              this.io.to(this.code).emit('event', {
                type: 'crash', a: players[i].id, b: players[j].id
              });
            }
          }
        }
      }
    }
  }

  snapshot() {
    const table = this.standings();
    const placeOf = new Map(table.map(r => [r.id, r.place]));
    const cars = [];
    for (const p of this.players.values()) {
      if (!p.car) continue;
      const c = p.car;
      cars.push({
        id: p.id,
        n: p.name,
        k: p.carId,
        c: p.color,
        x: Math.round(c.x * 10) / 10,
        y: Math.round(c.y * 10) / 10,
        a: Math.round(c.angle * 1000) / 1000,
        vx: Math.round(c.vx),
        vy: Math.round(c.vy),
        ni: Math.round(c.nitro * 100) / 100,
        bt: c.boostActive ? c.boostTier : 0,
        lp: Math.min(this.laps, c.lap + 1),
        pl: placeOf.get(p.id) || 0,
        fin: c.finished ? 1 : 0,
        ll: c.lapTimes.length ? Math.round(c.lapTimes[c.lapTimes.length - 1] * 100) / 100 : null,
        dr: Math.round(c.drift * 10) / 10
      });
    }
    return {
      t: Math.round(this.raceTime * 1000),
      st: this.state,
      cd: Math.max(0, Math.round(this.countdown * 100) / 100),
      cars
    };
  }

  dispose() {
    clearInterval(this.timer);
  }
}

class GameServer {
  constructor(io) {
    this.io = io;
    this.rooms = new Map();
    this.socketRoom = new Map();  // socketId -> code
    this.settings = new Map();    // socketId -> {name,color,carId}
    this.intervals = new Set();
  }

  roomList() {
    return [...this.rooms.values()]
      .filter(r => !r.isPrivate)
      .map(r => ({
        ...r.info(),
        trackNameFa: C.TRACKS[r.trackId].nameFa
      }));
  }

  broadcastRoomList() {
    this.io.emit('rooms', this.roomList());
  }

  profile(socket) {
    const s = this.settings.get(socket.id) || {};
    return {
      name: sanitizeName(s.name),
      color: /^#[0-9a-f]{6}$/i.test(s.color || '') ? s.color : C.PALETTE[(Math.random() * C.PALETTE.length) | 0],
      carId: clamp(parseInt(s.carId, 10) || 0, 0, 15)
    };
  }

  createRoom(socket, opts) {
    let code;
    do { code = makeCode(); } while (this.rooms.has(code));
    const room = new Room(code, socket.id, this.io, opts);
    this.rooms.set(code, room);
    this.startLoop(room);
    return room;
  }

  resetToLobby(room) {
    room.state = 'lobby';
    room.countdown = 0;
    room.raceTime = 0;
    room.finishOrder = [];
    for (const p of room.players.values()) {
      p.car = null;
      p.input = {};
    }
    room.io.to(room.code).emit('race', { state: 'lobby' });
    room.broadcastLobby();
  }

  startLoop(room) {
    const stepMs = 1000 / C.TICK_RATE;
    let acc = 0;
    let last = Date.now();
    let snapAcc = 0;
    const iv = setInterval(() => {
      const now = Date.now();
      let dt = (now - last) / 1000;
      last = now;
      if (dt > 0.25) dt = 0.25;
      acc += dt;
      let guard = 0;
      while (acc >= C.STEP && guard < 6) {
        room.step(C.STEP);
        acc -= C.STEP;
        guard++;
      }
      snapAcc += dt;
      if (snapAcc >= 1 / C.SNAPSHOT_RATE) {
        snapAcc = 0;
        if (room.state !== 'lobby' && room.players.size) {
          room.io.to(room.code).emit('snap', room.snapshot());
        }
      }
      // idle cleanup
      if (!room.players.size && now - room.lastActivity > 60000) this.destroyRoom(room.code);
    }, stepMs);
    room.timer = iv;
    this.intervals.add(iv);
  }

  destroyRoom(code) {
    const room = this.rooms.get(code);
    if (!room) return;
    room.dispose();
    this.intervals.delete(room.timer);
    for (const id of room.players.keys()) this.socketRoom.delete(id);
    this.rooms.delete(code);
    this.broadcastRoomList();
  }

  attach(socket) {
    socket.on('profile', (data, ack) => {
      const prev = this.settings.get(socket.id) || {};
      this.settings.set(socket.id, {
        name: sanitizeName(data && data.name != null ? data.name : prev.name),
        color: (data && data.color) || prev.color,
        carId: data && data.carId != null ? data.carId : prev.carId
      });
      if (typeof ack === 'function') ack({ ok: true, profile: this.profile(socket) });
    });

    socket.on('rooms:list', () => socket.emit('rooms', this.roomList()));

    const joinRoom = (room, ack) => {
      if (!room) return ack && ack({ error: 'room-not-found' });
      if (room.players.size >= C.MAX_PLAYERS) return ack && ack({ error: 'room-full' });
      if (room.state === 'racing' || room.state === 'countdown') return ack && ack({ error: 'race-in-progress' });
      const prof = this.profile(socket);
      socket.join(room.code);
      this.socketRoom.set(socket.id, room.code);
      const player = {
        id: socket.id, name: prof.name, color: prof.color, carId: prof.carId,
        ready: true, input: {}, car: null
      };
      room.addPlayer(player);
      if (typeof ack === 'function') ack({ ok: true, code: room.code, youId: socket.id, room: room.lobby() });
      this.broadcastRoomList();
      // late join while showroom / finished: reset board
      if (room.state === 'finished') this.resetToLobby(room);
    };

    socket.on('room:create', (opts = {}, ack) => {
      const room = this.createRoom(socket, opts || {});
      joinRoom(room, ack);
    });

    socket.on('room:quick', (opts = {}, ack) => {
      let best = null;
      for (const r of this.rooms.values()) {
        if (r.isPrivate || r.state !== 'lobby' || r.players.size >= C.MAX_PLAYERS) continue;
        if (!best || r.players.size > best.players.size) best = r;
      }
      if (best) joinRoom(best, ack);
      else {
        const room = this.createRoom(socket, opts || {});
        joinRoom(room, ack);
      }
    });

    socket.on('room:join', (opts = {}, ack) => {
      const code = String(opts.code || '').toUpperCase().trim();
      joinRoom(this.rooms.get(code), ack);
    });

    socket.on('room:leave', () => {
      const code = this.socketRoom.get(socket.id);
      if (!code) return;
      const room = this.rooms.get(code);
      socket.leave(code);
      this.socketRoom.delete(socket.id);
      if (room) {
        room.removePlayer(socket.id);
        if (!room.players.size) this.destroyRoom(code);
      }
      socket.emit('left');
      this.broadcastRoomList();
    });

    socket.on('room:track', (trackId) => {
      const room = this.rooms.get(this.socketRoom.get(socket.id));
      if (!room) return;
      if (room.hostId !== socket.id) return;
      room.setTrack(trackId);
    });

    socket.on('room:start', () => {
      const room = this.rooms.get(this.socketRoom.get(socket.id));
      if (!room) return;
      if (room.hostId !== socket.id) return;
      room.startCountdown();
    });

    socket.on('room:update', (opts = {}) => {
      const room = this.rooms.get(this.socketRoom.get(socket.id));
      if (!room || room.hostId !== socket.id) return;
      const prof = this.profile(socket);
      if (opts.name) {
        this.settings.set(socket.id, { ...(this.settings.get(socket.id) || {}), name: sanitizeName(opts.name) });
        const p = room.players.get(socket.id);
        if (p) p.name = this.profile(socket).name;
        room.broadcastLobby();
      }
      if (opts.color || opts.carId != null) {
        const p = room.players.get(socket.id);
        if (p) {
          if (opts.color) p.color = /^#[0-9a-f]{6}$/i.test(opts.color) ? opts.color : p.color;
          if (opts.carId != null) p.carId = clamp(parseInt(opts.carId, 10) || 0, 0, 15);
        }
        room.broadcastLobby();
      }
      void prof;
    });

    socket.on('room:laps', (laps) => {
      const room = this.rooms.get(this.socketRoom.get(socket.id));
      if (!room || room.hostId !== socket.id) return;
      if (room.state !== 'lobby' && room.state !== 'finished') return;
      room.laps = clamp(parseInt(laps, 10) || 3, 1, 8);
      room.broadcastLobby();
    });

    socket.on('room:restart', () => {
      const room = this.rooms.get(this.socketRoom.get(socket.id));
      if (!room || room.hostId !== socket.id) return;
      this.resetToLobby(room);
    });

    // quitting the race: keep the car on track as DNF, don't stop the race
    socket.on('room:leaveRace', () => {
      const room = this.rooms.get(this.socketRoom.get(socket.id));
      if (!room) return;
      const p = room.players.get(socket.id);
      p.input = {};
      if (p && p.car && !p.car.finished && room.state === 'racing') {
        p.car.finished = true;
        p.car.finishTime = null;
      }
    });

    socket.on('input', (data) => {
      const room = this.rooms.get(this.socketRoom.get(socket.id));
      if (!room) return;
      const p = room.players.get(socket.id);
      if (!p || !data) return;
      p.input = {
        up: !!data.u, down: !!data.d, left: !!data.l, right: !!data.r,
        handbrake: !!data.h, nitro: !!data.n
      };
    });

    socket.on('chat', (text) => {
      const room = this.rooms.get(this.socketRoom.get(socket.id));
      if (!room) return;
      const p = room.players.get(socket.id);
      const msg = String(text || '').replace(/[<>&]/g, '').slice(0, 120).trim();
      if (!msg || !p) return;
      this.io.to(room.code).emit('chat', { id: socket.id, name: p.name, text: msg });
    });

    socket.on('disconnect', () => {
      const code = this.socketRoom.get(socket.id);
      if (code) {
        const room = this.rooms.get(code);
        this.socketRoom.delete(socket.id);
        if (room) {
          room.removePlayer(socket.id);
          if (!room.players.size) this.destroyRoom(code);
          this.broadcastRoomList();
        }
      }
      this.settings.delete(socket.id);
    });
  }
}

module.exports = { GameServer, Room };
