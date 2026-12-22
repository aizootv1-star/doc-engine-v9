import React, { useEffect, useMemo, useState } from "react";
import {
  AbsoluteFill,
  Easing,
  continueRender,
  delayRender,
  interpolate,
  random,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import * as THREE from "three";
import { ensureV9Fonts, V9_FONTS } from "../../core/fonts";
import { HinglishText } from "../../core/HinglishTypography";
import {
  DEFAULT_STUDIO_HDRI,
  PhysicalWorld3D,
  RoundedBevelBox,
  WaveRibbon3D,
} from "../../core/PhysicalWorld3D";

export interface SubseaCableShort60sProps {
  hdriPath?: string;
}

type WordTiming = [string, number, number];

// Exact edge-tts (hi-IN-MadhurNeural, rate=+16%) word boundaries shifted +0.25s to match mix master.
const VO_WORDS: WordTiming[] = [
  ["दुनिया", 0.34, 0.69], ["का", 0.69, 0.85], ["99", 0.85, 1.4], ["प्रतिशत", 1.42, 1.93],
  ["इंटरनेट", 1.98, 2.43], ["सैटेलाइट", 2.43, 3.0], ["से", 3.0, 3.18], ["नहीं", 3.18, 3.58],
  ["समुद्र", 3.79, 4.2], ["के", 4.21, 4.36], ["नीचे", 4.36, 4.72], ["एक", 4.78, 4.99],
  ["पतले", 4.99, 5.31], ["तार", 5.35, 5.59], ["से", 5.59, 5.75], ["चलता", 5.77, 6.14],
  ["है", 6.14, 6.41],
  ["गहरे", 7.54, 7.86], ["समुद्र", 7.86, 8.27], ["में", 8.27, 8.45], ["यह", 8.45, 8.65],
  ["केबल", 8.67, 9.04], ["सिर्फ़", 9.04, 9.35], ["17", 9.35, 9.71], ["से", 9.71, 9.92],
  ["21", 10.0, 10.43], ["मिलीमीटर", 10.43, 10.95], ["की", 10.95, 11.1], ["होती", 11.12, 11.44],
  ["है", 11.44, 11.66], ["एक", 11.91, 12.09], ["गार्डन", 12.09, 12.48], ["पाइप", 12.49, 12.8],
  ["जितनी", 12.82, 13.26],
  ["अंदर", 14.12, 14.4], ["स्टील", 14.4, 14.75], ["कॉपर", 14.82, 15.22], ["और", 15.4, 15.57],
  ["बीच", 15.57, 15.92], ["में", 15.93, 16.13], ["125", 16.2, 17.11], ["माइक्रोन", 17.11, 17.58],
  ["का", 17.62, 17.76], ["काँच", 17.76, 18.12], ["जिसके", 18.2, 18.58], ["9", 18.58, 18.77],
  ["माइक्रोन", 18.77, 19.27], ["कोर", 19.29, 19.51], ["में", 19.53, 19.69], ["लेज़र", 19.69, 20.0],
  ["डेटा", 20.0, 20.3], ["दौड़ता", 20.3, 20.72], ["है", 20.72, 20.99],
  ["और", 22.14, 22.31], ["शार्क", 22.31, 22.68], ["2007", 23.46, 24.34], ["से", 24.34, 24.53],
  ["2014", 24.53, 25.44], ["के", 25.44, 25.62], ["ICPC", 25.68, 26.34], ["डेटा", 26.37, 26.69],
  ["में", 26.69, 26.83], ["शार्क", 26.83, 27.16], ["से", 27.16, 27.35], ["हुए", 27.35, 27.59],
  ["फॉल्ट", 27.59, 27.92], ["थे", 27.94, 28.16], ["शून्य", 28.26, 28.66],
  ["असली", 29.47, 29.77], ["खतरा", 29.78, 30.16], ["हैं", 30.16, 30.39], ["मछली", 30.39, 30.75],
  ["के", 30.78, 30.91], ["जाल", 30.91, 31.27], ["और", 31.33, 31.47], ["शिप", 31.47, 31.74],
  ["एंकर", 31.79, 32.15], ["70", 32.25, 32.66], ["से", 32.66, 32.81], ["86", 32.84, 33.29],
  ["प्रतिशत", 33.29, 33.75], ["खराबी", 33.78, 34.16], ["यही", 34.16, 34.4], ["करते", 34.4, 34.77],
  ["हैं", 34.78, 35.43],
  ["हर", 36.21, 36.4], ["साल", 36.41, 36.72], ["150", 36.72, 37.22], ["से", 37.22, 37.41],
  ["200", 37.42, 37.84], ["बार", 37.84, 38.08], ["कट", 38.09, 38.33], ["हर", 38.43, 38.6],
  ["रिपेयर", 38.6, 39.0], ["में", 39.0, 39.18], ["1", 39.25, 39.44], ["से", 39.44, 39.61],
  ["3", 39.62, 39.86], ["मिलियन", 39.87, 40.22], ["डॉलर", 40.24, 40.57], ["और", 40.67, 40.82],
  ["20", 40.82, 41.13], ["दिन", 41.13, 41.37],
  ["1500", 42.23, 42.89], ["मीटर", 42.89, 43.21], ["तक", 43.21, 43.44], ["ROV", 43.49, 44.0],
  ["काम", 44.01, 44.27], ["करता", 44.3, 44.66], ["है", 44.66, 44.86], ["उससे", 45.11, 45.41],
  ["गहरे", 45.41, 45.73], ["में", 45.73, 45.88], ["ग्रैपल", 45.88, 46.26], ["हुक", 46.26, 46.46],
  ["तार", 46.46, 46.72], ["खींचकर", 46.72, 47.21], ["शिप", 47.21, 47.45], ["पर", 47.46, 47.64],
  ["जोड़ता", 47.64, 48.06], ["है", 48.06, 48.32],
  ["अगली", 49.47, 49.72], ["बार", 49.77, 49.99], ["वीडियो", 49.99, 50.31], ["बिना", 50.31, 50.61],
  ["रुके", 50.61, 50.84], ["चले", 50.89, 51.18], ["याद", 51.42, 51.73], ["रखना", 51.73, 52.11],
  ["15", 52.24, 52.59], ["लाख", 52.59, 52.89], ["किलोमीटर", 52.92, 53.43], ["का", 53.43, 53.59],
  ["समुद्री", 53.59, 54.05], ["जाल", 54.05, 54.31], ["दुनिया", 54.31, 54.61], ["चला", 54.64, 54.89],
  ["रहा", 54.89, 55.15], ["है", 55.38, 55.64],
];

const DEVANAGARI_RE = /[\u0900-\u097F]/;

interface BeatDef {
  id: string;
  start: number;
  end: number;
  tag: string;
  title: string;
  sub: string;
  accent: string;
  bgHex: string;
  camPos: [number, number, number];
  fov: number;
}

const BEATS: BeatDef[] = [
  { id: "b1", start: 0.0, end: 7.05, tag: "01 · GLOBAL INTERNET", title: "99% UNDER THE SEA", sub: "NOT SATELLITES", accent: "#38BDF8", bgHex: "#030A1C", camPos: [0, 0.35, 7.6], fov: 40 },
  { id: "b2", start: 7.05, end: 13.75, tag: "02 · REAL SCALE", title: "17–21 mm CABLE", sub: "GARDEN HOSE THICK", accent: "#38BDF8", bgHex: "#070E1B", camPos: [0.25, 0.5, 6.9], fov: 38 },
  { id: "b3", start: 13.75, end: 21.65, tag: "03 · GLASS PHYSICS", title: "9 µm LASER CORE", sub: "125 µm SILICA CLAD", accent: "#22D3EE", bgHex: "#030916", camPos: [0.0, 0.45, 7.6], fov: 40 },
  { id: "b4", start: 21.65, end: 29.0, tag: "04 · MYTH BUSTED", title: "SHARK BITES: 0", sub: "ICPC 2007–2014 DATA", accent: "#E11D48", bgHex: "#111215", camPos: [0, 0.2, 6.8], fov: 38 },
  { id: "b5", start: 29.0, end: 35.8, tag: "05 · TRUE ENEMY", title: "70–86% ANCHORS", sub: "FISHING & VESSELS", accent: "#F59E0B", bgHex: "#020813", camPos: [0.2, 0.45, 7.2], fov: 40 },
  { id: "b6", start: 35.8, end: 41.8, tag: "06 · YEARLY TOLL", title: "150–200 CUTS / YR", sub: "$1M–$3M · 20–21 DAYS", accent: "#F43F5E", bgHex: "#060B18", camPos: [0, 0.35, 7.6], fov: 40 },
  { id: "b7", start: 41.8, end: 48.95, tag: "07 · DEEP REPAIR", title: "ROV vs GRAPNEL", sub: "1,500 m THRESHOLD", accent: "#38BDF8", bgHex: "#041122", camPos: [0, 0.1, 8.1], fov: 39 },
  { id: "b8", start: 48.95, end: 60.5, tag: "08 · GLOBAL WEB", title: "1.5M+ km FIBER", sub: "CONNECTED BY GLASS", accent: "#F59E0B", bgHex: "#020714", camPos: [0, 0.35, 7.6], fov: 40 },
];

const CABLE_EX_POS: [number, number, number] = [0, 0.08, 0];
const CABLE_EX_ROT: [number, number, number] = [0.22, -0.58, 0.08];

/** Exact R3F PerspectiveCamera projection mirroring PhysicalWorld3D default lookAt(0,0,0). */
function projectWorldPoint(
  localPt: THREE.Vector3,
  groupPos: [number, number, number],
  groupRot: [number, number, number],
  groupScale: number,
  camPos: [number, number, number],
  fovDeg: number,
  w: number,
  h: number,
): { x: number; y: number } {
  const cam = new THREE.PerspectiveCamera(fovDeg, w / h, 0.1, 1000);
  cam.position.set(camPos[0], camPos[1], camPos[2]);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();

  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...groupPos),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(groupRot[0], groupRot[1], groupRot[2], "XYZ")),
    new THREE.Vector3(groupScale, groupScale, groupScale),
  );
  const v = localPt.clone().applyMatrix4(m).project(cam);
  return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h };
}

