import { Peer } from 'peerjs';
import { encode, decode } from '@msgpack/msgpack'; // Run: npm install @msgpack/msgpack

/* =============================================================================
   PeerRoomAPI — the transport layer.
   Everything PeerJS-specific lives here. To swap backends (relay server, Gun…),
   rewrite this file and keep the same public API at the bottom.

   Provides:
   - joinRoom / leaveRoom / sendData / sendToPeer
   - a stable playerId (survives reconnects, unlike the PeerJS id)
   - a player list on the host (playerJoined / playerLeft events)
   - an outbox: packets sent while disconnected are delivered on reconnect
   ============================================================================= */

// ----------------------
// Internal state & Config
// ----------------------
let peer = null;
let isHost = false;
let roomNameGlobal = null;
let hostIdGlobal = null;

// Stable identity: created once, kept across leaveRoom() on purpose
let localPlayerId = crypto.randomUUID();

export const PeerConfig = {
  useMessagePack: true, // Set to false to entirely bypass compression safely
  outboxLimit: 100,     // max packets kept while disconnected (oldest dropped first)
};

const connections = new Map(); // peerId -> DataConnection
const players = new Map();     // host only: peerId -> playerId
let hostConn = null;           // client-side connection to host
const sendQueue = [];          // packets for connections that exist but aren't open yet
const outbox = [];             // packets sent while we had no usable connection at all

// ----------------------
// Event listeners
// ----------------------
const listeners = {
  data: new Set(),         // (data, fromPeerId)
  connOpen: new Set(),     // (peerId)
  connClose: new Set(),    // (peerId)
  playerJoined: new Set(), // (playerId)            host only
  playerLeft: new Set(),   // (playerId)            host only
  joined: new Set(),       // ({ isHost, roomName })
  left: new Set(),         // ()
  error: new Set(),        // (error)
};

function emit(type, ...args) {
  for (const fn of listeners[type]) {
    try { fn(...args); } catch (e) { console.error(`[PeerRoomAPI] ${type} listener failed:`, e); }
  }
}

// Helper to safely format outbound data
function prepareData(data) {
  if (PeerConfig.useMessagePack && typeof data === 'object' && data !== null) {
    return encode(data); // Returns a Uint8Array
  }
  return data;
}

function pushOutbox(formatted) {
  outbox.push(formatted);
  while (outbox.length > PeerConfig.outboxLimit) outbox.shift();
}

function flushOutbox(conn) {
  while (outbox.length) {
    const item = outbox.shift();
    try { conn.send(item); } catch (e) {}
  }
}

// ----------------------
// Connection setup
// ----------------------
function setupConnection(conn) {
  conn.on("open", () => {
    connections.set(conn.peer, conn);

    if (!isHost && conn.peer === hostIdGlobal) {
      hostConn = conn;
    }

    // Host: register the player behind this connection
    if (isHost) {
      const pid = typeof conn.metadata?.playerId === "string" ? conn.metadata.playerId : conn.peer;
      players.set(conn.peer, pid);
      emit("playerJoined", pid);
    }

    emit("connOpen", conn.peer);

    // flush queued messages for this connection
    for (let i = sendQueue.length - 1; i >= 0; i--) {
      const item = sendQueue[i];
      if (item.conn === conn) {
        try { conn.send(item.data); } catch (e) {}
        sendQueue.splice(i, 1);
      }
    }

    // Client: deliver anything sent while we were disconnected
    if (conn === hostConn) flushOutbox(conn);
  });

  conn.on("data", rawData => {
    let processedData = rawData;

    // PeerJS can hand us Uint8Arrays or raw ArrayBuffers
    const isBinary = rawData instanceof Uint8Array || rawData instanceof ArrayBuffer;

    if (isBinary) {
      try {
        const binView = rawData instanceof ArrayBuffer ? new Uint8Array(rawData) : rawData;
        processedData = decode(binView);
      } catch (e) {
        console.error("MessagePack decoding failed, fallback to raw format:", e);
      }
    }

    emit("data", processedData, conn.peer);

    // Host relays to all other clients (raw, unchanged)
    if (isHost) {
      for (const c of connections.values()) {
        if (c !== conn && c.open) {
          try { c.send(rawData); } catch (e) {}
        }
      }
    }
  });

  conn.on("close", () => {
    connections.delete(conn.peer);

    if (!isHost && conn.peer === hostIdGlobal) {
      hostConn = null;
    }

    if (isHost && players.has(conn.peer)) {
      const pid = players.get(conn.peer);
      players.delete(conn.peer);
      emit("playerLeft", pid);
    }

    emit("connClose", conn.peer);
  });

  conn.on("error", err => {
    emit("error", err);
  });
}

