import { liveParts } from "../PhysicsSystem.js";
import { Instances } from "../../core/Instances.js";
import { context } from "../../engine/context.js";

/* Physics stream: one flat row per owned, awake, non-anchored part.
   [id, px,py,pz, qx,qy,qz,qw, vx,vy,vz, ax,ay,az, asleep]
   Ownership uses context.playerId (stable), never the PeerJS id. */

const sleepSent = new WeakSet();

export function collectPhysics() {
  const out = [];
  for (const part of liveParts) {
    const b = part.body;
    if (part._props.NetworkOwner !== context.playerId || b.isFixed()) continue;

    const asleep = b.isSleeping();
    if (asleep && sleepSent.has(part)) continue;   // one last row when it falls asleep, then silence
    if (asleep) sleepSent.add(part); else sleepSent.delete(part);

    const t = b.translation(), q = b.rotation(), l = b.linvel(), a = b.angvel();
    out.push([part.id, t.x, t.y, t.z, q.x, q.y, q.z, q.w, l.x, l.y, l.z, a.x, a.y, a.z, asleep ? 1 : 0]);
  }
  return out;
}

export function applyPhysics(list) {
  for (const e of list) {
    if (!Array.isArray(e) || e.length !== 15 || !e.slice(1).every(Number.isFinite)) continue; // NaN would poison Rapier
    const part = Instances.get(e[0]);
    if (!part?.body || part._props.NetworkOwner === context.playerId) continue;

    const asleep = e[14] === 1;
    const b = part.body;
    b.setTranslation({ x: e[1], y: e[2], z: e[3] }, !asleep);
    b.setRotation({ x: e[4], y: e[5], z: e[6], w: e[7] }, !asleep);
    if (asleep) {
      b.setLinvel({ x: 0, y: 0, z: 0 }, false);
      b.setAngvel({ x: 0, y: 0, z: 0 }, false);
      b.sleep();                                   // freeze exactly where the owner left it
    } else {
      b.setLinvel({ x: e[8], y: e[9], z: e[10] }, true);
      b.setAngvel({ x: e[11], y: e[12], z: e[13] }, true);
    }
    part._syncMesh();
  }
}