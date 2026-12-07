'use strict';
/* =========================================================
   Grand Race Auto — HTTP + WebSocket server
   ========================================================= */
const path = require('path');
const http = require('http');
const os = require('os');
const express = require('express');
const { Server } = require('socket.io');
const { GameServer } = require('./game');
const C = require('../shared/constants');

const PORT = process.env.PORT || 3000;
const app = express();
app.disable('x-powered-by');

app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));
// shared game modules are served to the browser as-is
app.use('/shared', express.static(path.join(__dirname, '..', 'shared'), {
  setHeaders(res) { res.setHeader('Cache-Control', 'no-cache'); }
}));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, up: Date.now(), rooms: [...rooms.values()].length });
});
app.get('/api/tracks', (req, res) => {
  res.json(Object.values(C.TRACKS).map(t => ({
    id: t.id, name: t.name, nameFa: t.nameFa, laps: t.laps
  })));
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: true, credentials: true },
  pingInterval: 10000,
  pingTimeout: 8000,
  maxHttpBufferSize: 1e5
});

const game = new GameServer(io);
const rooms = game.rooms;

io.on('connection', (socket) => {
  game.attach(socket);
  socket.emit('rooms', game.roomList());
});

function lanAddresses() {
  const out = [];
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const net of ifaces[name] || []) {
      if (net.family === 'IPv4' && !net.internal) out.push(net.address);
    }
  }
  return out;
}

server.listen(PORT, '0.0.0.0', () => {
  const port = server.address().port;
  console.log(`\n  🏁  Grand Race Auto running`);
  console.log(`      http://localhost:${port}`);
  for (const ip of lanAddresses()) console.log(`      http://${ip}:${port}   (LAN / hotspot)`);
  console.log('');
});

process.on('SIGTERM', () => { server.close(() => process.exit(0)); });