// ----------------------
// Public API functions
// ----------------------
function joinRoom(roomName, { playerId } = {}) {
  if (!roomName || peer) return;
  if (typeof playerId === "string" && playerId) localPlayerId = playerId;

  roomNameGlobal = roomName;
  hostIdGlobal = `${roomName}_host`;

  const attemptedPeer = new Peer(hostIdGlobal);
  let switchedToClient = false;

  attemptedPeer.on("open", id => {
    if (id === hostIdGlobal && !switchedToClient) {
      isHost = true;
      peer = attemptedPeer;
      console.log("[PeerRoomAPI] I'm the host");

      peer.on("connection", conn => setupConnection(conn));
      peer.on("error", err => emit("error", err));
      emit("joined", { isHost: true, roomName });
    } else if (!switchedToClient) {
      switchedToClient = true;
      try { attemptedPeer.destroy(); } catch (e) {}
      becomeClient();
    }
  });

  attemptedPeer.on("error", err => {
    if (switchedToClient) return;
    switchedToClient = true;
    try { attemptedPeer.destroy(); } catch (e) {}
    console.log("[PeerRoomAPI] Host id taken, joining as client:", err?.type ?? err);
    becomeClient();
  });
}

function becomeClient() {
  isHost = false;
  peer = new Peer();

  peer.on("open", () => {
    const conn = peer.connect(hostIdGlobal, {
      reliable: true,
      metadata: { playerId: localPlayerId },
    });
    setupConnection(conn);
    emit("joined", { isHost: false, roomName: roomNameGlobal });
  });

  peer.on("connection", conn => setupConnection(conn));
  peer.on("error", err => emit("error", err));
}

function leaveRoom() {
  if (!peer) return;

  for (const conn of connections.values()) {
    try { conn.close(); } catch (e) {}
  }

  connections.clear();
  players.clear();
  sendQueue.length = 0;
  hostConn = null;

  try { peer.destroy(); } catch (e) {}

  peer = null;
  isHost = false;
  roomNameGlobal = null;
  hostIdGlobal = null;
  // localPlayerId and outbox are kept on purpose: they survive a rejoin

  emit("left");
}

function sendData(data) {
  const formattedData = prepareData(data);

  // No usable connection at all: keep it for later
  if (!peer || (!isHost && !hostConn)) {
    pushOutbox(formattedData);
    return false;
  }

  if (isHost) {
    for (const conn of connections.values()) {
      if (conn.open) {
        try { conn.send(formattedData); } catch (e) {}
      } else {
        sendQueue.push({ conn, data: formattedData });
      }
    }
  } else if (hostConn.open) {
    try { hostConn.send(formattedData); } catch (e) {}
  } else {
    sendQueue.push({ conn: hostConn, data: formattedData });
  }

  return true;
}

function sendToPeer(peerId, data) {
  const conn = connections.get(peerId);
  if (conn && conn.open) {
    try { conn.send(prepareData(data)); } catch (e) {}
  }
}

// ----------------------
// State getters
// ----------------------
const getState = () => ({
  isHost,
  roomName: roomNameGlobal,
  peerId: peer?.id ?? null,         // transport address: changes on reconnect
  playerId: localPlayerId,          // identity: stable, use this for ownership
  players: isHost ? [localPlayerId, ...players.values()] : null,
  connectedPeers: Array.from(connections.keys()),
});

const isJoined = () => !!peer;

// ----------------------
// Event subscription helpers
// ----------------------
const on = (type) => (fn) => { listeners[type].add(fn); return () => listeners[type].delete(fn); };

// ----------------------
// Public export
// ----------------------
export const PeerRoomAPI = {
  joinRoom,
  leaveRoom,
  sendData,
  sendToPeer,

  onData:         on("data"),
  onConnOpen:     on("connOpen"),
  onConnClose:    on("connClose"),
  onPlayerJoined: on("playerJoined"),
  onPlayerLeft:   on("playerLeft"),
  onJoined:       on("joined"),
  onLeft:         on("left"),
  onError:        on("error"),

  getState,
  isJoined,
};