function useSoftCircleSprite(): THREE.CanvasTexture | null {
  const tex = useMemo(() => {
    if (typeof document === "undefined") return null;
    const size = 64;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(186,230,253,0.68)");
    g.addColorStop(1, "rgba(186,230,253,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(c);
    t.needsUpdate = true;
    return t;
  }, []);
  useEffect(() => () => tex?.dispose(), [tex]);
  return tex;
}

function useEarthTexture(): THREE.CanvasTexture | null {
  const tex = useMemo(() => {
    if (typeof document === "undefined") return null;
    const w = 1024;
    const h = 512;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) return null;

    // Deep bathymetric ocean gradient
    const og = ctx.createLinearGradient(0, 0, 0, h);
    og.addColorStop(0, "#0A2342");
    og.addColorStop(0.5, "#081C38");
    og.addColorStop(1, "#0B2545");
    ctx.fillStyle = og;
    ctx.fillRect(0, 0, w, h);

    // Subtle lat/lon graticule
    ctx.strokeStyle = "rgba(56, 189, 248, 0.14)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Simplified continent polygons (equirectangular [lon, lat])
    const poly = (pts: Array<[number, number]>) => {
      ctx.beginPath();
      pts.forEach(([lon, lat], i) => {
        const px = ((lon + 180) / 360) * w;
        const py = ((90 - lat) / 180) * h;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    };

    ctx.fillStyle = "#1E3A5F";
    ctx.strokeStyle = "#38BDF8";
    ctx.lineWidth = 1.6;
    // North America
    poly([[-165, 65], [-130, 70], [-95, 66], [-72, 48], [-82, 26], [-96, 16], [-112, 22], [-125, 42], [-145, 58]]);
    // South America
    poly([[-78, 10], [-52, 5], [-36, -8], [-44, -24], [-58, -40], [-68, -54], [-74, -36], [-80, -10]]);
    // Greenland
    poly([[-52, 78], [-22, 79], [-24, 62], [-46, 61]]);
    // Europe
    poly([[-10, 38], [2, 52], [18, 66], [38, 66], [42, 46], [24, 38], [6, 40]]);
    // Africa
    poly([[-16, 20], [-6, 35], [22, 33], [36, 28], [50, 12], [40, -12], [28, -32], [14, -32], [8, -4], [-10, 6]]);
    // Asia + India
    poly([[36, 66], [85, 72], [140, 68], [168, 60], [142, 42], [122, 24], [104, 12], [90, 22], [78, 8], [72, 20], [60, 24], [46, 32], [40, 44]]);
    // Australia
    poly([[114, -20], [134, -12], [152, -24], [148, -38], [124, -34]]);
    // Japan / SE islands
    poly([[130, 32], [142, 43], [145, 38], [134, 30]]);
    poly([[105, -6], [124, -6], [120, -10], [104, -8]]);

    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }, []);
  useEffect(() => () => tex?.dispose(), [tex]);
  return tex;
}

function useMetal064() {
  const [maps, setMaps] = useState<{
    map: THREE.Texture | null;
    rough: THREE.Texture | null;
    metal: THREE.Texture | null;
    nor: THREE.Texture | null;
  }>({ map: null, rough: null, metal: null, nor: null });

  useEffect(() => {
    let cancelled = false;
    const loaded: THREE.Texture[] = [];
    const h = delayRender("Subsea Metal064 PBR");
    const loader = new THREE.TextureLoader();

    const loadOne = (name: string, isColor: boolean) =>
      new Promise<THREE.Texture | null>((resolve) => {
        loader.load(
          staticFile(`assets/textures/ambientcg/Metal064/Metal064_1K-JPG_${name}.jpg`),
          (t) => {
            t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
            t.wrapS = THREE.RepeatWrapping;
            t.wrapT = THREE.RepeatWrapping;
            t.repeat.set(2, 2);
            t.anisotropy = 4;
            loaded.push(t);
            resolve(t);
          },
          undefined,
          () => resolve(null),
        );
      });

    Promise.all([
      loadOne("Color", true),
      loadOne("Roughness", false),
      loadOne("Metalness", false),
      loadOne("NormalGL", false),
    ]).then(([map, rough, metal, nor]) => {
      if (cancelled) loaded.forEach((t) => t.dispose());
      else setMaps({ map, rough, metal, nor });
      continueRender(h);
    });
    return () => {
      cancelled = true;
      loaded.forEach((t) => t.dispose());
    };
  }, []);

  return maps;
}

function latLonToVec3(lat: number, lon: number, r: number): THREE.Vector3 {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lon + 180) * Math.PI) / 180;
  return new THREE.Vector3(
    -r * Math.sin(phi) * Math.cos(theta),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(theta),
  );
}

const SUBSEA_ROUTES: Array<[number, number, number, number, string]> = [
  [51, -1, 40.7, -74, "#38BDF8"],    // UK - NYC
  [38, -9, -23, -43, "#22D3EE"],     // Lisbon - Rio
  [19, 72.8, 1.3, 103.8, "#F59E0B"], // Mumbai - Singapore
  [19, 72.8, 25, 55, "#38BDF8"],     // Mumbai - Dubai
  [25, 55, 43, 5, "#22D3EE"],        // Dubai - Marseille
  [1.3, 103.8, 35.7, 139.7, "#38BDF8"], // SG - Tokyo
  [35.7, 139.7, 37.8, -122.4, "#F59E0B"], // Tokyo - SF
  [1.3, 103.8, -33.9, 151.2, "#38BDF8"],  // SG - Sydney
  [-33.9, 18.4, 19, 72.8, "#22D3EE"],     // Cape Town - Mumbai
  [-33.9, 18.4, 51, -1, "#38BDF8"],       // Cape Town - UK
  [40.7, -74, 25.8, -80.2, "#22D3EE"],    // NYC - Miami
  [25.8, -80.2, -23, -43, "#F59E0B"],     // Miami - Rio
  [37.8, -122.4, 21.3, -157.8, "#38BDF8"], // SF - Hawaii
  [21.3, -157.8, -33.9, 151.2, "#22D3EE"], // Hawaii - Sydney
];

