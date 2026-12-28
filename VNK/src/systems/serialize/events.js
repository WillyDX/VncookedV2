import { hooks } from "../../core/hooks.js";
import { Instances } from "../../core/Instances.js";
import { serialize, deserialize, encodeValue, decodeValue } from "./documents.js";

const dirty = new Map(), adds = new Map(), created = new Set(), moved = new Set();
let destroyed = [];
let applying = false;

hooks.set = (inst, key, def, oldV, newV) => {
  if (applying || !inst._live || !def?.replicate) return;
  if (def.merge === "add") {
    if (!adds.has(inst)) adds.set(inst, new Map());
    const m = adds.get(inst);
    m.set(key, (m.get(key) ?? 0) + (newV - oldV));
  } else {
    if (!dirty.has(inst)) dirty.set(inst, new Set());
    dirty.get(inst).add(key);
  }
};

hooks.reparent = (inst, wasLive) => {
  if (applying) return;
  if (inst._live && !wasLive) created.add(inst);
  else if (!inst._live && wasLive) {
    if (!created.delete(inst)) destroyed.push(inst.id); // spawned + removed in one tick: say nothing
  }
  else if (inst._live) moved.add(inst);
};

const createdAncestor = (inst) => {
  for (let p = inst.Parent; p; p = p.Parent) if (created.has(p)) return true;
  return false;
};

export function collectEvents() {
  const out = [];
  for (const i of created) {
    if (i._live && !createdAncestor(i)) out.push(["c", i.Parent.id, serialize(i)]);
  }
  for (const i of moved) {
    if (i._live && !created.has(i)) out.push(["p", i.id, i.Parent.id]);
  }
  for (const [i, keys] of dirty) {
    if (!i._live || created.has(i)) continue;
    const schema = i.constructor.fullSchema;
    for (const k of keys) out.push(["s", i.id, k, encodeValue(schema[k], i[k])]);
  }
  for (const [i, m] of adds) {
    if (!i._live || created.has(i)) continue;
    for (const [k, d] of m) out.push(["a", i.id, k, d]);
  }
  for (const id of destroyed) out.push(["d", id]);

  created.clear(); moved.clear(); dirty.clear(); adds.clear(); destroyed = [];
  return out;
}

export function applyEvents(list) {
  applying = true;
  try {
    for (const ev of list) {
      const inst = Instances.get(ev[1]);
      switch (ev[0]) {
        case "c": {                                   // ev[1] = parent id here
          const doc = ev[2];
          if (!inst || Instances.has(doc.root)) break; // unknown parent, or already have it
          deserialize(doc).Parent = inst;
          break;
        }
        case "p": {
          const parent = Instances.get(ev[2]);
          if (inst && parent) inst.Parent = parent;
          break;
        }
        case "s": {
          const def = inst?.constructor.fullSchema[ev[2]];
          if (!def || def.readOnly) break;            // untrusted peer: only known, writable props
          inst._set(ev[2], decodeValue(def, ev[3]));
          break;
        }
        case "a": {
          const def = inst?.constructor.fullSchema[ev[2]];
          if (def?.merge !== "add" || !Number.isFinite(ev[3])) break;
          inst._set(ev[2], inst._props[ev[2]] + ev[3]);
          break;
        }
        case "d":
          inst?.Destroy();
          break;
      }
    }
  } finally {
    applying = false;
  }
}