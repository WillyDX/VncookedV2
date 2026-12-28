import { Instance } from "../../core/Instance.js";
import { Instances } from "../../core/Instances.js";
import { getClass } from "../../core/ClassRegistry.js";
import { Types } from "../../core/types.js";

export const FORMAT = "UVMF";
export const VERSION = 1;

/* ------------------------------ value helpers ------------------------------ */

export function copyOf(def, v) {
  const t = Types[def.type];
  return t ? t.copy(v) : structuredClone(v);
}

function isDefault(def, v) {
  if (def.type === "InstanceRef") return v === null;
  const t = Types[def.type];
  return t ? t.equals(v, def.default) : v === def.default;
}

// Live value → plain data (references become ids)
export function encodeValue(def, v) {
  if (def.type === "InstanceRef") return v ? v.id : null;
  return copyOf(def, v);
}

// Plain data → live value (ids become references, if we have them)
export function decodeValue(def, v) {
  if (def.type === "InstanceRef") return Instances.get(v) ?? null;
  return copyOf(def, v);
}

/* --------------------------------- encode ---------------------------------- */

// One instance → one plain entry. Only non-default values are stored.
export function encodeInstance(inst, parentId) {
  const props = {};
  for (const [k, def] of Object.entries(inst.constructor.fullSchema)) {
    const v = encodeValue(def, inst[k]);   // getter: live Position/Rotation for parts
    if (!isDefault(def, def.type === "InstanceRef" ? v : inst[k])) props[k] = v;
  }
  const entry = { id: inst.id, class: inst.ClassName, parent: parentId, props };
  if (Object.keys(inst.attributes).length) entry.attrs = structuredClone(inst.attributes);
  return entry;
}

// Tree → document: flat list, parents always before children
export function serialize(root) {
  const instances = [];
  const walk = (inst, parentId) => {
    instances.push(encodeInstance(inst, parentId));
    for (const c of inst.children) walk(c, inst.id);
  };
  walk(root, null);
  return { format: FORMAT, version: VERSION, root: root.id, instances };
}

/* --------------------------------- decode ---------------------------------- */

// Document → tree. The root comes back home (unparented): the caller decides where it goes.
// Documents can come from other peers, so nothing here trusts the input.
export function deserialize(doc, { freshIds = false } = {}) {
  if (doc?.format !== FORMAT || !Array.isArray(doc.instances)) {
    throw new Error("Not a UVMF document");
  }
  if (doc.version > VERSION) {
    console.warn(`UVMF v${doc.version} is newer than this engine (v${VERSION}), loading anyway`);
  }

  const byId = new Map();   // id in the document → new instance

  // Pass 1: create every instance and fill plain (non-reference) values
  for (const e of doc.instances) {
    if (!e || typeof e !== "object" || byId.has(e.id)) continue;

    let cls = getClass(e.class);
    if (!cls) {
      console.warn(`Unknown class "${e.class}", loading as Instance`);
      cls = Instance;
    }
    const inst = new cls();                      // gets a random id, registered

    if (!freshIds) {
      if (Instances.has(e.id)) console.warn(`Id ${e.id} already exists, using a fresh one`);
      else inst.id = e.id;                       // setter moves the registry entry
    }

    const props = e.props && typeof e.props === "object" ? e.props : {};
    for (const [k, v] of Object.entries(props)) {
      const def = cls.fullSchema[k];
      if (!def || def.type === "InstanceRef") continue;   // unknown prop: ignore / refs: pass 2
      inst._props[k] = copyOf(def, v);
    }
    if (e.attrs && typeof e.attrs === "object") inst.attributes = structuredClone(e.attrs);

    byId.set(e.id, inst);
  }

  // Pass 2: references, now that everything in the document exists
  for (const e of doc.instances) {
    const inst = byId.get(e?.id);
    if (!inst || !e.props) continue;
    for (const [k, v] of Object.entries(e.props)) {
      if (inst.constructor.fullSchema[k]?.type !== "InstanceRef") continue;
      inst._props[k] = byId.get(v) ?? Instances.get(v) ?? null;   // inside the doc, else the live world
    }
  }

  // Pass 3: build the tree (the root stays unparented)
  for (const e of doc.instances) {
    const inst = byId.get(e?.id);
    if (!inst || e.parent == null) continue;
    const parent = byId.get(e.parent);
    if (!parent) continue;
    try {
      inst.Parent = parent;
    } catch (err) {
      console.warn(`Bad parent for ${e.id}:`, err.message);   // cycles from a broken/malicious doc
    }
  }

  // Pass 4: same hook as Clone (welds bind their offsets, etc.)
  for (const inst of byId.values()) inst.onCloned();

  const root = byId.get(doc.root);
  if (!root) throw new Error("UVMF document has no root");
  return root;
}