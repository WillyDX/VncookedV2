export const ClassRegistry = {};

export function registerClass(name, cls) {
  if (ClassRegistry[name]) console.warn(`Class ${name} registered twice`);

  const parent = Object.getPrototypeOf(cls);
  const parentSchema = parent.fullSchema ?? {};
  const own = Object.hasOwn(cls, "schema") ? cls.schema : {};

  // Merge per key, so a subclass can override just a default:
  // Part: { Name: { default: "Part" } } keeps Name's replicate flag
  const full = { ...parentSchema };
  for (const [key, def] of Object.entries(own)) {
    full[key] = { ...(parentSchema[key] ?? {}), ...def };
  }

  cls.className = name;
  cls.fullSchema = full;

  // Accessors: only for NEW props (inherited ones come through the prototype chain),
  // and never over a hand-written getter/setter
  for (const [key, def] of Object.entries(own)) {
    if (key in parentSchema) continue;
    if (Object.getOwnPropertyDescriptor(cls.prototype, key)) continue;
    Object.defineProperty(cls.prototype, key, {
      get() { return this._props[key]; },
      set(v) {
        if (def.readOnly) throw new Error(`${name}.${key} is read-only`);
        this._set(key, v);
      },
      configurable: true,
    });
  }

  ClassRegistry[name] = cls;
}

export function getClass(name) {
  return ClassRegistry[name] ?? null;   // ← your old bug: this line was inside a comment
}