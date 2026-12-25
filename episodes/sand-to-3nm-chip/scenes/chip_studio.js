/**
 * Shared Three.js PBR studio kit for `sand-to-3nm-chip` (fresh custom build in
 * the `branch-hardware-3d` visual style — ACESFilmicToneMapping + studio light
 * cards + beveled machined metals + etched PCBs + SwANGLE-safe materials).
 * ZERO Math.random(), ZERO MeshPhysicalMaterial.transmission.
 */
import * as T from 'three';
import { ExplainerStage } from '/core/runtime/stage.js';
import { createPhysicalWorld, PhysicalMaterials } from '/core/runtime/physical-world.js';
import { TAU, clamp, lerp, createRng, noise2D, smoothstep as ease } from '/core/runtime/motion.js';

export { T, ExplainerStage, TAU, clamp, lerp, createRng, noise2D, ease };
export const PI = Math.PI;
export const V = (x, y, z) => new T.Vector3(x, y, z);
export const CYAN = '#28dcff';
export const YELLOW = '#ffe03d';
export const AMBER = '#ff9c2e';
export const CORAL = '#ff6b5e';
export const TEAL_DARK = '#0f5c6e';

export function makeSurface(w, h, paint, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d'), w, h);
  const tex = new T.CanvasTexture(c);
  if (srgb) tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function pbr(color, metalness = 0.12, roughness = 0.46, extra = {}) {
  return new T.MeshStandardMaterial({ color, metalness, roughness, ...extra });
}

export function glow(color, power = 1.0) {
  return pbr(color, 0.25, 0.28, {
    emissive: color,
    emissiveIntensity: power,
    toneMapped: false,
  });
}

export function createMaterials() {
  return {
    metal: PhysicalMaterials.brushedMetal('#c8c7c1', 0.80, 0.34),
    nickel: PhysicalMaterials.brushedMetal('#a6adb0', 0.74, 0.32),
    titanium: PhysicalMaterials.brushedMetal('#7e8389', 0.78, 0.36),
    tin: pbr('#cfd5d9', 0.88, 0.22),
    gunmetal: pbr('#4e5157', 0.74, 0.31),
    black: pbr('#16181c', 0.18, 0.48),
    resin: pbr('#2d3035', 0.24, 0.52),
    boardEdge: pbr('#34463f', 0.35, 0.50),
    mask: pbr('#1d5248', 0.28, 0.42),
    gold: pbr('#f7be59', 0.86, 0.22),
    copper: pbr('#dc854d', 0.80, 0.25),
    bronze: pbr('#a35632', 0.74, 0.33),
    ceramic: pbr('#baa182', 0.18, 0.50),
    dieBlack: pbr('#1f202e', 0.68, 0.16),
    siliconRaw: pbr('#a8b6c7', 0.92, 0.12),
    siliconDark: pbr('#384d62', 0.56, 0.26),
    doped: pbr('#147d8c', 0.36, 0.30),
    oxide: pbr('#ede5d6', 0.18, 0.32),
    oxideDark: pbr('#7a8c94', 0.48, 0.38),
    sandWarm: pbr('#e0c597', 0.05, 0.84),
    sandDark: pbr('#c5a371', 0.08, 0.88),
    quartz: new T.MeshPhysicalMaterial({
      color: '#f2f7ff',
      metalness: 0.05,
      roughness: 0.10,
      transparent: true,
      opacity: 0.78,
      reflectivity: 0.9,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.4,
    }),
  };
}

export function createStudioEnv(warm = true) {
  const tex = makeSurface(1024, 512, (g, w, h) => {
    g.fillStyle = warm ? '#343538' : '#242b38';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#101216';
    g.fillRect(0, 210, w, 128);
    const cards = warm
      ? [
          [0, 14, 1024, 72, '#cfcdc6'],
          [40, 88, 240, 112, '#fff5e6'],
          [326, 124, 54, 182, '#dbeeff'],
          [420, 96, 318, 86, '#ffffff'],
          [766, 160, 32, 128, '#f0f7ff'],
          [822, 112, 152, 98, '#aec5de'],
          [72, 355, 820, 48, '#7e766e'],
        ]
      : [
          [0, 16, 1024, 68, '#b9cce0'],
          [50, 92, 240, 108, '#dff2ff'],
          [330, 126, 62, 180, '#a8dfff'],
          [430, 96, 300, 88, '#ffffff'],
          [770, 152, 46, 132, '#ffdcb0'],
          [836, 110, 146, 98, '#95b9db'],
          [80, 356, 800, 46, '#586475'],
        ];
    for (const [x, y, a, b, col] of cards) {
      g.fillStyle = col;
      g.fillRect(x, y, a, b);
    }
  });
  tex.mapping = T.EquirectangularReflectionMapping;
  return tex;
}

export function createSweep(daylight = false, tint = null) {
  const n = 512;
  return makeSurface(n, n, (g) => {
    const px = g.createImageData(n, n);
    const rng = createRng(daylight ? 117 : 39);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const u = x / n;
        const v = y / n;
        const edge = Math.sin(u * PI) * Math.sin(v * PI);
        const cloud = 4 * noise2D(u * 6, v * 6) + 2.5 * noise2D(u * 30, v * 30) + 1.8 * noise2D(u * 80, v * 80);
        const pool = 22 * Math.exp(-((u - 0.36) ** 2 * 4.5 + (v - 0.72) ** 2 * 3.8));
        const val = daylight
          ? 240 + edge * cloud * 1.4 + (rng() - 0.5) * 6
          : 28 + pool + cloud + (rng() - 0.5) * 3;
        const r = clamp(val + (tint ? tint[0] : 0), 0, 255);
        const gr = clamp(val + (tint ? tint[1] : 0), 0, 255);
        const b = clamp(val + (tint ? tint[2] : 0), 0, 255);
        px.data.set([r, gr, b, 255], 4 * (y * n + x));
      }
    }
    g.putImageData(px, 0, 0);
  });
}

