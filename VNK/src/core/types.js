export const Types = {
  number:  { copy: v => v, equals: (a, b) => a === b },
  bool:    { copy: v => v, equals: (a, b) => a === b },
  string:  { copy: v => v, equals: (a, b) => a === b },
  Vector3: { copy: v => ({ x: v.x, y: v.y, z: v.z }),
             equals: (a, b) => a.x === b.x && a.y === b.y && a.z === b.z },
  Quaternion: { copy: q => ({ x: q.x, y: q.y, z: q.z, w: q.w }),
                equals: (a, b) => a.x === b.x && a.y === b.y && a.z === b.z && a.w === b.w },
  Color3:  { copy: v => v, equals: (a, b) => a === b },   // hex string for now
  InstanceRef: { copy: v => v, equals: (a, b) => a === b },
};