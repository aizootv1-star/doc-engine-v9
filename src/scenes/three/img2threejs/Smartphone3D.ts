/**
 * Procedural 3D Smartphone Hero (`img2threejs` architecture: multi-part THREE.Group,
 * `userData.sculptRuntime` sockets/pivots, rounded ExtrudeGeometry bevelled frame,
 * measured PBR priors from `material-reference.json`, crisp CanvasTexture OLED screen).
 *
 * SwANGLE-safe: zero `MeshPhysicalMaterial.transmission`, zero external textures, full disposal.
 */

import * as THREE from "three";
import { makeMeasuredMaterial } from "../../../core/img2threejsMaterials";

export interface SmartphoneBuild {
  root: THREE.Group;
  screenTexture: THREE.CanvasTexture;
  drawScreen: (state: { scrollY: number; msgPop: number; upiPop: number; offline?: boolean }) => void;
  dispose: () => void;
}

function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

function drawRounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function buildProceduralSmartphone3D(): SmartphoneBuild {
  const root = new THREE.Group();
  root.name = "Smartphone3D_Hero";

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(x: T): T => {
    disposables.push(x);
    return x;
  };

  // Measured img2threejs PBR materials
  const matTitanium = track(makeMeasuredMaterial("metal.aluminum", "#2A3544", { roughness: 0.26, metalness: 0.92 }));
  const matBezel = track(makeMeasuredMaterial("plastic.glossy", "#0A0F17", { roughness: 0.22, clearcoat: 0.85 }));
  const matBackGlass = track(makeMeasuredMaterial("coating.painted-metal", "#0F1E2E", { roughness: 0.34, clearcoat: 0.9 }));
  const matLensRing = track(makeMeasuredMaterial("metal.steel-polished", "#94A3B8"));
  const matLensDark = track(makeMeasuredMaterial("plastic.glossy", "#050911", { roughness: 0.08, clearcoat: 1.0 }));
  const matButton = track(makeMeasuredMaterial("metal.steel-brushed", "#475569"));
  const matPort = track(makeMeasuredMaterial("rubber.matte", "#020617"));

  const W = 1.62;
  const H = 3.24;
  const D = 0.16;

  // 1. Chamfered Aluminum/Titanium Frame (`ExtrudeGeometry`)
  const frameGeo = track(
    new THREE.ExtrudeGeometry(roundedRectShape(W, H, 0.24), {
      depth: D,
      bevelEnabled: true,
      bevelThickness: 0.032,
      bevelSize: 0.028,
      bevelSegments: 5,
      curveSegments: 16,
    }),
  );
  frameGeo.center();
  const chassis = new THREE.Mesh(frameGeo, matTitanium);
  chassis.name = "chassis_frame";
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  root.add(chassis);

  // 2. Front Black Glass Bezel Plate
  const bezelGeo = track(new THREE.ExtrudeGeometry(roundedRectShape(W - 0.06, H - 0.06, 0.20), { depth: 0.018, bevelEnabled: false, curveSegments: 16 }));
  bezelGeo.center();
  const bezel = new THREE.Mesh(bezelGeo, matBezel);
  bezel.position.z = D / 2 + 0.028;
  bezel.name = "front_bezel";
  root.add(bezel);

  // 3. Dynamic OLED Screen (`CanvasTexture` in sRGB)
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;
  const screenTexture = track(new THREE.CanvasTexture(canvas));
  screenTexture.colorSpace = THREE.SRGBColorSpace;
  screenTexture.anisotropy = 4;

  const screenGeo = track(new THREE.PlaneGeometry(W - 0.18, H - 0.20));
  const screenMat = track(
    new THREE.MeshBasicMaterial({
      map: screenTexture,
      toneMapped: false,
    }),
  );
  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.position.z = D / 2 + 0.039;
  screenMesh.name = "oled_display";
  root.add(screenMesh);

  // 4. Subtle front glass specular sheen overlay (additive soft band)
  const sheenGeo = track(new THREE.PlaneGeometry(W - 0.14, H - 0.16));
  const sheenMat = track(
    new THREE.MeshStandardMaterial({
      color: "#7DD3FC",
      transparent: true,
      opacity: 0.06,
      roughness: 0.05,
      metalness: 0.9,
      envMapIntensity: 1.6,
      depthWrite: false,
    }),
  );
  const sheen = new THREE.Mesh(sheenGeo, sheenMat);
  sheen.position.z = D / 2 + 0.044;
  root.add(sheen);

  // 5. Dynamic Island / Front Camera Cutout
  const islandGeo = track(new THREE.ExtrudeGeometry(roundedRectShape(0.42, 0.105, 0.052), { depth: 0.012, bevelEnabled: false, curveSegments: 12 }));
  islandGeo.center();
  const island = new THREE.Mesh(islandGeo, matPort);
  island.position.set(0, H / 2 - 0.24, D / 2 + 0.046);
  island.name = "dynamic_island";
  root.add(island);

  // 6. Side Hardware Buttons (Power + Vol Up/Down + Action)
  const addBtn = (name: string, x: number, y: number, bh: number) => {
    const g = track(new THREE.BoxGeometry(0.042, bh, 0.056));
    const m = new THREE.Mesh(g, matButton);
    m.position.set(x, y, 0);
    m.name = name;
    root.add(m);
  };
  addBtn("btn_power", W / 2 + 0.034, 0.56, 0.36);
  addBtn("btn_action", -W / 2 - 0.034, 0.92, 0.15);
  addBtn("btn_vol_up", -W / 2 - 0.034, 0.54, 0.26);
  addBtn("btn_vol_down", -W / 2 - 0.034, 0.18, 0.26);

  // 7. Bottom USB-C Port & Speaker Grille Dots (InstancedMesh)
  const portGeo = track(new THREE.BoxGeometry(0.24, 0.04, 0.072));
  const port = new THREE.Mesh(portGeo, matPort);
  port.position.set(0, -H / 2 - 0.018, 0);
  port.name = "usbc_port";
  root.add(port);

  const holeGeo = track(new THREE.CylinderGeometry(0.018, 0.018, 0.05, 8));
  const holes = new THREE.InstancedMesh(holeGeo, matPort, 8);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 4; i++) {
    dummy.position.set(0.26 + i * 0.085, -H / 2 - 0.018, 0);
    dummy.updateMatrix();
    holes.setMatrixAt(i, dummy.matrix);
    dummy.position.set(-0.26 - i * 0.085, -H / 2 - 0.018, 0);
    dummy.updateMatrix();
    holes.setMatrixAt(i + 4, dummy.matrix);
  }
  holes.instanceMatrix.needsUpdate = true;
  root.add(holes);

  // 8. Rear Camera Bump + Dual Lenses (visible on orbital tilt!)
  const rearGroup = new THREE.Group();
  rearGroup.name = "rear_camera_module";
  const backGeo = track(new THREE.ExtrudeGeometry(roundedRectShape(W - 0.08, H - 0.08, 0.20), { depth: 0.016, bevelEnabled: false, curveSegments: 14 }));
  backGeo.center();
  const backPlate = new THREE.Mesh(backGeo, matBackGlass);
  backPlate.position.z = -D / 2 - 0.028;
  rearGroup.add(backPlate);

  const bumpGeo = track(new THREE.ExtrudeGeometry(roundedRectShape(0.68, 0.68, 0.14), { depth: 0.06, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 3 }));
  bumpGeo.center();
  const bump = new THREE.Mesh(bumpGeo, matTitanium);
  bump.position.set(-0.34, H / 2 - 0.56, -D / 2 - 0.06);
  rearGroup.add(bump);

  [
    [-0.50, H / 2 - 0.40],
    [-0.50, H / 2 - 0.72],
    [-0.18, H / 2 - 0.56],
  ].forEach(([lx, ly], idx) => {
    const rGeo = track(new THREE.TorusGeometry(0.11, 0.022, 10, 24));
    const ring = new THREE.Mesh(rGeo, matLensRing);
    ring.position.set(lx, ly, -D / 2 - 0.105);
    ring.name = `camera_ring_${idx}`;
    rearGroup.add(ring);
    const lGeo = track(new THREE.CylinderGeometry(0.095, 0.095, 0.03, 20));
    lGeo.rotateX(Math.PI / 2);
    const lens = new THREE.Mesh(lGeo, matLensDark);
    lens.position.set(lx, ly, -D / 2 - 0.098);
    rearGroup.add(lens);
  });
  root.add(rearGroup);

  // Runtime hierarchy metadata per img2threejs action-ready contract
  root.userData.sculptRuntime = {
    source: "img2threejs-procedural",
    pivots: { center: [0, 0, 0] },
    sockets: {
      screenCenter: [0, 0, D / 2 + 0.04],
      diveTarget: [0, 0.1, D / 2 + 0.04],
    },
    bounds: { width: W, height: H, depth: D },
  };

  const drawScreen: SmartphoneBuild["drawScreen"] = ({ scrollY, msgPop, upiPop, offline = false }) => {
    // Deep OLED background
    ctx.fillStyle = offline ? "#020305" : "#040D16";
    ctx.fillRect(0, 0, 512, 1024);

    if (offline) {
      ctx.fillStyle = "#180507";
      drawRounded(ctx, 48, 360, 416, 260, 28);
      ctx.fill();
      ctx.strokeStyle = "#C8321A";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = "#EF4444";
      ctx.font = "bold 56px monospace";
      ctx.textAlign = "center";
      ctx.fillText("NO SIGNAL", 256, 485);
      ctx.fillStyle = "#94A3B8";
      ctx.font = "bold 24px monospace";
      ctx.fillText("SUBSEA LINK DOWN", 256, 540);
      screenTexture.needsUpdate = true;
      return;
    }

    // Reel cards scrolling vertically
    const cards = [
      { c0: "#0284C7", c1: "#082F49", tag: "REEL #1 · LIVE", title: "Deep Sea Fiber", sub: "99% Data Under Oceans" },
      { c0: "#0F766E", c1: "#042F2E", tag: "REEL #2 · NEXT", title: "Loading Video...", sub: "Via 17mm Glass Core" },
    ];
    cards.forEach((card, i) => {
      const cy = 110 + i * 760 - scrollY;
      const g = ctx.createLinearGradient(0, cy, 0, cy + 720);
      g.addColorStop(0, card.c0);
      g.addColorStop(1, card.c1);
      ctx.fillStyle = g;
      drawRounded(ctx, 22, cy, 468, 720, 32);
      ctx.fill();

      // Subtle glowing wave stripe artwork inside reel
      ctx.strokeStyle = "rgba(186,230,253,0.35)";
      ctx.lineWidth = 4;
      for (let w = 0; w < 3; w++) {
        ctx.beginPath();
        for (let x = 36; x <= 474; x += 20) {
          const y = cy + 280 + w * 46 + Math.sin(x * 0.02 + w + scrollY * 0.02) * 28;
          if (x === 36) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Play badge
      ctx.fillStyle = "rgba(255,255,255,0.2)";
      ctx.beginPath();
      ctx.arc(256, cy + 360, 56, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.moveTo(240, cy + 332);
      ctx.lineTo(286, cy + 360);
      ctx.lineTo(240, cy + 388);
      ctx.closePath();
      ctx.fill();

      // Tag + Titles
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      drawRounded(ctx, 44, cy + 34, 210, 40, 18);
      ctx.fill();
      ctx.fillStyle = "#E0F2FE";
      ctx.font = "bold 20px monospace";
      ctx.textAlign = "left";
      ctx.fillText(card.tag, 60, cy + 61);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 40px sans-serif";
      ctx.fillText(card.title, 44, cy + 628);
      ctx.fillStyle = "#BAE6FD";
      ctx.font = "bold 24px sans-serif";
      ctx.fillText(card.sub, 44, cy + 668);
    });

    // Status bar
    ctx.fillStyle = "#E2E8F0";
    ctx.font = "bold 20px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("9:41", 40, 58);
    ctx.textAlign = "right";
    ctx.fillText("5G · 100%", 472, 58);

    // Message Notification Pop
    if (msgPop > 0.02) {
      const s = Math.min(1, msgPop);
      ctx.save();
      ctx.globalAlpha = s;
      ctx.translate(0, (1 - s) * -36);
      ctx.fillStyle = "rgba(8,18,32,0.96)";
      drawRounded(ctx, 26, 114, 460, 116, 26);
      ctx.fill();
      ctx.strokeStyle = "#38BDF8";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = "#38BDF8";
      ctx.beginPath();
      ctx.arc(82, 172, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#04101A";
      ctx.font = "bold 32px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("R", 82, 183);
      ctx.textAlign = "left";
      ctx.fillStyle = "#7DD3FC";
      ctx.font = "bold 19px monospace";
      ctx.fillText("MESSAGE · DOST", 130, 158);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 28px sans-serif";
      ctx.fillText("Bhai ₹250 bhej de!", 130, 196);
      ctx.restore();
    }

    // UPI Instant Pay Slam Badge (well inside screen!)
    if (upiPop > 0.02) {
      const s = Math.min(1, upiPop);
      ctx.save();
      ctx.globalAlpha = s;
      const cy = 790;
      ctx.fillStyle = "#052E16";
      drawRounded(ctx, 32, cy, 448, 126, 28);
      ctx.fill();
      ctx.strokeStyle = "#22C55E";
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.textAlign = "left";
      ctx.fillStyle = "#86EFAC";
      ctx.font = "bold 20px monospace";
      ctx.fillText("UPI INSTANT PAY", 60, cy + 48);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 46px sans-serif";
      ctx.fillText("₹250 SENT", 60, cy + 98);
      ctx.fillStyle = "#22C55E";
      ctx.beginPath();
      ctx.arc(416, cy + 63, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#052E16";
      ctx.lineWidth = 9;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(400, cy + 64);
      ctx.lineTo(412, cy + 76);
      ctx.lineTo(434, cy + 50);
      ctx.stroke();
      ctx.restore();
    }

    // Home indicator bar
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    drawRounded(ctx, 176, 982, 160, 8, 4);
    ctx.fill();

    screenTexture.needsUpdate = true;
  };

  drawScreen({ scrollY: 0, msgPop: 0, upiPop: 0 });

  return {
    root,
    screenTexture,
    drawScreen,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