export function makePcbMaterial(color, track, seed) {
  return pbr('#ffffff', 0.30, 0.52, {
    map: makeSurface(1024, 1024, (g, w, h) => {
      const rng = createRng(seed);
      g.fillStyle = color;
      g.fillRect(0, 0, w, h);
      for (let j = 0; j < 84; j++) {
        g.save();
        g.translate(rng() * w, rng() * h);
        g.rotate(Math.floor(rng() * 4) * PI / 2);
        const len = rng() * 240 + 44;
        const run = 26 + rng() * 72;
        for (let i = 0; i < 6; i++) {
          const y = i * 6;
          const x = len - i * 2;
          const end = x + run + 28 + rng() * 64;
          g.beginPath();
          g.moveTo(0, y);
          g.lineTo(x, y);
          g.lineTo(x + run, y + run);
          g.lineTo(end, y + run);
          g.strokeStyle = '#0e1f1e';
          g.lineWidth = 3.5;
          g.stroke();
          g.strokeStyle = track;
          g.lineWidth = 1.8;
          g.stroke();
          g.beginPath();
          g.arc(end, y + run, 2.8, 0, TAU);
          g.fillStyle = '#151918';
          g.fill();
          g.strokeStyle = '#b49e72';
          g.lineWidth = 1.3;
          g.stroke();
        }
        g.restore();
      }
      g.font = 'bold 9px Menlo, monospace';
      for (let i = 0; i < 140; i++) {
        const x = rng() * w;
        const y = rng() * h;
        g.strokeStyle = '#e0dfd0';
        g.lineWidth = 1.2;
        g.strokeRect(x, y, 36, 15);
        for (let j = 0; j < 3; j++) {
          g.fillStyle = '#c8b99c';
          g.fillRect(x + 4 + j * 11, y + 3, 6, 9);
        }
        g.fillStyle = '#d4d8cc';
        g.fillText((i % 2 ? 'C' : 'R') + (100 + i), x, y - 3);
      }
      g.strokeStyle = '#cdcab8';
      g.lineWidth = 2;
      g.strokeRect(10, 10, w - 20, h - 20);
    }),
  });
}