const FiberArc3D: React.FC<{
  route: [number, number, number, number, string];
  r: number;
  progress: number;
  golden?: boolean;
  pulseT: number;
}> = ({ route, r, progress, golden, pulseT }) => {
  const [lat1, lon1, lat2, lon2, col] = route;
  const { geo, curve } = useMemo(() => {
    const a = latLonToVec3(lat1, lon1, r);
    const b = latLonToVec3(lat2, lon2, r);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const dist = a.distanceTo(b);
    mid.normalize().multiplyScalar(r + Math.max(0.18, dist * 0.16));
    const c = new THREE.QuadraticBezierCurve3(a, mid, b);
    const tube = new THREE.TubeGeometry(c, 32, golden ? 0.017 : 0.012, 6, false);
    return { geo: tube, curve: c };
  }, [lat1, lon1, lat2, lon2, r, golden]);

  const pulsePos = useMemo(
    () => curve.getPoint(Math.max(0, Math.min(1, pulseT))),
    [curve, pulseT],
  );

  useEffect(() => () => geo.dispose(), [geo]);

  return (
    <group>
      <mesh geometry={geo}>
        <meshBasicMaterial color={golden ? "#FBBF24" : col} transparent opacity={0.85 * progress} />
      </mesh>
      {progress > 0.3 && (
        <mesh position={pulsePos}>
          <sphereGeometry args={[golden ? 0.04 : 0.028, 10, 8]} />
          <meshBasicMaterial color="#FFFFFF" transparent opacity={0.95 * progress} />
        </mesh>
      )}
    </group>
  );
};

