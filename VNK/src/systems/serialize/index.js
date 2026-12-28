import { collectEvents, applyEvents } from "./events.js";
import { collectPhysics, applyPhysics } from "./physics.js";
import { serialize } from "./documents.js";
import { context } from "../../engine/context.js";

export function makePacket({ full = false } = {}) {
  if (full) {
    // A join snapshot (and a UVMF) = "create" for everything in the world
    const ev = context.world.children.map(c => ["c", context.world.id, serialize(c)]);
    return { v: 1, ev, ph: [] };
  }
  const ev = collectEvents(), ph = collectPhysics();
  return ev.length || ph.length ? { v: 1, ev, ph } : null;
}

export function applyPacket(packet) {
  console.log("packet", packet)
  if (packet?.v !== 1) return;
  if (Array.isArray(packet.ev)) applyEvents(packet.ev);
  if (Array.isArray(packet.ph)) applyPhysics(packet.ph);
}