export function makeSiliconDieMaterial(seed = 660) {
  return pbr('#ffffff', 0.42, 0.34, {
    envMapIntensity: 0.48,
    map: makeSurface(1024, 768, (g, w, h) => {
      const rng = createRng(seed);
      g.fillStyle = '#252635';
      g.fillRect(0, 0, w, h);
      const pal = ['#c86f46', '#7a4ca0', '#236682', '#d2a740', '#1f9984', '#3b6cd4'];
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 2; j++) {
          const x = 12 + 250 * i;
          const y = 12 + 378 * j;
          for (let a = 0; a < 3; a++) {
            for (let b = 0; b < 5; b++) {
              const X = x + a * 80;
              const Y = y + b * 58;
              g.fillStyle = pal[Math.floor(rng() * pal.length)];
              g.fillRect(X, Y, 76, 54);
              g.fillStyle = '#121524';
              for (let k = 0; k < 13; k++) g.fillRect(X + 3, Y + 2 + k * 3.8, 70, 1.8);
              g.fillStyle = '#ffe6aa';
              for (let k = 0; k < 9; k++) g.fillRect(X + k * 8.5, Y + 50, 4, 2);
            }
          }
          for (let n = 0; n < 12; n++) {
            g.fillStyle = n % 3 ? '#1f646e' : '#304582';
            g.fillRect(x + n * 19.5, y + 298, 16, 56);
            g.fillStyle = '#7ce0cb';
            for (let r = 0; r < 4; r++) g.fillRect(x + n * 19.5 + 3 * r, y + 300, 1, 52);
          }
          g.fillStyle = '#e7b56b';
          g.fillRect(x + 242, y, 2, 358);
          g.fillRect(x, y + 362, 244, 3);
        }
      }
    }),
  });
}

export function makeWaferGridMaterial() {
  return pbr('#ffffff', 0.88, 0.14, {
    envMapIntensity: 0.95,
    map: makeSurface(1024, 1024, (g, w, h) => {
      const grad = g.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0.0, '#7896b8');
      grad.addColorStop(0.28, '#95b2c9');
      grad.addColorStop(0.5, '#c69fc8');
      grad.addColorStop(0.72, '#73b3a8');
      grad.addColorStop(1.0, '#627999');
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
      const cell = 64;
      for (let y = 0; y < h; y += cell) {
        for (let x = 0; x < w; x += cell) {
          g.strokeStyle = 'rgba(20,26,38,0.65)';
          g.lineWidth = 2;
          g.strokeRect(x + 1, y + 1, cell - 2, cell - 2);
          g.fillStyle = 'rgba(255,255,255,0.16)';
          g.fillRect(x + 6, y + 6, cell * 0.42, cell * 0.42);
          g.fillStyle = 'rgba(25,40,65,0.22)';
          g.fillRect(x + 8, y + cell * 0.56, cell - 16, cell * 0.30);
        }
      }
    }),
  });
}

export const makeHaloTexture = () =>
  makeSurface(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [p, a] of [[0, 1], [0.18, 0.62], [0.42, 0.22], [0.74, 0.045], [1, 0]]) {
      r.addColorStop(p, `rgba(255,255,255,${a})`);
    }
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  });

