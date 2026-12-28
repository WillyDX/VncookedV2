import { PeerRoomAPI } from "./PeerRoomAPI.js";
import { makePacket, applyPacket } from "../systems/serialize/index.js";
import { liveParts } from "../systems/PhysicsSystem.js";
import { context } from "../engine/context.js";

/* =============================================================================
   session.js — connects the transport (PeerRoomAPI) to the engine.
   One entry point: startSession(roomName, options)
   (call it again with another room name to switch rooms)

   - sends makePacket() on an interval, applies incoming packets
   - host greets new peers with a full snapshot
   - host takeover: losing the host = rejoin the same room, keep the world
   - authority takeover: the host claims parts of players who left
   ============================================================================= */

const GRACE_MS = 3000; // after a takeover, how long others get to reconnect

// Identity comes from the transport, and exists before we ever join,
// so parts spawned at any time can claim NetworkOwner.
context.playerId = PeerRoomAPI.getState().playerId;
context.peerId = null;
context.isHost = false;

let room = null;
let started = false;
let rejoining = false;
let wasRejoin = false;
let leaving = false;      // true while WE are leaving on purpose (no takeover!)
let clearOnJoinOpt = true;

function send(packet) {
  if (packet) PeerRoomAPI.sendData(packet);
}

// Give every live part whose owner passes `test` to us (replicates as a normal "set")
function claim(test) {
  for (const part of liveParts) {
    if (part._props.NetworkOwner === context.playerId) continue;
    if (test(part._props.NetworkOwner)) part.NetworkOwner = context.playerId;
  }
}

// New host after a takeover: claim everything owned by players who didn't come back
function claimAbsent() {
  if (!context.isHost) return;
  const present = new Set(PeerRoomAPI.getState().players);
  claim(owner => !present.has(owner));
}

function rejoin() {
  if (rejoining) return;
  rejoining = true;
  wasRejoin = true;
  PeerRoomAPI.leaveRoom();
  // random delay so every client doesn't grab the host id in the same instant
  setTimeout(() => PeerRoomAPI.joinRoom(room), 200 + Math.random() * 400);
}

// Leave whatever room we're in (on purpose), optionally clear, and join a new one
function enterRoom(roomName) {
  if (PeerRoomAPI.isJoined()) {
    leaving = true;
    PeerRoomAPI.leaveRoom();
  }
  room = roomName;
  rejoining = false;
  wasRejoin = false;

  // Arrive with an empty world: full lifecycle, then drop the queued "destroy" events
  if (clearOnJoinOpt) {
    for (const child of context.world.GetChildren()) child.Destroy();
    makePacket();
  }

  PeerRoomAPI.joinRoom(roomName);
}

/**
 * First call: sets everything up and joins.
 * Later calls: leave the current room and join `roomName` instead.
 */
export function startSession(roomName, { rateMs = 50, clearOnJoin = true } = {}) {
  if (!roomName) return;
  if (started) {
    console.log(`[session] Switching room → ${roomName}`);
    enterRoom(roomName);
    return;
  }
  started = true;
  clearOnJoinOpt = clearOnJoin;

  PeerRoomAPI.onJoined(({ isHost }) => {
    const s = PeerRoomAPI.getState();
    context.peerId = s.peerId;
    context.playerId = s.playerId;
    context.isHost = isHost;
    rejoining = false;
    leaving = false;
    if (isHost && wasRejoin) setTimeout(claimAbsent, GRACE_MS);
  });

  PeerRoomAPI.onLeft(() => {
    context.peerId = null;
    context.isHost = false;
  });

  PeerRoomAPI.onData((packet) => applyPacket(packet));

  // Host: greet each new peer with the full world (flush first so nothing arrives twice)
  PeerRoomAPI.onConnOpen((peerId) => {
    if (!context.isHost) return;
    send(makePacket());
    PeerRoomAPI.sendToPeer(peerId, makePacket({ full: true }));
  });

  // Authority takeover: a player left, the host takes their parts right away
  PeerRoomAPI.onPlayerLeft((pid) => {
    if (context.isHost) claim(owner => owner === pid);
  });

  // Host takeover: we lost the host → rejoin, keep every object
  PeerRoomAPI.onConnClose((peerId) => {
    if (leaving) return;   // we left on purpose: not a host loss
    if (!context.isHost && peerId === `${room}_host`) rejoin();
  });

  // Host id still reserved after a crash, or the host doesn't exist (yet): try again
  PeerRoomAPI.onError((err) => {
    if (leaving) return;
    if (err?.type !== "peer-unavailable" && !rejoining) return;
    rejoining = false;
    setTimeout(rejoin, 1000 + Math.random() * 1000);
  });

  // Send loop. While rejoining, changes pile up (and merge) in the dirty sets instead.
  setInterval(() => {
    if (!PeerRoomAPI.isJoined() || rejoining) return;
    send(makePacket());
  }, rateMs);

  enterRoom(roomName);
}