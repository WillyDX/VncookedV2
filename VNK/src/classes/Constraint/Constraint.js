import { Instance } from "../../core/Instance.js";
import { registerClass } from "../../core/ClassRegistry.js";
import { context } from "../../engine/context.js";
import { PhysicsSystem } from "../../systems/PhysicsSystem.js";

export class Constraint extends Instance {
  static schema = {
    Name:    { type: "string",      default: "Constraint",replicate: true },
    Part0:   { type: "InstanceRef", default: null, replicate: true },
    Part1:   { type: "InstanceRef", default: null, replicate: true },
    Enabled: { type: "bool",        default: true, replicate: true },
  };

  joint = null;
  _conns = [];

  makeJointData(a, b) { throw new Error(`${this.ClassName} has no joint`); } // subclasses

  onGoLive()  { this._watch(); this._refresh(); }
  onGoHome()  { this._unwatch(); this._teardown(); }
  onDestroy() { this._unwatch(); this._teardown(); }

  onPropertyChanged(k) {
    if (k === "Part0" || k === "Part1") {
      this._teardown();
      if (this._live) { this._unwatch(); this._watch(); }
      this._refresh();
    }
    if (k === "Enabled") { this._teardown(); this._refresh(); }
  }

  _watch() {
    for (const p of [this._props.Part0, this._props.Part1]) {
      if (!p?.IsA("BasePart")) continue;
      this._conns.push(
        p.WentLive.Connect(() => this._refresh()),
        p.WentHome.Connect(() => this._teardown()),
      );
    }
  }

  _unwatch() {
    for (const c of this._conns) c.Disconnect();
    this._conns = [];
  }

  // Build the joint only when EVERYTHING is ready; otherwise wait
  _refresh() {
    const { Part0: a, Part1: b, Enabled } = this._props;
    if (this.joint || !this._live || !Enabled || !a?.body || !b?.body) return;
    this.joint = context.physics.createImpulseJoint(this.makeJointData(a, b), a.body, b.body, true);
    this.joint.setContactsEnabled(false);   // welded parts shouldn't push each other apart
  }

  _teardown() {
    if (!this.joint) return;
    PhysicsSystem.removeJointLater(this.joint);
    this.joint = null;
  }
}
registerClass("Constraint", Constraint);