export function createGeoKit(scene, haloTex) {
  const cache = new Map();
  const cached = (key, fn) => {
    if (!cache.has(key)) cache.set(key, fn());
    return cache.get(key);
  };
  const cube = new T.BoxGeometry();
  const sphereGeo = new T.SphereGeometry(1, 20, 14);

  function add(parent, obj, x = 0, y = 0, z = 0) {
    parent.add(obj);
    obj.position.set(x, y, z);
    return obj;
  }
  const group = (parent, x = 0, y = 0, z = 0) => add(parent, new T.Group(), x, y, z);
  function mesh(parent, geo, m, x = 0, y = 0, z = 0) {
    const o = add(parent, new T.Mesh(geo, m), x, y, z);
    o.castShadow = !m.transparent;
    o.receiveShadow = true;
    return o;
  }
  function rounded(w, h, d, r) {
    return cached([w, h, d, r].map((n) => n.toFixed(4)).join('/'), () => {
      const geo = new T.BoxGeometry(w, h, d, 5, 5, 5);
      const { position, normal } = geo.attributes;
      const half = V(w / 2, h / 2, d / 2);
      for (let i = 0; i < position.count; i++) {
        const v = new T.Vector3().fromBufferAttribute(position, i);
        const n = V(0, 0, 0);
        for (const k of ['x', 'y', 'z']) {
          const sign = Math.sign(v[k]);
          const step = Math.round((Math.abs(v[k]) / half[k]) * 5);
          n[k] = sign * (step - 1) / 4;
          v[k] = sign * (half[k] - r);
        }
        n.normalize();
        v.addScaledVector(n, r);
        position.setXYZ(i, v.x, v.y, v.z);
        normal.setXYZ(i, n.x, n.y, n.z);
      }
      return geo;
    });
  }
  function box(p, m, x, y, z, w, h, d, r = 0) {
    const obj = mesh(p, r ? rounded(w, h, d, Math.min(r, w / 2, h / 2, d / 2)) : cube, m, x, y, z);
    if (!r) obj.scale.set(w, h, d);
    return obj;
  }
  function cyl(p, m, x, y, z, r, h, sides = 32) {
    const obj = mesh(p, cached('c' + sides, () => new T.CylinderGeometry(1, 1, 1, sides)), m, x, y, z);
    obj.scale.set(r, h, r);
    return obj;
  }
  function ring(p, m, x, y, z, r, wire, seg = 48) {
    const o = mesh(p, cached(`o${r.toFixed(3)}/${wire.toFixed(3)}/${seg}`, () => new T.TorusGeometry(r, wire, 10, seg)), m, x, y, z);
    o.rotation.x = PI / 2;
    return o;
  }
  function top(p, m, x, y, z, w, d) {
    const o = mesh(p, cached('plane', () => new T.PlaneGeometry()), m, x, y, z);
    o.rotation.x = -PI / 2;
    o.scale.set(w, d, 1);
    o.castShadow = false;
    return o;
  }
  function sphere(p, m, x, y, z, r) {
    const o = mesh(p, sphereGeo, m, x, y, z);
    o.scale.setScalar(r);
    return o;
  }
  function halo(p, color, x, y, z, size, opacity = 0.7) {
    const o = add(
      p,
      new T.Sprite(
        new T.SpriteMaterial({
          map: haloTex,
          color,
          transparent: true,
          opacity,
          depthWrite: false,
          blending: T.AdditiveBlending,
          toneMapped: false,
        })
      ),
      x,
      y,
      z
    );
    o.scale.setScalar(size);
    return o;
  }
  function shadowBlob(p, x, y, z, w, d, alpha = 0.68) {
    return top(
      p,
      new T.MeshBasicMaterial({ map: haloTex, color: 0, opacity: alpha, transparent: true, depthWrite: false }),
      x,
      y,
      z,
      w,
      d
    );
  }
  function batch(p) {
    const sets = new Map();
    for (const obj of p.children) {
      if (!obj.isMesh || obj.material.transparent || obj.isInstancedMesh) continue;
      const key = `${obj.geometry.id}/${obj.material.id}`;
      if (!sets.has(key)) sets.set(key, []);
      sets.get(key).push(obj);
    }
    for (const list of sets.values()) {
      if (list.length < 3) continue;
      const a = list[0];
      const inst = new T.InstancedMesh(a.geometry, a.material, list.length);
      inst.castShadow = a.castShadow;
      inst.receiveShadow = true;
      list.forEach((obj, i) => {
        obj.updateMatrix();
        inst.setMatrixAt(i, obj.matrix);
        p.remove(obj);
      });
      p.add(inst);
    }
  }
  function traceGeometry(points, width, height, bevel) {
    const path = points.map((v) => new T.Vector2(v.x, -v.z));
    const perp = path.slice(1).map((v, i) => {
      const d = v.clone().sub(path[i]).normalize();
      return new T.Vector2(d.y, -d.x);
    });
    const edge = (sign) =>
      path.map((v, i) => {
        const a = perp[Math.max(0, i - 1)];
        const b = perp[Math.min(i, perp.length - 1)];
        const m = a.clone().add(b).normalize();
        return v.clone().addScaledVector(m, (sign * (width / 2 - bevel)) / m.dot(a));
      });
    const profile = new T.Shape([...edge(1), ...edge(-1).reverse()]);
    return new T.ExtrudeGeometry(profile, {
      depth: height - 2 * bevel,
      bevelSegments: 2,
      bevelSize: bevel,
      bevelThickness: bevel,
    })
      .rotateX(-PI / 2)
      .translate(0, bevel - height / 2, 0);
  }
  function screw(p, M, x, y, z, r = 0.13) {
    cyl(p, M.gunmetal, x, y, z, r * 1.3, 0.032, 20);
    cyl(p, M.tin, x, y + 0.03, z, r, 0.05, 20);
    for (const a of [0.47, 2.04]) box(p, M.black, x, y + 0.058, z, r * 1.32, 0.008, r * 0.25).rotation.y = a;
  }
  function smd(p, M, x, y, z, a = 1, body = null) {
    box(p, M.tin, x, y + 0.036 * a, z, 0.22 * a, 0.07 * a, 0.105 * a);
    box(p, body || M.ceramic, x, y + 0.044 * a, z, 0.14 * a, 0.08 * a, 0.11 * a);
  }
  function ic(p, M, x, y, z, s) {
    box(p, M.black, x, y + 0.075, z, s, 0.145, s, 0.03);
    cyl(p, M.resin, x - s * 0.34, y + 0.155, z + s * 0.34, 0.04, 0.012, 12);
    for (let i = -3; i <= 3; i++) {
      for (const j of [-1, 1]) {
        box(p, M.tin, x + i * s * 0.12, y + 0.042, z + j * s * 0.51, 0.036, 0.06, s * 0.16);
        box(p, M.tin, x + j * s * 0.51, y + 0.042, z + i * s * 0.12, s * 0.16, 0.06, 0.036);
      }
    }
  }
  function cap(p, M, x, z, m) {
    box(p, M.black, x, 0.04, z, 0.38, 0.08, 0.38);
    cyl(p, m, x, 0.26, z, 0.185, 0.44, 24);
    cyl(p, M.metal, x, 0.49, z, 0.16, 0.02, 24);
  }
  function socLid(p, M, w, d, title = '3nm SoC · 20B', sub = 'SILICON DIE · 105 mm²') {
    box(p, M.black, 0, 0.025, 0, w, 0.05, d, 0.022);
    box(p, M.metal, 0, 0.10, 0, w - 0.02, 0.14, d - 0.02, 0.06);
    box(p, M.gunmetal, 0, 0.168, 0, w - 0.18, 0.032, d - 0.18, 0.015);
    box(p, M.metal, 0, 0.205, 0, w - 0.24, 0.105, d - 0.24, 0.045);
    const rng = createRng(931);
    const etch = makeSurface(512, 512, (g) => {
      g.fillStyle = '#2d2b2e';
      g.beginPath();
      g.moveTo(28, 488);
      g.lineTo(28, 456);
      g.lineTo(60, 488);
      g.fill();
      for (let i = 0; i < 16; i++) {
        for (let j = 0; j < 16; j++) {
          if (rng() < 0.5 || i === 0 || j === 15) g.fillRect(422 + i * 3.5, 405 + j * 3.5, 3, 3);
        }
      }
      for (let i = 0; i < 78; i++) g.fillRect(62 + i * 2.2, 430, 1 + rng(), 16);
      g.font = 'bold 34px Arial';
      g.fillText(title, 54, 118);
      g.font = 'bold 20px Menlo, monospace';
      g.fillText(sub, 54, 158);
      g.fillText('N3E · 15+ BEOL', 54, 192);
      for (let j = 0; j < 510; j++) {
        g.fillStyle = j % 2 ? 'rgba(30,26,22,0.06)' : 'rgba(255,254,244,0.08)';
        g.fillRect(2 + rng() * 90, j, 320 + rng() * 90, 0.8);
      }
    });
    top(p, new T.MeshBasicMaterial({ map: etch, transparent: true, depthWrite: false, opacity: 0.78 }), 0, 0.261, 0, w - 0.30, d - 0.30);
  }
  return { cached, cube, sphereGeo, add, group, mesh, rounded, box, cyl, ring, top, sphere, halo, shadowBlob, batch, traceGeometry, screw, smd, ic, cap, socLid };
}

