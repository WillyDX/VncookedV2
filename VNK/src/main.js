import "./classes/loading.js";
import { Engine } from "./engine/Engine.js";
import { Instance } from "./core/Instance.js";
import { context } from "./engine/context.js";
import { PeerRoomAPI } from "./net/PeerRoomAPI.js";
import { startSession } from "./net/session.js";

await Engine.start();
//These are here for testing, but honestly fuck it since the engine is separate from this script and the entirety of this script is here for testing
//This might be replaced if and or when I write a UI API, which will not be soon as it will have to be integrated with three.js for vr to function properly
const id = document.getElementById("id")
const classtospawn  = document.getElementById("class")
const amounttospawn  = document.getElementById("amount")
const Connect  = document.getElementById("Connect")
const Spawn = document.getElementById("tst")


// Templates are local data: EVERY peer builds them, they never replicate
const tpl = Instance.new("Folder");
tpl.Name = "T";
const base = Instance.new("Part", tpl);
base.Name = "Bottom";
base.Size = { x: 3, y: 0.5, z: 0.5 };
base.Position = { x: 0, y: 0.25, z: 0 };
const pole = Instance.new("Part", tpl);
pole.Name = "Pole";
pole.Size = { x: 0.5, y: 2, z: 0.5 };
pole.Position = { x: 0, y: 1.5, z: 0 };
const weld = Instance.new("WeldConstraint", tpl);
weld.Part0 = base;
weld.Part1 = pole;


// The map: ONLY the host builds it, clients get it from the snapshot
// This isn't really how it has to be, you could have a separate script do it, you could even just load it from a file
// But this is a testing scenario, so we don't care about it, you fucking nerd, go back to discord
// You can also load a map and then clear it before loading this, this is what I call a local map, it's cool for lobbies, the rec room loading screen, and being a dumbass
PeerRoomAPI.onJoined(({ isHost }) => {
  if (!isHost) return;
  const floor = Instance.new("Part");
  floor.Size = { x: 50, y: 1, z: 50 };
  floor.Position = { x: 0, y: -0.5, z: 0 };
  floor.Anchored = true;
  floor.Color = "#4a7c3a";
  floor.Parent = context.world;
});

Connect.addEventListener("click", () => {
  const code = id.value
  startSession(code);
})

Spawn.addEventListener("click", () => {
  if (!PeerRoomAPI.isJoined()) return; //This is not ecessary, we do it so little simmy is not a dumbass and starts spawning in Ts and they fall to the void
  const t = tpl.Clone();
  const dx = Math.random() * 4 - 2; //This is our offset position, it's beat at home by its parents because of using 0-1 randomness
  for (const p of t.GetChildren()) {
    if (!p.IsA("BasePart")) continue;
    const pos = p.Position;
    p.Position = { x: pos.x + dx, y: pos.y + 8, z: pos.z };
  }
  t.Parent = context.world;
  window.last = t;
});

Engine.run();
Object.assign(window, { Instance, context, tpl });