const MarineSnow: React.FC<{ tSec: number; color?: string; count?: number }> = ({
  tSec,
  color = "#BAE6FD",
  count = 95,
}) => {
  const sprite = useSoftCircleSprite();
  const geo = useMemo(() => {
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      pos[i * 3 + 0] = (random(`sn-x-${i}`) - 0.5) * 9.5;
      pos[i * 3 + 1] = (random(`sn-y-${i}`) - 0.5) * 8.0;
      pos[i * 3 + 2] = -3.5 + random(`sn-z-${i}`) * 6.5;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return g;
  }, [count]);
  useEffect(() => () => geo.dispose(), [geo]);

  return (
    <points geometry={geo} position={[Math.sin(tSec * 0.25) * 0.22, -((tSec * 0.22) % 1.4) + 0.5, 0]}>
      <pointsMaterial
        map={sprite || undefined}
        color={color}
        size={0.14}
        transparent
        opacity={0.5}
        depthWrite={false}
        sizeAttenuation
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
};

/** BEAT 1 & 6 & 8: 3D Earth Globe with Glowing Subsea Fiber Arcs (or Crimson Fault Nodes in Beat 6) */
const GlobeScene: React.FC<{
  tSec: number;
  mode: "hook" | "faults" | "finale";
  bgHex: string;
}> = ({ tSec, mode, bgHex }) => {
  const earthTex = useEarthTexture();
  const sp = useMemo(() => {
    if (mode === "hook") return interpolate(tSec, [0, 7.05], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    if (mode === "faults") return interpolate(tSec, [35.8, 41.8], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    return interpolate(tSec, [48.95, 60.0], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  }, [mode, tSec]);

  const boomT = mode === "finale" ? Math.max(0, tSec - 52.22) : 0;
  const boomRing = mode === "finale" && boomT > 0 && boomT < 2.2 ? boomT / 2.2 : -1;
  const r = 1.42;
  const yaw =
    mode === "hook"
      ? -1.25 + sp * 1.15
      : mode === "faults"
        ? -0.9 + sp * 1.6
        : -0.6 + sp * 1.85;
  const scaleK =
    mode === "hook"
      ? interpolate(sp, [0, 0.55, 1], [0.88, 0.96, 1.14], { easing: Easing.bezier(0.16, 1, 0.3, 1) })
      : mode === "faults"
        ? 0.72
        : interpolate(tSec, [48.95, 52.15, 52.45, 56.0], [0.88, 0.85, 1.05, 0.94], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: Easing.bezier(0.16, 1, 0.3, 1),
          });
  const yCenter = mode === "faults" ? 0.62 : 0.14;

  // Beat 1 dimmed satellite in upper-right orbit (clear of top-left header!)
  const satX = 1.05 + sp * 0.72;
  const satFade = mode === "hook" ? interpolate(tSec, [2.4, 3.6], [1, 0.22], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 0;

  // Pulsing fault nodes for Beat 6
  const faultPts: Array<[number, number]> = [
    [31, 32], [25, 56], [1.3, 103], [40, -68], [36, 138], [50, -3], [19, 72], [-6, 106],
  ];

  return (
    <group>
      <color attach="background" args={[bgHex]} />
      <fog attach="fog" args={[bgHex, 8.5, 22]} />
      <MarineSnow tSec={tSec} color={mode === "finale" ? "#FDE68A" : "#7DD3FC"} count={85} />
      <ambientLight intensity={0.42} />

      <group position={[0, yCenter, 0]} rotation={[0.26, yaw, -0.1]} scale={scaleK}>
        {/* Earth sphere */}
        <mesh>
          <sphereGeometry args={[r, 64, 48]} />
          <meshStandardMaterial
            map={earthTex || undefined}
            color="#FFFFFF"
            roughness={0.58}
            metalness={0.18}
            emissive="#082F49"
            emissiveIntensity={mode === "finale" ? 0.55 : 0.28}
          />
        </mesh>
        {/* Atmospheric Fresnel glow halo */}
        <mesh scale={1.08}>
          <sphereGeometry args={[r, 40, 32]} />
          <meshBasicMaterial
            color={mode === "finale" ? "#F59E0B" : mode === "faults" ? "#E11D48" : "#38BDF8"}
            transparent
            opacity={mode === "finale" && tSec >= 52.2 ? 0.24 : 0.14}
            side={THREE.BackSide}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>

        {/* Subsea fiber arcs */}
        {SUBSEA_ROUTES.map((rt, idx) => (
          <FiberArc3D
            key={idx}
            route={rt}
            r={r + 0.015}
            progress={mode === "hook" ? interpolate(sp, [0.05 + idx * 0.025, 0.35 + idx * 0.025], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 1}
            golden={mode === "finale" && tSec >= 52.2}
            pulseT={(tSec * 0.42 + idx * 0.17) % 1}
          />
        ))}

        {/* Beat 6 crimson fault rings blinking */}
        {mode === "faults" &&
          faultPts.map(([la, lo], i) => {
            const p = latLonToVec3(la, lo, r + 0.03);
            const blink = 0.5 + 0.5 * Math.sin(tSec * 8 + i * 1.4);
            return (
              <mesh key={i} position={p}>
                <sphereGeometry args={[0.045 + blink * 0.04, 12, 10]} />
                <meshBasicMaterial color="#F43F5E" transparent opacity={0.45 + blink * 0.55} />
              </mesh>
            );
          })}

        {/* Beat 1 dimmed satellite in orbit (crossed out by caption/UI) */}
        {mode === "hook" && satFade > 0.05 && (
          <group position={[satX, 1.38, 0.65]} rotation={[0.4, tSec * 0.6, 0.2]} scale={0.48}>
            <mesh>
              <boxGeometry args={[0.24, 0.24, 0.24]} />
              <meshStandardMaterial color="#CBD5E1" metalness={0.85} roughness={0.25} transparent opacity={satFade} />
            </mesh>
            <mesh position={[-0.45, 0, 0]}>
              <boxGeometry args={[0.58, 0.22, 0.03]} />
              <meshStandardMaterial color="#2563EB" metalness={0.6} roughness={0.3} transparent opacity={satFade} />
            </mesh>
            <mesh position={[0.45, 0, 0]}>
              <boxGeometry args={[0.58, 0.22, 0.03]} />
              <meshStandardMaterial color="#2563EB" metalness={0.6} roughness={0.3} transparent opacity={satFade} />
            </mesh>
          </group>
        )}

        {/* Golden finale outer orbital constellation ring */}
        {mode === "finale" && (
          <mesh rotation={[Math.PI / 2 - 0.12, 0.15, tSec * 0.2]}>
            <torusGeometry args={[2.02, 0.014, 10, 96]} />
            <meshBasicMaterial color={tSec >= 52.2 ? "#FBBF24" : "#38BDF8"} transparent opacity={tSec >= 52.2 ? 0.72 : 0.3} />
          </mesh>
        )}
        {boomRing >= 0 && (
          <mesh scale={1 + boomRing * 1.9}>
            <ringGeometry args={[1.38, 1.52, 72]} />
            <meshBasicMaterial color="#FDE68A" transparent opacity={(1 - boomRing) * 0.75} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
        )}
      </group>
    </group>
  );
};

/** BEAT 2: 3D Submarine Cable Exploded Concentric Layers */
const CableExplodeScene: React.FC<{ tSec: number; bgHex: string }> = ({ tSec, bgHex }) => {
  const metal = useMetal064();
  const localT = Math.max(0, tSec - 7.05);
  const explode = interpolate(localT, [0.35, 2.3], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  const wob = Math.sin(localT * 1.4) * 0.05;

  const armorAngles = useMemo(() => Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2), []);

  return (
    <group>
      <color attach="background" args={[bgHex]} />
      <fog attach="fog" args={[bgHex, 8, 22]} />
      <MarineSnow tSec={tSec} count={70} />
      <ambientLight intensity={0.4} />
      <pointLight position={[2.2, 2.0, 2.6]} intensity={2.2} color="#38BDF8" />

      <group position={CABLE_EX_POS} rotation={[CABLE_EX_ROT[0], CABLE_EX_ROT[1] + wob, CABLE_EX_ROT[2]]}>
        {/* Outer Polyethylene Black Jacket */}
        <mesh position={[-1.05 * explode, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.88, 0.88, 1.85, 48, 1, false]} />
          <meshStandardMaterial color="#1E293B" roughness={0.55} metalness={0.18} />
        </mesh>
        <mesh position={[-1.05 * explode + 0.93, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <ringGeometry args={[0.72, 0.88, 48]} />
          <meshStandardMaterial color="#334155" roughness={0.45} side={THREE.DoubleSide} />
        </mesh>

        {/* Stranded Galvanized Steel Armor Wires */}
        <group position={[-0.25 * explode, 0, 0]}>
          {armorAngles.map((a, i) => (
            <mesh key={i} position={[0, Math.sin(a) * 0.65, Math.cos(a) * 0.65]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.088, 0.088, 1.85, 16]} />
              <meshStandardMaterial
                map={metal.map || undefined}
                roughnessMap={metal.rough || undefined}
                metalnessMap={metal.metal || undefined}
                normalMap={metal.nor || undefined}
                color="#B8C4D4"
                metalness={0.92}
                roughness={0.28}
              />
            </mesh>
          ))}
        </group>

        {/* Copper Power Conductor Sheath */}
        <mesh position={[0.45 * explode, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.48, 0.48, 1.75, 48]} />
          <meshStandardMaterial color="#D97736" metalness={0.95} roughness={0.2} />
        </mesh>

        {/* Translucent Polycarbonate Insulation Tube (alpha-blend: SwANGLE-fast & crystal clear!) */}
        <mesh position={[1.05 * explode, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.31, 0.31, 1.65, 40]} />
          <meshStandardMaterial
            color="#93C5FD"
            transparent
            opacity={0.32}
            roughness={0.14}
            metalness={0.2}
            depthWrite={false}
          />
        </mesh>

        {/* Optical Glass Fiber Strands (glowing cyan bundle!) */}
        {[0, 1, 2, 3, 4].map((k) => {
          const a = (k / 5) * Math.PI * 2;
          return (
            <mesh key={k} position={[1.55 * explode, Math.sin(a) * 0.09, Math.cos(a) * 0.09]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.032, 0.032, 1.75, 16]} />
              <meshStandardMaterial color="#67E8F9" emissive="#22D3EE" emissiveIntensity={1.6} />
            </mesh>
          );
        })}
      </group>
    </group>
  );
};

/** BEAT 3: Macro Optical Fiber Core (crystal-clear 125um glass tube + 9um glowing core + 3 bouncing laser beams!) */
const OpticalCoreScene: React.FC<{ tSec: number; bgHex: string }> = ({ tSec, bgHex }) => {
  const localT = Math.max(0, tSec - 13.75);
  const pulseOn = interpolate(localT, [0.25, 1.0], [0.55, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const zoomZ = interpolate(localT, [0, 4.2, 7.9], [-0.3, 0.25, 0.55], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  const photonX1 = -2.2 + ((tSec * 2.4) % 4.4);
  const photonX2 = -2.2 + (((tSec * 2.4) + 1.5) % 4.4);
  const photonX3 = -2.2 + (((tSec * 2.4) + 3.0) % 4.4);

  return (
    <group position={[0, 0.08, zoomZ]} rotation={[0.14, -0.22 + localT * 0.04, 0.05]}>
      <color attach="background" args={[bgHex]} />
      <fog attach="fog" args={[bgHex, 9, 24]} />
      <MarineSnow tSec={tSec} color="#67E8F9" count={70} />
      <ambientLight intensity={0.45} />
      <pointLight position={[0, 0.2, 2.2]} intensity={2.2} color="#22D3EE" />

      {/* Outer 125 µm Silica Glass Cladding (alpha-blend: crisp see-through glass on SwANGLE!) */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.66, 0.66, 4.5, 56, 1, true]} />
        <meshStandardMaterial
          color="#38BDF8"
          emissive="#0C4A6E"
          emissiveIntensity={0.45}
          roughness={0.08}
          metalness={0.15}
          transparent
          opacity={0.16}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      {/* Cladding boundary caliper rings */}
      {[-2.22, -0.74, 0.74, 2.22].map((x) => (
        <mesh key={x} position={[x, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.67, 0.022, 12, 56]} />
          <meshBasicMaterial color="#38BDF8" transparent opacity={0.72} />
        </mesh>
      ))}

      {/* Inner 9 µm Glowing Core Guide */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.24, 0.24, 4.6, 36, 1, true]} />
        <meshBasicMaterial color="#22D3EE" transparent opacity={0.22 * pulseOn} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      {[-2.25, 2.25].map((x) => (
        <mesh key={`c-${x}`} position={[x, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.25, 0.018, 10, 40]} />
          <meshBasicMaterial color="#FDE68A" transparent opacity={0.9} />
        </mesh>
      ))}

      {/* 3 Total-Internal-Reflection Laser Wave Ribbons (`depthWrite: true`!) */}
      <WaveRibbon3D from={[-2.25, 0.04, 0]} to={[2.25, 0.04, 0]} amplitude={0.2} frequency={4.0} phase={tSec * 9.5} radius={0.042} color="#22D3EE" opacity={0.98} />
      <WaveRibbon3D from={[-2.25, 0.0, 0.05]} to={[2.25, 0.0, -0.05]} amplitude={0.16} frequency={5.0} phase={tSec * 11.2 + 1.6} radius={0.036} color="#FDE68A" opacity={0.96} />
      <WaveRibbon3D from={[-2.25, -0.04, -0.05]} to={[2.25, -0.04, 0.05]} amplitude={0.19} frequency={3.5} phase={tSec * 8.6 + 3.0} radius={0.032} color="#F43F5E" opacity={0.92} />

      {/* Traveling photon packets zipping inside the 9 µm core */}
      {[photonX1, photonX2, photonX3].map((px, i) => (
        <mesh key={`ph-${i}`} position={[px, Math.sin(px * 4.5 + i * 2) * 0.12, 0]}>
          <sphereGeometry args={[0.075, 14, 12]} />
          <meshBasicMaterial color={i === 1 ? "#FEF08A" : "#FFFFFF"} />
        </mesh>
      ))}
    </group>
  );
};

/** BEAT 4: Hard Polarity Flip (#111215 + #E11D48) — Shark Dorsal Fin Myth Smash 3D Stage */
const SharkMythScene: React.FC<{ tSec: number; bgHex: string }> = ({ tSec, bgHex }) => {
  const localT = Math.max(0, tSec - 21.65);
  const slam = tSec >= 28.25 ? Math.exp(-(tSec - 28.25) * 9) * Math.sin((tSec - 28.25) * 45) : 0;

  const finGeo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-0.95, -0.6);
    s.quadraticCurveTo(-0.42, 0.45, 0.18, 1.15);
    s.quadraticCurveTo(0.08, 0.3, 0.72, -0.35);
    s.quadraticCurveTo(0.42, -0.6, -0.95, -0.6);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.24, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.07, bevelSegments: 4 });
    g.translate(0, 0, -0.12);
    g.computeVertexNormals();
    return g;
  }, []);
  useEffect(() => () => finGeo.dispose(), [finGeo]);

  return (
    <group position={[slam * 0.08, slam * 0.05 + 0.15, 0]}>
      <color attach="background" args={[bgHex]} />
      <fog attach="fog" args={[bgHex, 8, 22]} />
      <ambientLight intensity={0.38} />
      <pointLight position={[0, 1.5, 2.8]} intensity={3.2} color="#E11D48" />
      <directionalLight position={[-3, 2, 3]} intensity={1.1} color="#94A3B8" />

      {/* Horizontal armored seabed fiber cable (unbroken & glowing!) */}
      <mesh position={[0, -0.68, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.14, 0.14, 6.4, 32]} />
        <meshStandardMaterial color="#38BDF8" emissive="#0284C7" emissiveIntensity={0.95} metalness={0.6} roughness={0.28} />
      </mesh>

      {/* Curved extruded Shark Dorsal Fin hovering & fading behind ZERO stamp */}
      <group
        position={[0, 0.18 + Math.sin(localT * 2.3) * 0.08, 0]}
        rotation={[0, -0.22 + Math.sin(localT * 0.9) * 0.18, 0]}
        scale={tSec >= 28.25 ? 0.92 : 1.08}
      >
        <mesh geometry={finGeo}>
          <meshStandardMaterial color="#475569" metalness={0.55} roughness={0.36} emissive="#7F1D1D" emissiveIntensity={0.35} />
        </mesh>
      </group>

      {/* Crimson warning ring & slash */}
      <mesh position={[0, 0.25, 0.48]}>
        <torusGeometry args={[1.18, 0.055, 12, 64]} />
        <meshBasicMaterial color="#E11D48" transparent opacity={0.82} />
      </mesh>
      <mesh position={[0, 0.25, 0.48]} rotation={[0, 0, Math.PI / 4]}>
        <boxGeometry args={[2.32, 0.085, 0.04]} />
        <meshBasicMaterial color="#E11D48" transparent opacity={0.82} />
      </mesh>
    </group>
  );
};

/** BEAT 5: 3D Heavy Ship Anchor Dropping toward Seabed Cable (Seamless Abyss!) */
const AnchorAbyssScene: React.FC<{ tSec: number; bgHex: string }> = ({ tSec, bgHex }) => {
  const metal = useMetal064();
  const localT = Math.max(0, tSec - 29.0);
  const drop = interpolate(localT, [0, 3.3, 6.8], [1.95, -0.45, -0.68], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.25, 0.9, 0.35, 1),
  });
  const impact = localT >= 3.25 ? Math.exp(-(localT - 3.25) * 6) * Math.sin((localT - 3.25) * 28) * 0.08 : 0;

  return (
    <group position={[impact, 0.2, 0]}>
      <color attach="background" args={[bgHex]} />
      <fog attach="fog" args={[bgHex, 6.5, 18.5]} />
      <MarineSnow tSec={tSec} color="#FDE68A" count={100} />
      <ambientLight intensity={0.35} />
      <pointLight position={[0, -0.5, 1.8]} intensity={localT > 3.2 ? 3.5 : 1.4} color={localT > 3.2 ? "#F43F5E" : "#38BDF8"} />

      {/* Seamless dark seabed floor melting cleanly into fog */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.35, 0]} receiveShadow>
        <planeGeometry args={[52, 52]} />
        <meshStandardMaterial color="#0A1426" roughness={0.94} metalness={0.08} />
      </mesh>

      {/* Seabed glowing subsea cable being struck */}
      <mesh position={[0, -1.24, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.12, 0.12, 10, 28]} />
        <meshStandardMaterial
          color={localT > 3.25 ? "#F43F5E" : "#38BDF8"}
          emissive={localT > 3.25 ? "#E11D48" : "#0284C7"}
          emissiveIntensity={localT > 3.25 ? 1.8 : 0.9}
          roughness={0.3}
        />
      </mesh>

      {/* Heavy beveled ship Anchor dropping from surface chain */}
      <group position={[-0.65, drop, 0.15]} rotation={[0, 0.35 + localT * 0.08, -0.18 + Math.sin(localT * 1.5) * 0.05]} scale={0.78}>
        {/* Chain */}
        <mesh position={[0, 1.65, 0]}>
          <cylinderGeometry args={[0.045, 0.045, 2.2, 14]} />
          <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.35} />
        </mesh>
        {/* Cross stock */}
        <RoundedBevelBox args={[1.1, 0.14, 0.16]} radius={0.03} position={[0, 0.48, 0]}>
          <meshStandardMaterial map={metal.map || undefined} color="#94A3B8" metalness={0.9} roughness={0.32} />
        </RoundedBevelBox>
        {/* Main shank */}
        <RoundedBevelBox args={[0.2, 1.38, 0.2]} radius={0.04} position={[0, -0.05, 0]}>
          <meshStandardMaterial map={metal.map || undefined} color="#CBD5E1" metalness={0.92} roughness={0.28} />
        </RoundedBevelBox>
        {/* Curved fluke crown joined cleanly to main shank bottom (-0.74) */}
        <mesh position={[0, -0.18, 0]} rotation={[0, 0, Math.PI]}>
          <torusGeometry args={[0.58, 0.1, 14, 36, Math.PI]} />
          <meshStandardMaterial color="#CBD5E1" metalness={0.92} roughness={0.26} />
        </mesh>
        {/* Twin sharpened fluke palms */}
        <mesh position={[-0.6, -0.14, 0]} rotation={[0, 0, 0.4]}>
          <coneGeometry args={[0.16, 0.36, 4]} />
          <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.22} />
        </mesh>
        <mesh position={[0.6, -0.14, 0]} rotation={[0, 0, -0.4]}>
          <coneGeometry args={[0.16, 0.36, 4]} />
          <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.22} />
        </mesh>
        {/* Shackle ring */}
        <mesh position={[0, 0.72, 0]}>
          <torusGeometry args={[0.18, 0.048, 12, 24]} />
          <meshStandardMaterial color="#F59E0B" metalness={0.9} roughness={0.22} />
        </mesh>
      </group>
    </group>
  );
};