export function initChipStage({ id, title, duration, events = [], daylight = false, warmEnv = true, fov = 32, exposure = 1.04, bgTint = null }) {
  const st = new ExplainerStage({ id, title, duration, fps: 30, events });
  const world = createPhysicalWorld('noir-maquette', { floor: false, fov, fogDensity: 0, exposure, shadowSpan: 11 });
  const { scene, camera, renderer, sun, hemi, rim } = world;
  camera.near = 0.28;
  sun.position.set(-5.5, 13, 6.8);
  sun.color.set(daylight ? '#fff9ef' : '#fff5ea');
  sun.intensity = daylight ? 2.45 : 2.18;
  sun.shadow.normalBias = 0.009;
  sun.shadow.bias = -0.00014;
  rim.color.set(daylight ? '#dcedff' : '#d6eeff');
  rim.position.set(4, 6, -9);
  rim.intensity = daylight ? 0.95 : 1.72;
  hemi.color.set('#ffffff');
  hemi.groundColor.set(daylight ? '#c9c4bb' : '#c8bba9');
  hemi.intensity = daylight ? 0.96 : 0.62;
  const accent = new T.PointLight(0xffb634, 0, 7);
  scene.add(accent);

  const env = createStudioEnv(warmEnv);
  scene.environment = env;
  scene.environmentIntensity = daylight ? 0.65 : 0.80;
  const sweepTex = createSweep(daylight, bgTint);
  const haloTex = makeHaloTexture();
  const M = createMaterials();
  const K = createGeoKit(scene, haloTex);

  const grain = makeSurface(280, 280, (g, w, h) => {
    const rng = createRng(323);
    const px = g.createImageData(w, h);
    for (let i = 0; i < px.data.length; i += 4) {
      const v = rng() * 255;
      px.data.set([v, v, v, 255], i);
    }
    g.putImageData(px, 0, 0);
  });
  const grainPattern = st.ctx.createPattern(grain.image, 'repeat');

  function frame(target, az, el, span, cx = 0.5, cy = 0.44) {
    if (Math.abs(camera.aspect - st.W / st.H) > 1e-4) {
      camera.aspect = st.W / st.H;
    }
    const dist = span / (2 * Math.tan((camera.fov * PI) / 360) * Math.min(1, st.W / st.H));
    camera.position
      .set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
      .multiplyScalar(dist)
      .add(target);
    camera.lookAt(target);
    camera.setViewOffset(st.W, st.H, (0.5 - cx) * st.W, (0.5 - cy) * st.H, st.W, st.H);
    camera.updateMatrixWorld();
  }

  function drawLabels(tags) {
    const { ctx, safe, W, H, isPortrait: P } = st;
    for (const { text, sub, anchor, side = -1, y = 0.16, alpha = 1, color = CYAN, alignX, via } of tags) {
      if (alpha <= 0.02) continue;
      const ndc = anchor.clone().project(camera);
      const ax = clamp((1 + ndc.x) * W * 0.5, 16, W - 16);
      const ay = clamp((1 - ndc.y) * H * 0.5, 16, H - 16);
      const left = side < 0;
      const x = alignX !== undefined ? W * alignX : left ? safe.left + 20 : safe.right - 20;
      const size = P ? 50 : 50;
      // Clamp cleanly ABOVE bottom 280px Hindi caption zone in portrait!
      const maxY = P ? 0.72 : 0.86;
      const ly = safe.y + clamp(y, 0.04, maxY) * safe.h;
      const bright = color === TEAL_DARK;
      const outline = bright ? '#fffffff0' : '#0b0d12f2';

      ctx.save();
      ctx.globalAlpha = alpha;
      // Sleek dark/light frosted pill backing so callouts stay 100% razor-readable over molten pools, wafers & copper traces
      const estW = Math.min(P ? 580 : 490, Math.max(text.length * size * 0.62, sub ? sub.length * (P ? 18 : 16) : 0) + 40);
      const pillH = sub ? size * 1.72 : size * 1.24;
      const pillX = left && alignX === undefined ? x - 18 : x - estW + 18;
      const pillY = ly - size * 0.60;
      ctx.fillStyle = bright ? 'rgba(248,250,252,0.86)' : 'rgba(10,12,18,0.78)';
      ctx.strokeStyle = bright ? 'rgba(15,92,110,0.45)' : (color === YELLOW ? 'rgba(255,224,61,0.48)' : 'rgba(40,220,255,0.48)');
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, estW, pillH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.shadowColor = bright ? 'rgba(255,255,255,0.35)' : color === YELLOW ? 'rgba(255,162,0,0.55)' : 'rgba(0,180,255,0.55)';
      ctx.shadowBlur = bright ? 4 : 8;
      const { width } = st.drawText(text, x, ly, {
        size,
        weight: 700,
        letterSpacing: 1.0,
        family: '"Avenir Next", "Trebuchet MS", Verdana, sans-serif',
        color,
        align: left && alignX === undefined ? 'left' : 'right',
        baseline: 'middle',
        maxWidth: P ? 540 : 460,
        strokeColor: outline,
        strokeWidth: bright ? 1.5 : 2.2,
        role: 'component',
      });
      if (sub) {
        st.drawText(sub, x, ly + size * 0.72, {
          size: P ? 26 : 24,
          weight: 600,
          letterSpacing: 1.5,
          family: 'Menlo, "JetBrains Mono", monospace',
          color: bright ? '#1f2937' : '#e2ebf5',
          align: left && alignX === undefined ? 'left' : 'right',
          baseline: 'middle',
          maxWidth: P ? 540 : 450,
          strokeColor: outline,
          strokeWidth: 1.4,
          role: 'label',
        });
      }
      const base = ly + (ay < ly ? -size * 0.62 : (sub ? size * 1.14 : size * 0.66));
      const start = alignX !== undefined && left ? x - width + 4 : x - side * 4;
      const elbow = alignX !== undefined && left ? x + 6 : x - side * (Math.min(width, 280) + 10);
      ctx.shadowBlur = 0;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(start, base);
      ctx.lineTo(elbow, base);
      if (via) {
        const v = via.clone().project(camera);
        ctx.lineTo((1 + v.x) * W * 0.5, (1 - v.y) * H * 0.5);
      }
      ctx.lineTo(ax, ay);
      ctx.lineWidth = 6.5;
      ctx.strokeStyle = outline;
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ax, ay, 5.2, 0, TAU);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
    }
  }

  function finishFrame(dayVignette = false, tags = []) {
    const { W, H, ctx } = st;
    if (renderer.domElement.width !== W || renderer.domElement.height !== H) renderer.setSize(W, H, false);
    renderer.render(scene, camera);
    ctx.drawImage(renderer.domElement, 0, 0, W, H);
    const vig = ctx.createRadialGradient(W * 0.5, H * 0.42, H * 0.14, W * 0.5, H * 0.48, Math.hypot(W, H) * 0.54);
    vig.addColorStop(0, 'rgba(10,8,5,0)');
    vig.addColorStop(1, dayVignette ? 'rgba(20,22,22,0.12)' : 'rgba(6,7,10,0.38)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.globalAlpha = 0.018;
    ctx.fillStyle = grainPattern;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    drawLabels(tags);
  }

  return { st, scene, camera, renderer, sun, hemi, rim, accent, sweepTex, haloTex, M, K, frame, finishFrame };
}

