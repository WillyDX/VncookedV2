// engine/Engine.js
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { context } from "./context.js";
import { Instance } from "../core/Instance.js";
import { PhysicsSystem } from "../systems/PhysicsSystem.js";
let gsun = null;
export const Engine = {
  async start() {
    await RAPIER.init();
    context.RAPIER = RAPIER;
    context.physics = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

    context.scene = new THREE.Scene();
    context.camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 1000);
    context.camera.position.set(0, 5, 10);
    context.renderer = new THREE.WebGLRenderer({ antialias: true });
    context.renderer.setSize(innerWidth, innerHeight);
    context.renderer.shadowMap.enabled = true;
    document.body.appendChild(context.renderer.domElement);

    context.scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1));
    //Here we configure shadows for the sun, the sun's tuff so that's why we do it
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(5, 10, 5);
    sun.castShadow = true; // Because of three.js being ahh cast shadow and receive shadow are off by default for every mesh, take that into account if you're gonna write your own classes you dumbass
    sun.shadow.mapSize.width = 1024; //We're being generous here
    sun.shadow.mapSize.height = 1024;
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 1000;
    let d = 25; // Here we set the shadow camera dimensions, think of D as the half extents of the box around the camera the shadows are calculated in
    //(If we ever make d dynamic the shadowmap's resolution should change because if we don't do that shadows will be pixelated and bad and dookie)
    //(you can do this with a simple rule of three "if d=50 --- res = 1024 then d=100 --- res = 2048")
    //(We're not doing it right now because buttocks)
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    context.scene.add(sun);
    gsun = sun; // Assign to the global variable
    const sunOffset = new THREE.Vector3(50, 100, 50);
    addEventListener("resize", () => {
      context.camera.aspect = innerWidth / innerHeight;
      context.camera.updateProjectionMatrix();
      context.renderer.setSize(innerWidth, innerHeight);
    });

    context.world = new Instance();          // set physics/scene BEFORE this
    context.world.Name = "World";
    context.world.id = "world";
    context.world._ancestryChanged();

    context.peerId = null // We'll set ts in peerRoomAPI o algo
    return this;
  },

  run() {
    const STEP = 1 / 60;
    let acc = 0, last = performance.now();
    context.renderer.setAnimationLoop((now) => {
      acc += Math.min((now - last) / 1000, 0.1);
      last = now;
      while (acc >= STEP) {
        PhysicsSystem.flushPending();        // safe point: nothing is iterating
        context.physics.step();
        acc -= STEP;
      }
      PhysicsSystem.syncMeshes();
      context.renderer.render(context.scene, context.camera);
      //He-lo everyone
      //This is the heart of the engine, the best place to, well, place code you want to be executed periodically
      //Don't thinks of this as an update loop, infact, you should use events for that in your scripts
      //Think of this as where you'd want to place something if you're fundamentally changing the engine for your own stuff
      const sunOffset = new THREE.Vector3(50, 100, 50);
      //This code moves the sun to the camera, this is so global shadows can be a thing
      gsun.target.position.copy(context.camera.position);
      gsun.position.copy(context.camera.position).add(sunOffset);
    });
  },
};