/** BEAT 7: 3D Repair Ship Cross-Section — ROV (<1,500m) vs Grapnel Hook (>1,500m) */
const RepairShipScene: React.FC<{ tSec: number; bgHex: string }> = ({ tSec, bgHex }) => {
  const localT = Math.max(0, tSec - 41.8);
  const rovHover = Math.sin(localT * 3.1) * 0.08;
  const grapnelLift = interpolate(localT, [3.0, 6.2], [-1.3, 0.25], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  // Lifted glowing severed cable curve
  const liftGeo = useMemo(() => {
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2.6, -1.65, 0),
      new THREE.Vector3(0.05, -1.65, 0),
      new THREE.Vector3(0.95, grapnelLift - 0.15, 0),
      new THREE.Vector3(1.85, -1.65, 0),
      new THREE.Vector3(2.8, -1.65, 0),
    ]);
    return new THREE.TubeGeometry(c, 40, 0.055, 10, false);
  }, [grapnelLift]);
  useEffect(() => () => liftGeo.dispose(), [liftGeo]);

  return (
    <group position={[0, -0.48, 0]} scale={0.82}>
      <color attach="background" args={[bgHex]} />
      <fog attach="fog" args={[bgHex, 8, 24]} />
      <MarineSnow tSec={tSec} color="#7DD3FC" count={65} />
      <ambientLight intensity={0.48} />

      {/* Ocean surface plane */}
      <mesh position={[0, 1.32, 0]}>
        <boxGeometry args={[8.5, 0.06, 2.2]} />
        <meshStandardMaterial color="#38BDF8" emissive="#0284C7" emissiveIntensity={0.45} transparent opacity={0.65} />
      </mesh>

      {/* Repair Ship Hull silhouette on top surface */}
      <group position={[0.4, 1.56, 0]}>
        <RoundedBevelBox args={[2.1, 0.42, 0.72]} radius={0.08}>
          <meshStandardMaterial color="#E11D48" roughness={0.42} metalness={0.35} />
        </RoundedBevelBox>
        <RoundedBevelBox args={[0.78, 0.56, 0.58]} radius={0.04} position={[-0.38, 0.45, 0]}>
          <meshStandardMaterial color="#F8FAFC" roughness={0.35} metalness={0.2} />
        </RoundedBevelBox>
        <mesh position={[0.78, 0.42, 0]}>
          <boxGeometry args={[0.14, 0.52, 0.14]} />
          <meshStandardMaterial color="#F59E0B" metalness={0.8} roughness={0.25} />
        </mesh>
      </group>

      {/* 1,500 m Depth Threshold Divider */}
      <mesh position={[0, -0.15, 0]}>
        <boxGeometry args={[6.4, 0.025, 0.025]} />
        <meshBasicMaterial color="#F59E0B" transparent opacity={0.85} />
      </mesh>

      {/* Seabed floor */}
      <mesh position={[0, -1.78, 0]}>
        <boxGeometry args={[12, 0.22, 3.2]} />
        <meshStandardMaterial color="#0F1D32" roughness={0.95} />
      </mesh>

      {/* Severed glowing cable lifted by grapnel */}
      <mesh geometry={liftGeo}>
        <meshStandardMaterial color="#22D3EE" emissive="#06B6D4" emissiveIntensity={1.1} />
      </mesh>

      {/* LEFT (<1,500m): Robotic Yellow ROV */}
      <group position={[-1.08, 0.42 + rovHover, 0.1]}>
        {/* Tether */}
        <mesh position={[0.5, 0.75, 0]} rotation={[0, 0, -0.58]}>
          <cylinderGeometry args={[0.015, 0.015, 1.45, 8]} />
          <meshBasicMaterial color="#94A3B8" />
        </mesh>
        <RoundedBevelBox args={[0.72, 0.38, 0.44]} radius={0.06}>
          <meshStandardMaterial color="#FACC15" metalness={0.45} roughness={0.32} emissive="#CA8A04" emissiveIntensity={0.25} />
        </RoundedBevelBox>
        <mesh position={[0.35, -0.05, 0]}>
          <sphereGeometry args={[0.1, 14, 12]} />
          <meshBasicMaterial color="#E0F2FE" />
        </mesh>
      </group>

      {/* RIGHT (>1,500m): Mechanical Grapnel Hook lifting cable */}
      <group position={[0.95, grapnelLift, 0.1]}>
        <mesh position={[0, (1.42 - grapnelLift) / 2, 0]}>
          <cylinderGeometry args={[0.02, 0.02, Math.max(0.2, 1.42 - grapnelLift), 8]} />
          <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.25} />
        </mesh>
        <mesh rotation={[0, 0, Math.PI]}>
          <torusGeometry args={[0.24, 0.048, 12, 24, Math.PI]} />
          <meshStandardMaterial color="#F59E0B" metalness={0.92} roughness={0.22} />
        </mesh>
      </group>
    </group>
  );
};

