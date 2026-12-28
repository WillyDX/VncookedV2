import { Signal } from "./Signal.js";
import { context } from "../engine/context.js";
import { Types } from "./types.js";

import { Instances } from "./Instances.js";
import { hooks } from "./hooks.js";


import { registerClass, getClass } from "./ClassRegistry.js";

export class Instance {
  static schema = { Name: { default: "Instance", replicate: true } };

  constructor() {
    this.id = crypto.randomUUID();
    this._props = {};
    for (const [key, def] of Object.entries(this.constructor.fullSchema)) {
      this._props[key] = structuredClone(def.default);
    }
    this._parent = null;
    this.children = [];
    this.attributes = {};
    this._destroyed = false;
    this.Changed = new Signal();
    this.AncestryChanged = new Signal();
  }

  _set(key, value) {
    const def = this.constructor.fullSchema[key];
    const type = Types[def?.type];
    const old = this._props[key];
    if (type ? type.equals(old, value) : old === value) return;
    this._props[key] = type ? type.copy(value) : value;
    this.onPropertyChanged(key, value);
    this.Changed.Fire(key, value);
    hooks.set?.(this, key, def, old, value);
  }


  get Parent() { return this._parent; }
  set Parent(value) {
    if (value === this._parent) return;
    if (this._destroyed) throw new Error(`${this._props.Name} was destroyed`);
    if (value === this || value?.isDescendantOf(this)) throw new Error("Cyclic parent");

    const wasLive = !!this._live;

    if (this._parent) {
      const sibs = this._parent.children;
      sibs.splice(sibs.indexOf(this), 1);
    }
    this._parent = value;
    if (value) value.children.push(this);

    this._ancestryChanged();
    this.Changed.Fire("Parent", value);
    hooks.reparent?.(this, wasLive);
  }

  get id() { return this._id; }
  set id(v) {
  if (this._id) Instances.delete(this._id);
  this._id = v;
  Instances.set(v, this);
  }
  // Internal: don't override. Walks down the tree and calls the hook.
  _ancestryChanged() {
    const w = context.world;
    const shouldBeLive = !!w && (this === w || this.isDescendantOf(w));
    const goingLive = shouldBeLive && !this._live;
    const goingHome = !shouldBeLive && this._live;

    if (goingLive) { this._live = true; this.onGoLive(); }   // self first
    this.onAncestryChanged();
    this.AncestryChanged.Fire();
    for (const child of this.children) child._ancestryChanged();
    if (goingHome) { this.onGoHome(); this._live = false; } // self last
 }

  isDescendantOf(ancestor) {
    for (let p = this._parent; p; p = p._parent) if (p === ancestor) return true;
    return false;
  }

  GetChildren() { return [...this.children]; }
  FindFirstChild(name) { return this.children.find(c => c._props.Name === name) ?? null; }

// Instance.js: replaces your Clone()
Clone() {
  const map = new Map();                       // original → copy
  const root = this._cloneTree(map);
  for (const copy of map.values()) copy._remapRefs(map);
  return root;
}

_cloneTree(map) {
  const c = new this.constructor();
  this._copyPropsTo(c);
  c.attributes = structuredClone(this.attributes);
  map.set(this, c);
  for (const ch of this.children) ch._cloneTree(map).Parent = c;
  return c;
}

_copyPropsTo(c) {
  for (const [k, def] of Object.entries(this.constructor.fullSchema)) {
    const t = Types[def.type];
    c._props[k] = t ? t.copy(this._props[k]) : structuredClone(this._props[k]);
  }
}

_remapRefs(map) {
  for (const [k, def] of Object.entries(this.constructor.fullSchema)) {
    if (def.type === "InstanceRef" && map.has(this._props[k])) {
      this._props[k] = map.get(this._props[k]);   // point at the copy instead
    }
  }
}

  Destroy() {
    if (this._destroyed) return;
    for (const child of [...this.children]) child.Destroy();
    this.Parent = null;
    this._destroyed = true;            // after Parent = null, or the guard blocks it
    this.onDestroy();
    this.Changed.DisconnectAll();
    this.AncestryChanged.DisconnectAll();
    Instances.delete(this._id);
  }

  // Hooks for subclasses
  onPropertyChanged(key, value) {}
  onAncestryChanged() {}
  onDestroy() {}
    onGoLive() {}
    onGoHome() {}
    onCloned() {}

  get ClassName() { return this.constructor.className; }
  IsA(name) { const c = getClass(name); return !!c && this instanceof c; }

  static new(className, parent) {           // Roblox-style: Instance.new("Part", world)
    const cls = getClass(className);
    if (!cls) throw new Error(`Unknown class ${className}`);
    const inst = new cls();
    if (parent) inst.Parent = parent;
    return inst;
  }
}

registerClass("Instance", Instance); //Same as old Vncooked, guess someone always returs where they're happier
//Registers the class with the class registry, the string is the UCID or the Unique class identifier, think of it like a name becuase it is