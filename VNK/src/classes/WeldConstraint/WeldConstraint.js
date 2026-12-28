import * as THREE from "three";
import { Constraint } from "../Constraint/Constraint.js";
import { registerClass } from "../../core/ClassRegistry.js";
import { context } from "../../engine/context.js";

const q = (r) => new THREE.Quaternion(r.x, r.y, r.z, r.w);

export class WeldConstraint extends Constraint {
  static schema = { Name: { type: "string", default: "WeldConstraint",replicate: true } };

  makeJointData(a, b) {
    const p0 = a.body.translation(), p1 = b.body.translation();
    const inv0 = q(a.body.rotation()).invert();
    // Part1's position and rotation as seen from Part0
    const off = new THREE.Vector3(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z).applyQuaternion(inv0);
    const rot = inv0.clone().multiply(q(b.body.rotation()));
    return context.RAPIER.JointData.fixed(
      { x: off.x, y: off.y, z: off.z }, { x: rot.x, y: rot.y, z: rot.z, w: rot.w },
      { x: 0, y: 0, z: 0 },             { x: 0, y: 0, z: 0, w: 1 },
    );
  }
}
registerClass("WeldConstraint", WeldConstraint);