/**
 * Procedural 3D Titanic Wreck + Abyssal Seabed (`img2threejs` architecture:
 * multi-part THREE.Group, `userData.sculptRuntime`, measured PBR priors from
 * `material-reference.json`, InstancedMesh portholes, 4 raked funnels w/ collapsed #4,
 * twin masts, submarine fiber cable snaking beside the hull).
 *
 * SwANGLE-safe: pure procedural Three.js geometry, zero external assets, full disposal.
 */

import * as THREE from "three";
import { makeMeasuredMaterial } from "../../../core/img2threejsMaterials";

export interface TitanicBuild {
  root: THREE.Group;
  pulseMesh: THREE.Mesh;
  dispose: () => void;
}

export function buildProceduralTitanicWreck3D(): TitanicBuild {
  const root = new THREE.Group();
  root.name = "TitanicWreck3D_3800m";

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(x: T): T => {
    disposables.push(x);
    return x;
  };

  const matHull = track(makeMeasuredMaterial("coating.painted-metal", "#1F2933", { roughness: 0.72, metalness: 0.28, clearcoat: 0.08 }));
  const matRustHull = track(makeMeasuredMaterial("stone.natural", "#5A3525", { roughness: 0.88 }));
  const matSuper = track(makeMeasuredMaterial("coating.painted-metal", "#5E6B75", { roughness: 0.78, metalness: 0.14, clearcoat: 0.0 }));
  const matFunnel = track(makeMeasuredMaterial("coating.painted-metal", "#8C5B32", { roughness: 0.76, metalness: 0.18, clearcoat: 0.05 }));
  const matFunnelTop = track(makeMeasuredMaterial("rubber.matte", "#12161C"));
  const matSteel = track(makeMeasuredMaterial("metal.steel-brushed", "#384654", { roughness: 0.56, metalness: 0.82 }));
  const matSand = track(makeMeasuredMaterial("stone.natural", "#162A34", { roughness: 0.96 }));
  const matCable = track(makeMeasuredMaterial("rubber.matte", "#1E293B"));

  const ship = new THREE.Group();
  ship.name = "titanic_bow_section";
  // Resting slightly heeled on the abyssal plain
  ship.rotation.set(0.06, -0.34, 0.11);
  ship.position.set(0, -0.2, 0);
  root.add(ship);

  // 1. Extruded Steel Bow Hull Profile (iconic Titanic sheer curve)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-2.35, -0.38);
  hullShape.lineTo(1.75, -0.38);
  hullShape.quadraticCurveTo(2.35, -0.30, 2.55, 0.36); // dramatic raked bow
  hullShape.lineTo(1.15, 0.30);
  hullShape.lineTo(-2.35, 0.24);
  hullShape.closePath();

  const hullGeo = track(
    new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.78,
      bevelEnabled: true,
      bevelThickness: 0.09,
      bevelSize: 0.06,
      bevelSegments: 4,
    }),
  );
  hullGeo.translate(0, 0, -0.39);
  const hullMesh = new THREE.Mesh(hullGeo, matHull);
  hullMesh.name = "hull_lower";
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  ship.add(hullMesh);

  // Rust boot-topping skirt
  const rustGeo = track(new THREE.BoxGeometry(4.45, 0.22, 0.96));
  const rust = new THREE.Mesh(rustGeo, matRustHull);
  rust.position.set(-0.08, -0.29, 0);
  rust.name = "hull_rust_band";
  ship.add(rust);

  // 2. Stepped Superstructure / Promenade Decks
  const addDeck = (name: string, x: number, y: number, w: number, h: number, d: number, mat: THREE.Material) => {
    const g = track(new THREE.BoxGeometry(w, h, d));
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, 0);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    ship.add(m);
  };
  addDeck("deck_b", -0.15, 0.42, 3.0, 0.22, 0.80, matSuper);
  addDeck("deck_a", -0.28, 0.62, 2.45, 0.20, 0.72, matSuper);
  addDeck("bridge_wing", 0.84, 0.78, 0.34, 0.16, 0.94, matSuper);

  // 3. Instanced Portholes along starboard hull
  const portholeGeo = track(new THREE.CylinderGeometry(0.032, 0.032, 0.04, 10));
  portholeGeo.rotateX(Math.PI / 2);
  const portholeMat = track(new THREE.MeshBasicMaterial({ color: "#334155" }));
  const portholes = new THREE.InstancedMesh(portholeGeo, portholeMat, 16);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 16; i++) {
    dummy.position.set(-1.9 + i * 0.23, 0.08 + (i > 11 ? (i - 11) * 0.02 : 0), 0.49);
    dummy.updateMatrix();
    portholes.setMatrixAt(i, dummy.matrix);
  }
  portholes.instanceMatrix.needsUpdate = true;
  ship.add(portholes);

  // 4. Iconic Raked Funnels (#1-#2 standing, #3 tilted, #4 broken stub for wreck realism)
  const addFunnel = (x: number, h: number, tiltZ: number, broken: boolean) => {
    const fGroup = new THREE.Group();
    fGroup.position.set(x, 0.70, 0);
    fGroup.rotation.z = -0.14 + tiltZ;
    const fGeo = track(new THREE.CylinderGeometry(0.14, 0.16, h, 20));
    const body = new THREE.Mesh(fGeo, matFunnel);
    body.position.y = h / 2;
    body.castShadow = true;
    fGroup.add(body);
    if (!broken) {
      const capGeo = track(new THREE.CylinderGeometry(0.144, 0.144, 0.19, 20));
      const cap = new THREE.Mesh(capGeo, matFunnelTop);
      cap.position.y = h - 0.08;
      fGroup.add(cap);
    }
    ship.add(fGroup);
  };
  addFunnel(0.45, 0.88, 0.0, false);
  addFunnel(-0.22, 0.84, -0.05, false);
  addFunnel(-0.92, 0.56, -0.28, true);
  addFunnel(-1.55, 0.30, -0.45, true);

  // 5. Foremast + Crow's Nest
  const mastGeo = track(new THREE.CylinderGeometry(0.022, 0.036, 1.45, 10));
  const mast = new THREE.Mesh(mastGeo, matSteel);
  mast.position.set(1.52, 0.96, 0);
  mast.rotation.z = -0.16;
  mast.name = "foremast";
  ship.add(mast);

  const nestGeo = track(new THREE.CylinderGeometry(0.075, 0.06, 0.09, 12));
  const nest = new THREE.Mesh(nestGeo, matSteel);
  nest.position.set(1.57, 1.15, 0);
  nest.name = "crows_nest";
  ship.add(nest);

  // 6. Seabed Sediment Plane
  const seabedGeo = track(new THREE.PlaneGeometry(18, 18, 32, 32));
  const pos = seabedGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, Math.sin(x * 0.65) * 0.16 + Math.cos(y * 0.52) * 0.14 - Math.exp(-(x * x + y * y) * 0.15) * 0.15);
  }
  seabedGeo.computeVertexNormals();
  const seabed = new THREE.Mesh(seabedGeo, matSand);
  seabed.rotation.x = -Math.PI / 2;
  seabed.position.y = -0.58;
  seabed.receiveShadow = true;
  seabed.name = "abyssal_seabed";
  root.add(seabed);

  // 7. Submarine Fiber Optic Cable snaking beside the Titanic wreck
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-4.2, -0.45, 1.55),
    new THREE.Vector3(-1.4, -0.47, 1.22),
    new THREE.Vector3(0.8, -0.46, 1.38),
    new THREE.Vector3(3.8, -0.48, 0.92),
  ]);
  const cableGeo = track(new THREE.TubeGeometry(curve, 48, 0.048, 12, false));
  const cable = new THREE.Mesh(cableGeo, matCable);
  cable.name = "subsea_fiber_cable";
  root.add(cable);

  // Traveling glowing light pulse along the cable
  const pulseGeo = track(new THREE.SphereGeometry(0.11, 16, 16));
  const pulseMat = track(
    new THREE.MeshBasicMaterial({
      color: "#38BDF8",
      transparent: true,
      opacity: 0.95,
    }),
  );
  const pulseMesh = new THREE.Mesh(pulseGeo, pulseMat);
  pulseMesh.position.copy(curve.getPoint(0.25));
  pulseMesh.userData.curve = curve;
  root.add(pulseMesh);

  //img2threejs contract metadata
  root.userData.sculptRuntime = {
    source: "img2threejs-procedural",
    pivots: { bow: [2.4, 0, 0], stern: [-2.3, 0, 0] },
    sockets: { cableMid: [0.8, -0.46, 1.38] },
  };

  return {
    root,
    pulseMesh,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
