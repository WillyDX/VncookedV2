import * as THREE from "three";
import { Instance } from "../../core/Instance.js";
import { registerClass } from "../../core/ClassRegistry.js";
import { context } from "../../engine/context.js";
import { PhysicsSystem, liveParts, colliderToPart } from "../../systems/PhysicsSystem.js";
import { Signal } from "../../core/Signal.js";

export class BasePart extends Instance {
  static schema = {
    Name:         { type: "string",     default: "BasePart", replicate: true },
    Position:     { type: "Vector3",    default: { x: 0, y: 0, z: 0 }, replicate: true },
    Rotation:     { type: "Quaternion", default: { x: 0, y: 0, z: 0, w: 1 }, replicate: true },
    Size:         { type: "Vector3",    default: { x: 4, y: 1, z: 2 }, replicate: true },
    Anchored:     { type: "bool",       default: false, replicate: true },
    CanCollide:   { type: "bool",       default: true,  replicate: true },
    Friction:     { type: "number",     default: 0.5,   replicate: true },
    Elasticity:   { type: "number",     default: 0,     replicate: true },
    Density:      { type: "number",     default: 1,     replicate: true },
    Color:        { type: "Color3",     default: "#a3a2a5", replicate: true },
    Transparency: { type: "number",     default: 0,     replicate: true },
    NetworkOwner: { type: "string", default: "", replicate: true },
    CastShadow :  { type: "bool", default: true, replicate: true},
    ReceiveShadow:{ type: "bool", default: true, replicate: true},
  };
  constructor() {
    super();
    //GoLive and GoHome signals for stuff to use, you can use these to attach sutff to stuff as soon at it gets a rigid body (Or if it's changed)
    this.WentLive = new Signal();
    this.WentHome = new Signal();
  }

  body = null; collider = null; mesh = null;

  // Subclasses implement these
  makeGeometry() { throw new Error(`${this.ClassName} has no geometry`); }
  makeColliderDesc(size) { throw new Error(`${this.ClassName} has no collider`); }
  meshScale() { return this._props.Size; }

  onGoLive() {
    if (!this._props.NetworkOwner) this._props.NetworkOwner = context.playerId;
    const R = context.RAPIER, p = this._props;
    const desc = (p.Anchored ? R.RigidBodyDesc.fixed() : R.RigidBodyDesc.dynamic())
      .setTranslation(p.Position.x, p.Position.y, p.Position.z)
      .setRotation(p.Rotation);
    this.body = context.physics.createRigidBody(desc);
    this._buildCollider();

    this.mesh = new THREE.Mesh(this.makeGeometry(), new THREE.MeshStandardMaterial());
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this._applyVisuals();
    const s = this.meshScale();
    this.mesh.scale.set(s.x, s.y, s.z);
    context.scene.add(this.mesh);
    this._syncMesh();
    liveParts.add(this);
  }

  onGoHome() {
    // 1. Save simulated state back into the data
    this._props.Position = { ...this.body.translation() };
    this._props.Rotation = { ...this.body.rotation() };
    // 2. Disconnect from the world immediately
    liveParts.delete(this);
    colliderToPart.delete(this.collider.handle);
    context.scene.remove(this.mesh);
    this.mesh.material.dispose();             // geometry is shared: never dispose it
    // 3. Rapier removal happens at the safe point
    PhysicsSystem.removeBodyLater(this.body);
    this.body = this.collider = this.mesh = null;
  }

  _buildCollider() {
    const p = this._props;
    if (this.collider) {
      colliderToPart.delete(this.collider.handle);
      context.physics.removeCollider(this.collider, true);
    }
    const d = this.makeColliderDesc(p.Size)
      .setSensor(!p.CanCollide).setFriction(p.Friction)
      .setRestitution(p.Elasticity).setDensity(p.Density);
    this.collider = context.physics.createCollider(d, this.body);
    colliderToPart.set(this.collider.handle, this);
  }

  _syncMesh() {
    const t = this.body.translation(), r = this.body.rotation();
    this.mesh.position.set(t.x, t.y, t.z);
    this.mesh.quaternion.set(r.x, r.y, r.z, r.w);
  }
  
  _set(k, v) {
  if (this.body && (k === "Position" || k === "Rotation")) this._props[k] = this[k]; // refresh first
  super._set(k, v);
  }
  
_applyVisuals() {
  const m = this.mesh.material, p = this._props;
  m.color.set(p.Color);
  m.transparent = p.Transparency > 0;
  m.opacity = 1 - p.Transparency;
  this.mesh.castShadow = p.CastShadow;
  if (this.mesh.receiveShadow !== p.ReceiveShadow) {
    this.mesh.receiveShadow = p.ReceiveShadow;
    m.needsUpdate = true;     // three.js must recompile the shader when this flips
  }
}
  // BasePart.js
  _copyPropsTo(c) {
  super._copyPropsTo(c);
  if (this.body) { c._props.Position = this.Position; c._props.Rotation = this.Rotation; }
  }
  // While live, the body is the source of truth
  get Position() { return this.body ? { ...this.body.translation() } : { ...this._props.Position }; }
  set Position(v) { this._set("Position", v); }
  get Rotation() { return this.body ? { ...this.body.rotation() } : { ...this._props.Rotation }; }
  set Rotation(v) { this._set("Rotation", v); }

  onPropertyChanged(k, v) {
    if (!this.body) return;
    const R = context.RAPIER;
    switch (k) {
      case "Position":   this.body.setTranslation(v, true); this._syncMesh(); break;
      case "Rotation":   this.body.setRotation(v, true);    this._syncMesh(); break;
      case "Anchored":   this.body.setBodyType(v ? R.RigidBodyType.Fixed : R.RigidBodyType.Dynamic, true); break;
      case "CanCollide": this.collider.setSensor(!v); break;
      case "Friction":   this.collider.setFriction(v); break;
      case "Elasticity": this.collider.setRestitution(v); break;
      case "Density":    this.collider.setDensity(v); break;
      case "Size": {
        this._buildCollider();
        const s = this.meshScale();
        this.mesh.scale.set(s.x, s.y, s.z);
        break;
      }
      case "Color": case "Transparency": case "CastShadow": case "ReceiveShadow": this._applyVisuals(); 
      break;
    }
  }

}
registerClass("BasePart", BasePart);