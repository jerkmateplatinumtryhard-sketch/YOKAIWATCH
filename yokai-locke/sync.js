"use strict";

// Multiplayer sync engine: newline-delimited JSON over TCP.
// The host is authoritative: it keeps the session (meta + players + append-only
// event log) and broadcasts a full snapshot to every client after each change.
// Clients only send small "actions"; the host wraps them into events.

const net = require("net");

const MAX_EVENTS = 500;

function makeFrame(msg) {
  return JSON.stringify(msg) + "\n";
}

class LineSplitter {
  constructor(onLine) {
    this.buf = "";
    this.onLine = onLine;
  }
  push(chunk) {
    this.buf += chunk.toString("utf8");
    let idx;
    while ((idx = this.buf.indexOf("\n")) !== -1) {
      const line = this.buf.slice(0, idx).trim();
      this.buf = this.buf.slice(idx + 1);
      if (!line) continue;
      try {
        this.onLine(JSON.parse(line));
      } catch (e) {
        // ignore malformed frames
      }
    }
  }
}

function makeSession({ seed, game, runName, rules }) {
  return {
    meta: { seed: seed || "", game: game || "yw1", runName: runName || "", rules: rules || [] },
    players: {},
    events: [],
    _nextPlayer: 1,
  };
}

function startHost({ port, name, seed, game, runName, rules, onChange }) {
  const session = makeSession({ seed, game, runName, rules });
  session.players["host"] = { name: name || "Host", joinedAt: Date.now() };
  const clients = new Set();
  let closed = false;

  const server = net.createServer((sock) => {
    const splitter = new LineSplitter((msg) => {
      if (closed) return;
      if (msg.type === "hello") {
        const pid = "p" + session._nextPlayer++;
        sock.playerId = pid;
        sock.playerName = String(msg.name || "Player").slice(0, 24);
        session.players[pid] = { name: sock.playerName, joinedAt: Date.now() };
        broadcast();
      } else if (msg.type === "action" && sock.playerId) {
        const ev = {
          ts: Date.now(),
          playerId: sock.playerId,
          playerName: sock.playerName,
          action: msg.action,
        };
        session.events.push(ev);
        if (session.events.length > MAX_EVENTS) session.events.shift();
        broadcast();
      }
    });
    sock.on("data", (c) => splitter.push(c));
    sock.on("error", () => {});
    sock.on("close", () => {
      clients.delete(sock);
      if (sock.playerId && session.players[sock.playerId]) {
        session.players[sock.playerId].leftAt = Date.now();
        broadcast();
      }
    });
    clients.add(sock);
  });

  function broadcast() {
    const frame = makeFrame({ type: "session", session: publicSession(session) });
    for (const c of clients) {
      try { c.write(frame); } catch (e) { /* ignore */ }
    }
    if (onChange) onChange(publicSession(session));
  }

  server.listen(port || 0, () => {
    if (onChange) onChange(publicSession(session));
  });

  return {
    isHost: true,
    applyLocal(action) {
      if (closed) return;
      session.events.push({
        ts: Date.now(),
        playerId: "host",
        playerName: name || "Host",
        action,
      });
      if (session.events.length > MAX_EVENTS) session.events.shift();
      broadcast();
    },
    setPlayerName(n) {
      session.players["host"] = { name: n || "Host", joinedAt: Date.now() };
      broadcast();
    },
    address() {
      return server.address();
    },
    close() {
      closed = true;
      for (const c of clients) { try { c.destroy(); } catch (e) {} }
      try { server.close(); } catch (e) {}
    },
  };
}

function publicSession(session) {
  return {
    meta: session.meta,
    players: session.players,
    events: session.events,
  };
}

function startClient({ host, port, name, onSession, onStatus }) {
  const sock = net.connect(port, host);
  let closed = false;

  const splitter = new LineSplitter((msg) => {
    if (msg.type === "session" && onSession) onSession(msg.session);
  });

  sock.on("connect", () => {
    sock.write(makeFrame({ type: "hello", name }));
    if (onStatus) onStatus("connected");
  });
  sock.on("data", (c) => splitter.push(c));
  sock.on("error", (err) => { if (onStatus) onStatus("error: " + err.message); });
  sock.on("close", () => { if (!closed && onStatus) onStatus("disconnected"); });

  return {
    isHost: false,
    send(action) {
      if (closed) return;
      try { sock.write(makeFrame({ type: "action", action })); } catch (e) {}
    },
    setPlayerName(n) {
      try { sock.write(makeFrame({ type: "hello", name: n })); } catch (e) {}
    },
    close() {
      closed = true;
      try { sock.destroy(); } catch (e) {}
    },
  };
}

module.exports = { startHost, startClient, makeSession, makeFrame, LineSplitter, publicSession, MAX_EVENTS };
