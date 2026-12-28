import { context } from "../engine/context.js";

export const liveParts = new Set();
export const colliderToPart = new Map();
const pendingBodies = [];
const pendingJoints = [];

export const PhysicsSystem = {
  
  removeBodyLater(body) { pendingBodies.push(body); },
  removeJointLater(joint) { pendingJoints.push(joint); },
  flushPending() {
    for (const b of pendingBodies) context.physics.removeRigidBody(b); // removes its colliders too
    pendingBodies.length = 0;
    for (const j of pendingJoints) context.physics.removeImpulseJoint(j, true); // We also remove joints and shii
    pendingJoints.length = 0;
  },

  syncMeshes() {
    for (const p of liveParts) {
      if (p.body.isFixed() || p.body.isSleeping()) continue;
      p._syncMesh();
    }
  },
};