/** Word-synced crisp Hinglish/Devanagari captions pill inside safe zone (`bottom: 425px`) */
const CaptionsPill: React.FC<{ tSec: number; accent: string; progress: number }> = ({ tSec, accent, progress }) => {
  // Active word index
  let activeIdx = 0;
  for (let i = 0; i < VO_WORDS.length; i += 1) {
    if (tSec >= VO_WORDS[i][1] - 0.04) activeIdx = i;
    else break;
  }
  // Rolling phrase window of 5 words centered on active phrase
  const chunkSize = 5;
  const chunkStart = Math.floor(activeIdx / chunkSize) * chunkSize;
  const slice = VO_WORDS.slice(chunkStart, chunkStart + chunkSize);

  const visible = tSec <= 56.2;

  return (
    <div
      style={{
        position: "absolute",
        bottom: 425,
        left: 52,
        right: 52,
        backgroundColor: "rgba(5, 10, 22, 0.91)",
        border: "1px solid rgba(148,163,184,0.34)",
        borderRadius: 10,
        padding: "16px 22px 14px",
        zIndex: 25,
        pointerEvents: "none",
      }}
    >
      {visible ? (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: "6px 12px",
            minHeight: 54,
            alignItems: "center",
          }}
        >
          {slice.map(([word, st], i) => {
            const gIdx = chunkStart + i;
            const isAct = gIdx === activeIdx && tSec >= st - 0.04;
            const isDeva = DEVANAGARI_RE.test(word);
            return (
              <span
                key={`${gIdx}-${word}`}
                style={{
                  fontFamily: isDeva ? V9_FONTS.devanagari : V9_FONTS.stackSans,
                  fontSize: isDeva ? 36 : 38,
                  fontWeight: isAct ? 800 : 600,
                  lineHeight: 1.4,
                  letterSpacing: 0,
                  textTransform: "none",
                  fontVariantNumeric: "tabular-nums",
                  color: isAct ? accent : "#F1F5F9",
                  borderBottom: isAct ? `3px solid ${accent}` : "3px solid transparent",
                  paddingBottom: 2,
                }}
              >
                {word}
              </span>
            );
          })}
        </div>
      ) : (
        <div style={{ textAlign: "center" }}>
          <HinglishText text="15 LAKH km · 99% OF OUR INTERNET" sizePx={28} variant="mono" weight={800} color="#FDE68A" align="center" />
        </div>
      )}

      {/* Progress strip */}
      <div style={{ width: "100%", height: 5, backgroundColor: "rgba(255,255,255,0.14)", marginTop: 12, overflow: "hidden", borderRadius: 3 }}>
        <div style={{ width: `${(progress * 100).toFixed(1)}%`, height: "100%", backgroundColor: accent }} />
      </div>
    </div>
  );
};

