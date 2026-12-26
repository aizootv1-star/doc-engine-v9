// V9 Universal 8-Law PBR Realism Library for WebGPU / WGSL (`cloud/headers/v9_realism.wgsl`).
// Prepended automatically by `cloud/vrooom_webgpu_runner.mjs` when `--with-realism-lib` is enabled.

fn v9Hash12(p: vec2f) -> f32 {
  var p3 = fract(vec3f(p.x, p.y, p.x) * 0.1031);
  p3 += dot(p3, vec3f(p3.y, p3.z, p3.x) + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

fn v9TpdfDither(px: vec2f, seed: f32) -> f32 {
  let r1 = v9Hash12(px + vec2f(seed * 13.7, seed * 29.3));
  let r2 = v9Hash12(px + vec2f(seed * 41.1 + 7.9, seed * 19.9 + 3.1));
  return (r1 + r2 - 1.0) / 255.0;
}

fn v9ClampDielectric(c: vec3f) -> vec3f {
  return clamp(c, vec3f(0.04), vec3f(0.85));
}

fn v9F0FromIor(ior: f32) -> f32 {
  let k = (ior - 1.0) / max(0.001, ior + 1.0);
  return k * k;
}

fn v9SchlickFresnel(ndotv: f32, f0: f32) -> f32 {
  return f0 + (1.0 - f0) * pow(clamp(1.0 - ndotv, 0.0, 1.0), 5.0);
}

fn v9BeerLambert(attnCol: vec3f, attnDist: f32, travel: f32) -> vec3f {
  let sigma = -log(max(attnCol, vec3f(0.001))) / max(0.001, attnDist);
  return exp(-sigma * max(0.0, travel));
}

fn v9Agx(col: vec3f) -> vec3f {
  let mIn = mat3x3f(
    vec3f(0.842479, 0.042328, 0.042376),
    vec3f(0.078434, 0.878469, 0.078434),
    vec3f(0.079224, 0.079166, 0.879143)
  );
  let mOut = mat3x3f(
    vec3f(1.196879, -0.052897, -0.052972),
    vec3f(-0.098021, 1.151903, -0.098043),
    vec3f(-0.099030, -0.098961, 1.151074)
  );
  var v = max(mIn * max(col, vec3f(0.0)), vec3f(1e-6));
  v = clamp((log2(v) + 12.47393) / 16.5, vec3f(0.0), vec3f(1.0));
  let v2 = v * v;
  let v4 = v2 * v2;
  v = 15.5 * v4 * v2 - 40.14 * v4 * v + 31.96 * v4 - 6.868 * v2 * v + 0.4298 * v2 + 0.1191 * v - 0.00232;
  return clamp(mOut * max(v, vec3f(0.0)), vec3f(0.0), vec3f(1.0));
}

fn v9LinearToSrgb(c: vec3f) -> vec3f {
  let lo = c * 12.92;
  let hi = 1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055;
  return select(hi, lo, c <= vec3f(0.0031308));
}

fn v9VignetteCos4(col: vec3f, uv: vec2f, strength: f32) -> vec3f {
  let q = (uv - 0.5) * 1.45;
  let r2 = dot(q, q);
  let vig = 1.0 / ((1.0 + r2 * strength) * (1.0 + r2 * strength));
  return col * clamp(vig, 0.42, 1.0);
}

// L061 Prisma Parity: AgX Punchy, Khronos Neutral, Turquin GGX & Cauchy RGB IOR
fn v9AgxPunchy(col: vec3f) -> vec3f {
  let mIn = mat3x3f(
    vec3f(0.842479, 0.042328, 0.042376),
    vec3f(0.078434, 0.878469, 0.078434),
    vec3f(0.079224, 0.079166, 0.879143)
  );
  let mOut = mat3x3f(
    vec3f(1.196879, -0.052897, -0.052972),
    vec3f(-0.098021, 1.151903, -0.098043),
    vec3f(-0.099030, -0.098961, 1.151074)
  );
  var v = max(mIn * max(col, vec3f(0.0)), vec3f(1e-6));
  v = clamp((log2(v) + 12.47393) / 16.5, vec3f(0.0), vec3f(1.0));
  let v2 = v * v;
  let v4 = v2 * v2;
  v = 15.5 * v4 * v2 - 40.14 * v4 * v + 31.96 * v4 - 6.868 * v2 * v + 0.4298 * v2 + 0.1191 * v - 0.00232;
  v = pow(max(v, vec3f(0.0)), vec3f(1.35));
  let grey = dot(v, vec3f(0.2126, 0.7152, 0.0722));
  v = vec3f(grey) + (v - vec3f(grey)) * 1.4;
  return clamp(mOut * max(v, vec3f(0.0)), vec3f(0.0), vec3f(1.0));
}

fn v9KhronosNeutral(col: vec3f) -> vec3f {
  let start = 0.76;
  let d = 0.24;
  var c = max(col, vec3f(0.0));
  let x = min(c.r, min(c.g, c.b));
  let offset = select(0.04, x - 6.25 * x * x, x < 0.08);
  c -= vec3f(offset);
  let peak = max(c.r, max(c.g, c.b));
  if (peak >= start) {
    let next = 1.0 - d * d / (peak + d - start);
    c *= next / max(peak, 1e-6);
    let g = 1.0 - 1.0 / (0.15 * (peak - next) + 1.0);
    c = mix(c, vec3f(next), g);
  }
  return clamp(c, vec3f(0.0), vec3f(1.0));
}

fn v9TurquinGgxEnergy(f0: vec3f, singleScatterE: f32) -> vec3f {
  let e = clamp(singleScatterE, 0.05, 1.0);
  return vec3f(1.0) + f0 * ((1.0 - e) / e);
}

fn v9CauchyIorRgb(baseIor: f32, dispersionB: f32) -> vec3f {
  return vec3f(
    baseIor + dispersionB / (0.65 * 0.65),
    baseIor + dispersionB / (0.55 * 0.55),
    baseIor + dispersionB / (0.45 * 0.45)
  );
}
