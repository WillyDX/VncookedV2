// classes/Part/Part.js
import * as THREE from "three";
import { BasePart } from "../BasePart/BasePart.js";
import { registerClass } from "../../core/ClassRegistry.js";
import { context } from "../../engine/context.js";

const BOX_GEO = new THREE.BoxGeometry(1, 1, 1);   // one shared unit cube for every Part

export class Part extends BasePart {
  static schema = {
    Name: { type: "string", default: "Part",replicate: true },
  };

  makeGeometry() {
    return BOX_GEO;
  }

  makeColliderDesc(size) {
    return context.RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2);
  }
}
registerClass("Part", Part);