export function drawSunriseScreen(g, w, h) {
  const rng = createRng(217);
  const ramp = g.createLinearGradient(0, 0, 0, h);
  for (const [v, c] of [
    [0, '#123d82'],
    [0.24, '#4fc2dc'],
    [0.44, '#ffab78'],
    [0.61, '#ffe49e'],
    [0.65, '#f6c387'],
    [0.74, '#3ab0ba'],
    [1, '#0e324f'],
  ]) {
    ramp.addColorStop(v, c);
  }
  g.fillStyle = ramp;
  g.fillRect(0, 0, w, h);
  const fleck = (x, y, a, b, c) => {
    g.fillStyle = c;
    g.beginPath();
    g.ellipse(x, y, a, b, 0, 0, TAU);
    g.fill();
  };
  for (let i = 0; i < 32; i++) {
    const x = rng() * w;
    const y = rng() * h * 0.42;
    for (let j = 0; j < 22; j++) {
      const r = rng() * 20;
      fleck(x + (rng() - 0.5) * 160, y - rng() * r, 8 + r * 1.8, r * 0.5, 'rgba(255,241,212,0.18)');
    }
  }
  g.shadowColor = '#ffca54';
  g.shadowBlur = 46;
  g.fillStyle = '#fff5c2';
  g.beginPath();
  g.arc(w * 0.52, h * 0.41, w * 0.082, 0, TAU);
  g.fill();
  g.shadowBlur = 0;
  function ridge(base, slope, amp, col) {
    g.beginPath();
    g.moveTo(0, base);
    let n = 0;
    for (let x = 0; x <= w; x += 4) {
      n = 0.84 * n + rng() - 0.5;
      const y = base - Math.abs(x - w * 0.51) * slope - amp * (0.38 * Math.sin(x * 0.018) + 0.17 * Math.cos(x * 0.05) + n * 0.22 + 0.48);
      g.lineTo(x, y);
    }
    g.lineTo(w, h);
    g.lineTo(0, h);
    g.closePath();
    g.fillStyle = col;
    g.fill();
  }
  ridge(h * 0.58, 0.15, h * 0.18, '#c57778');
  ridge(h * 0.62, 0.21, h * 0.12, '#624d7d');
  ridge(h * 0.65, 0.18, h * 0.08, '#21526a');
  for (let j = 0; j < 420; j++) {
    const y = h * 0.64 + rng() * h * 0.36;
    g.fillStyle = j % 2 ? 'rgba(246,171,147,0.34)' : 'rgba(131,210,237,0.28)';
    g.fillRect(rng() * w, y, rng() * 76, 1.5 + rng() * 2.5);
    g.fillStyle = 'rgba(255,235,165,0.58)';
    g.fillRect(w * 0.52 + (rng() - 0.5) * (y - h * 0.52) * 1.1, y, 6 + rng() * 34, 1.6);
  }
  for (const side of [0, 1]) {
    g.save();
    if (side) {
      g.translate(w, 0);
      g.scale(-1, 1);
    }
    g.fillStyle = '#132f44';
    g.beginPath();
    g.moveTo(0, h * 0.56);
    g.lineTo(w * 0.38, h * 0.90);
    g.lineTo(w * 0.52, h);
    g.lineTo(0, h);
    g.closePath();
    g.fill();
    g.restore();
  }
}