export const SubseaCableShort60s: React.FC<SubseaCableShort60sProps> = ({
  hdriPath = DEFAULT_STUDIO_HDRI,
}) => {
  ensureV9Fonts();
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();
  const tSec = frame / Math.max(1, fps);
  const progress = Math.min(1, Math.max(0, frame / Math.max(1, durationInFrames - 1)));

  const beat = BEATS.find((b) => tSec >= b.start && tSec < b.end) || BEATS[BEATS.length - 1];
  const localF = Math.max(0, Math.round((tSec - beat.start) * fps));
  const headIn = interpolate(localF, [0, 12], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  // Exact 3D-to-2D projected callouts for Beat 2 (`17-21 mm` cable explode!)
  const b2Explode = interpolate(Math.max(0, tSec - 7.05), [0.35, 2.3], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  const calloutOp = interpolate(tSec, [8.4, 9.0, 13.0, 13.6], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const callouts = useMemo(() => {
    if (beat.id !== "b2") return [];
    const pts: Array<{ label: string; col: string; lp: THREE.Vector3; tx: number; ty: number }> = [
      { label: "PE JACKET", col: "#94A3B8", lp: new THREE.Vector3(-0.78 * b2Explode, 0.85, 0), tx: 195, ty: 545 },
      { label: "STEEL ARMOR", col: "#E2E8F0", lp: new THREE.Vector3(-0.22 * b2Explode, -0.72, 0), tx: 225, ty: 1185 },
      { label: "COPPER TUBE", col: "#F59E0B", lp: new THREE.Vector3(0.86 * b2Explode, 0.36, 0.1), tx: 810, ty: 560 },
      { label: "9µm GLASS", col: "#22D3EE", lp: new THREE.Vector3(1.58 * b2Explode, -0.05, 0), tx: 805, ty: 1170 },
    ];
    return pts.map((p) => {
      const scr = projectWorldPoint(p.lp, CABLE_EX_POS, CABLE_EX_ROT, 1.0, beat.camPos, beat.fov, width, height);
      return { ...p, sx: scr.x, sy: scr.y };
    });
  }, [beat.id, beat.camPos, beat.fov, b2Explode, width, height]);

  // Beat 4 slamming "0 FAULTS" stamp at t=28.26s
  const stampSp = tSec >= 28.22 ? spring({ frame: Math.round((tSec - 28.22) * fps), fps, config: { damping: 12, stiffness: 220 } }) : 0;

  // Beat 5 animated Donut Chart (`70-86%` Anchors & Fishing, `7-14%` Quakes, `3-4%` Gear, `0%` Sharks)
  const donutP = interpolate(tSec, [31.5, 33.4], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.bezier(0.16, 1, 0.3, 1) });
  const depthM = Math.round(interpolate(tSec, [29.0, 34.5], [0, 4000], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));

  // Beat 1 hero 99% odometer
  const pct99 = Math.round(interpolate(tSec, [0.1, 0.95], [12, 99], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) }));

  return (
    <AbsoluteFill style={{ backgroundColor: beat.bgHex, overflow: "hidden" }}>
      <PhysicalWorld3D
        preset="noir-maquette"
        cameraPos={beat.camPos}
        fov={beat.fov}
        showFloor={false}
        hdriPath={hdriPath}
        enablePostFx={false}
        syncCamera
      >
        {beat.id === "b1" && <GlobeScene tSec={tSec} mode="hook" bgHex={beat.bgHex} />}
        {beat.id === "b2" && <CableExplodeScene tSec={tSec} bgHex={beat.bgHex} />}
        {beat.id === "b3" && <OpticalCoreScene tSec={tSec} bgHex={beat.bgHex} />}
        {beat.id === "b4" && <SharkMythScene tSec={tSec} bgHex={beat.bgHex} />}
        {beat.id === "b5" && <AnchorAbyssScene tSec={tSec} bgHex={beat.bgHex} />}
        {beat.id === "b6" && <GlobeScene tSec={tSec} mode="faults" bgHex={beat.bgHex} />}
        {beat.id === "b7" && <RepairShipScene tSec={tSec} bgHex={beat.bgHex} />}
        {beat.id === "b8" && <GlobeScene tSec={tSec} mode="finale" bgHex={beat.bgHex} />}
      </PhysicalWorld3D>

      {/* Safe-zone Header (`top: 262px` — zero hero overlap!) */}
      <div
        style={{
          position: "absolute",
          top: 262,
          left: 52,
          maxWidth: width - 104,
          backgroundColor: "rgba(5, 10, 22, 0.88)",
          borderLeft: `6px solid ${beat.accent}`,
          borderTop: "1px solid rgba(148,163,184,0.28)",
          borderRight: "1px solid rgba(148,163,184,0.28)",
          borderBottom: "1px solid rgba(148,163,184,0.28)",
          padding: "14px 22px",
          opacity: headIn,
          transform: `translate3d(${Math.round((1 - headIn) * -22)}px,0,0)`,
          pointerEvents: "none",
          zIndex: 20,
        }}
      >
        <HinglishText text={`${beat.tag} // ${beat.sub}`} sizePx={19} variant="mono" weight={800} color={beat.accent} />
        <div style={{ marginTop: 4 }}>
          <HinglishText text={beat.title} sizePx={50} variant="display" weight={900} color="#F8FAFC" />
        </div>
      </div>

      {/* BEAT 1 HERO 99% ODOMETER */}
      {beat.id === "b1" && (
        <div
          style={{
            position: "absolute",
            top: 438,
            right: 56,
            textAlign: "right",
            pointerEvents: "none",
            zIndex: 18,
          }}
        >
          <div
            style={{
              fontFamily: V9_FONTS.stackDisplay,
              fontSize: 132,
              lineHeight: 0.92,
              color: "#38BDF8",
              fontVariantNumeric: "tabular-nums",
              textShadow: "0 6px 28px rgba(56,189,248,0.45)",
            }}
          >
            {pct99}%
          </div>
          {tSec >= 2.4 && (
            <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 20, fontWeight: 800, color: "#FDA4AF", marginTop: 6 }}>
              ✕ SATELLITE &lt;1%
            </div>
          )}
        </div>
      )}

      {/* BEAT 2 EXACT 3D-PROJECTED SVG CALLOUTS */}
      {beat.id === "b2" && calloutOp > 0.02 && (
        <svg width={width} height={height} style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity: calloutOp, zIndex: 19 }}>
          {callouts.map((c) => (
            <g key={c.label}>
              <line x1={c.sx} y1={c.sy} x2={c.tx} y2={c.ty} stroke={c.col} strokeWidth={2.5} />
              <circle cx={c.sx} cy={c.sy} r={7} fill={c.col} stroke="#050A16" strokeWidth={2} />
              <rect x={c.tx - 108} y={c.ty - 24} width={216} height={46} rx={6} fill="rgba(5,10,22,0.92)" stroke={c.col} strokeWidth={2} />
              <text x={c.tx} y={c.ty + 6} textAnchor="middle" fill="#F8FAFC" fontSize={18} fontFamily={V9_FONTS.stackMono} fontWeight={800}>
                {c.label}
              </text>
            </g>
          ))}
        </svg>
      )}

      {/* BEAT 3 GLASS FIBER CALIPER LABELS */}
      {beat.id === "b3" && (
        <div style={{ position: "absolute", top: 448, left: 52, right: 52, display: "flex", justifyContent: "space-between", pointerEvents: "none", zIndex: 18 }}>
          <div style={{ backgroundColor: "rgba(5,10,22,0.88)", border: "2px solid #38BDF8", padding: "8px 16px", borderRadius: 6 }}>
            <HinglishText text="CLAD: 125 µm" sizePx={22} variant="mono" weight={800} color="#BAE6FD" />
          </div>
          <div style={{ backgroundColor: "rgba(5,10,22,0.88)", border: "2px solid #FDE68A", padding: "8px 16px", borderRadius: 6 }}>
            <HinglishText text="CORE: 9 µm" sizePx={22} variant="mono" weight={800} color="#FDE68A" />
          </div>
        </div>
      )}

      {/* BEAT 4 TENSION BADGE (22.3->28.2s) + SLAMMING RED "0 FAULTS" STAMP (28.22s+) */}
      {beat.id === "b4" && tSec < 28.22 && (
        <div
          style={{
            position: "absolute",
            top: 454,
            left: 52,
            right: 52,
            display: "flex",
            justifyContent: "center",
            pointerEvents: "none",
            zIndex: 18,
          }}
        >
          <div style={{ backgroundColor: "rgba(17,18,21,0.92)", border: "2px solid #E11D48", padding: "10px 26px", borderRadius: 8 }}>
            <HinglishText text="ICPC 2007–2014 · SHARK FAULTS: ?" sizePx={24} variant="mono" weight={800} color="#FDA4AF" align="center" />
          </div>
        </div>
      )}
      {beat.id === "b4" && stampSp > 0.01 && (
        <div
          style={{
            position: "absolute",
            top: 760,
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "center",
            pointerEvents: "none",
            zIndex: 22,
            transform: `scale(${(1.8 - 0.8 * stampSp).toFixed(3)}) rotate(-6deg)`,
            opacity: Math.min(1, stampSp * 1.4),
          }}
        >
          <div
            style={{
              backgroundColor: "rgba(225, 29, 72, 0.94)",
              border: "6px solid #FFE4E6",
              padding: "20px 54px",
              borderRadius: 12,
              boxShadow: "0 16px 40px rgba(225,29,72,0.55)",
            }}
          >
            <div style={{ fontFamily: V9_FONTS.stackDisplay, fontSize: 102, lineHeight: 0.95, color: "#FFFFFF" }}>0 FAULTS</div>
            <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 22, fontWeight: 800, color: "#FFE4E6", textAlign: "center", marginTop: 4 }}>
              SHARK BITES · ICPC 2007–14
            </div>
          </div>
        </div>
      )}

      {/* BEAT 5 ANIMATED DONUT CHART + DEPTH GAUGE */}
      {beat.id === "b5" && (
        <>
          <div style={{ position: "absolute", top: 452, right: 54, backgroundColor: "rgba(5,10,22,0.88)", border: "1px solid #F59E0B", padding: "10px 18px", borderRadius: 6, pointerEvents: "none", zIndex: 18 }}>
            <HinglishText text={`DEPTH ${depthM} m`} sizePx={24} variant="mono" weight={800} color="#FDE68A" />
          </div>
          <div style={{ position: "absolute", top: 530, right: 50, width: 290, backgroundColor: "rgba(5,10,22,0.92)", border: "2px solid #F59E0B", borderRadius: 12, padding: 18, zIndex: 19 }}>
            <svg width={250} height={190} viewBox="0 0 250 190">
              <circle cx={125} cy={95} r={66} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth={24} />
              <circle
                cx={125} cy={95} r={66} fill="none" stroke="#F59E0B" strokeWidth={24}
                strokeDasharray={`${(415 * 0.78 * donutP).toFixed(1)} 415`}
                transform="rotate(-90 125 95)"
              />
              <circle
                cx={125} cy={95} r={66} fill="none" stroke="#38BDF8" strokeWidth={24}
                strokeDasharray={`${(415 * 0.14 * donutP).toFixed(1)} 415`}
                strokeDashoffset={`${(-415 * 0.78 * donutP).toFixed(1)}`}
                transform="rotate(-90 125 95)"
              />
              <text x={125} y={93} textAnchor="middle" fill="#FDE68A" fontSize={26} fontFamily={V9_FONTS.stackDisplay}>70–86%</text>
              <text x={125} y={114} textAnchor="middle" fill="#CBD5E1" fontSize={12} fontFamily={V9_FONTS.stackMono} fontWeight={700}>ANCHORS/NETS</text>
            </svg>
            <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 14, color: "#CBD5E1", display: "flex", justifyContent: "space-between" }}>
              <span>● QUAKES 7–14%</span>
              <span>● SHARK 0%</span>
            </div>
          </div>
        </>
      )}

      {/* BEAT 6 STAGGERED TELEMETRY STAT CARDS */}
      {beat.id === "b6" && (
        <div style={{ position: "absolute", top: 960, left: 52, right: 52, display: "flex", flexDirection: "column", gap: 16, zIndex: 20 }}>
          {[
            { t: 36.5, val: "150–200 / YR", lbl: "GLOBAL CABLE FAULTS", col: "#F43F5E" },
            { t: 39.0, val: "$1M – $3M", lbl: "AVG. REPAIR COST", col: "#F59E0B" },
            { t: 40.5, val: "20–21 DAYS", lbl: "AVG. OUTAGE REPAIR", col: "#38BDF8" },
          ].map((c) => {
            const k = spring({ frame: Math.max(0, Math.round((tSec - c.t) * fps)), fps, config: { damping: 14, stiffness: 180 } });
            const show = tSec >= c.t - 0.1;
            return (
              <div
                key={c.lbl}
                style={{
                  opacity: show ? k : 0,
                  transform: `translate3d(${Math.round((1 - (show ? k : 0)) * 60)}px, 0, 0)`,
                  backgroundColor: "rgba(5,10,22,0.92)",
                  borderLeft: `7px solid ${c.col}`,
                  borderTop: "1px solid rgba(148,163,184,0.3)",
                  borderRight: "1px solid rgba(148,163,184,0.3)",
                  borderBottom: "1px solid rgba(148,163,184,0.3)",
                  padding: "14px 22px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  borderRadius: 6,
                }}
              >
                <span style={{ fontFamily: V9_FONTS.stackMono, fontSize: 19, fontWeight: 700, color: "#CBD5E1" }}>{c.lbl}</span>
                <span style={{ fontFamily: V9_FONTS.stackDisplay, fontSize: 42, color: c.col, fontVariantNumeric: "tabular-nums" }}>{c.val}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* BEAT 7 ROV / GRAPNEL LABELS */}
      {beat.id === "b7" && (
        <div style={{ position: "absolute", top: 446, left: 52, right: 52, display: "flex", justifyContent: "space-between", zIndex: 18 }}>
          <div style={{ backgroundColor: "rgba(5,10,22,0.9)", border: "2px solid #FACC15", padding: "8px 16px", borderRadius: 6 }}>
            <HinglishText text="ROV · < 1,500 m" sizePx={21} variant="mono" weight={800} color="#FEF08A" />
          </div>
          <div style={{ backgroundColor: "rgba(5,10,22,0.9)", border: "2px solid #F59E0B", padding: "8px 16px", borderRadius: 6 }}>
            <HinglishText text="GRAPNEL · > 1,500 m" sizePx={21} variant="mono" weight={800} color="#FDE68A" />
          </div>
        </div>
      )}

      {/* BEAT 8 FINALE SOURCE CREDIT */}
      {beat.id === "b8" && tSec >= 52.2 && (
        <div style={{ position: "absolute", top: 446, left: 52, right: 52, display: "flex", justifyContent: "center", zIndex: 20 }}>
          <div style={{ backgroundColor: "rgba(5,10,22,0.9)", border: "2px solid #F59E0B", padding: "10px 24px", borderRadius: 8 }}>
            <HinglishText text="SOURCE: TELEGEOGRAPHY · ICPC · CORNING" sizePx={18} variant="mono" weight={800} color="#FDE68A" align="center" />
          </div>
        </div>
      )}

      {/* WORD-SYNCED HIGH-CONTRAST CAPTIONS PILL */}
      <CaptionsPill tSec={tSec} accent={beat.accent} progress={progress} />
    </AbsoluteFill>
  );
};
