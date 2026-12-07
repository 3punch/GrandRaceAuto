/* =========================================================
   Network layer — socket.io wrappers & latency measurement
   ========================================================= */
window.Net = (function () {
  let socket = null;
  const handlers = {};
  let ping = 0;

  function on(evt, fn) {
    (handlers[evt] || (handlers[evt] = [])).push(fn);
  }

  function emitLocal(evt, data) {
    for (const fn of handlers[evt] || []) fn(data);
  }

  function connect(profile) {
    socket = io({
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 700,
      reconnectionDelayMax: 3000,
      transports: ['websocket', 'polling']
    });

    socket.on('connect', () => {
      socket.emit('profile', profile);
      emitLocal('conn', { online: true, id: socket.id });
      measurePing();
    });
    socket.on('disconnect', () => emitLocal('conn', { online: false }));
    socket.on('connect_error', () => emitLocal('conn', { online: false }));

    for (const evt of ['rooms', 'room', 'race', 'snap', 'event', 'chat', 'left', 'error']) {
      socket.on(evt, (data) => emitLocal(evt, data));
    }

    return socket;
  }

  function measurePing() {
    if (!socket) return;
    const t0 = performance.now();
    socket.emit('rooms:list', () => { });
    socket.timeout(4000).emit('ping:client', () => { });
    // socket.io has its own ping; we approximate RTT with an ack roundtrip
    const start = performance.now();
    socket.emit('profile', {}, () => {
      ping = Math.round(performance.now() - start);
      emitLocal('ping', ping);
    });
    setTimeout(measurePing, 4000);
    void t0;
  }

  function send(evt, data, ack) {
    if (!socket) return;
    if (ack) socket.emit(evt, data, ack);
    else socket.emit(evt, data);
  }

  return {
    connect, on, send,
    get id() { return socket ? socket.id : null; },
    get socket() { return socket; },
    get ping() { return ping; }
  };
})();
