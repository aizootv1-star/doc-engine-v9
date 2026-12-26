#pragma once
/**
 * V9 Universal 8-Law PBR Realism Header for C++20 3D / Raymarching / Path-Tracing Shots (`cloud/headers/v9_realism_laws.hpp`).
 *
 * Enforces Laws 1-8 natively inside `cpp-3d` standalone renderers:
 *  - Linear floating-point math, AgX & ACES Filmic tone mapping, sRGB OETF
 *  - Physical dielectric F0 from IOR, dielectric albedo clamp [0.04, 0.85], Cook-Torrance GGX
 *  - Beer-Lambert absorption & Cauchy dispersion helpers
 *  - TPDF anti-banding dither before 8-bit/10-bit quantization
 *  - Deterministic clock helper `t = frameIndex / fps` (zero wall-clock randomness)
 */

#include <algorithm>
#include <cmath>
#include <cstdint>

namespace v9_realism {

struct Vec3 {
    float x = 0.0f, y = 0.0f, z = 0.0f;
    constexpr Vec3 operator+(const Vec3& o) const { return {x + o.x, y + o.y, z + o.z}; }
    constexpr Vec3 operator-(const Vec3& o) const { return {x - o.x, y - o.y, z - o.z}; }
    constexpr Vec3 operator*(float s) const { return {x * s, y * s, z * s}; }
    constexpr Vec3 operator*(const Vec3& o) const { return {x * o.x, y * o.y, z * o.z}; }
};

inline float clampf(float v, float lo, float hi) { return std::max(lo, std::min(hi, v)); }
inline float dot(const Vec3& a, const Vec3& b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline Vec3 normalize(const Vec3& v) {
    float l = std::sqrt(std::max(1e-8f, dot(v, v)));
    return {v.x / l, v.y / l, v.z / l};
}

// Law 8: Deterministic clock
inline double deterministicTimeSec(int frameIndex, int fps) {
    return static_cast<double>(frameIndex) / static_cast<double>(std::max(1, fps));
}

// Law 4: Dielectric albedo clamp [0.04, 0.85] & F0 from IOR
inline Vec3 clampDielectricAlbedo(const Vec3& c) {
    return {clampf(c.x, 0.04f, 0.85f), clampf(c.y, 0.04f, 0.85f), clampf(c.z, 0.04f, 0.85f)};
}

inline float f0FromIor(float ior) {
    float k = (ior - 1.0f) / std::max(0.001f, ior + 1.0f);
    return k * k;
}

inline float schlickFresnel(float ndotv, float f0) {
    float p = clampf(1.0f - ndotv, 0.0f, 1.0f);
    float p2 = p * p;
    return f0 + (1.0f - f0) * p2 * p2 * p;
}

// Law 4: Beer-Lambert absorption
inline Vec3 beerLambert(const Vec3& attenuationColor, float attenuationDist, float travelDist) {
    float invD = 1.0f / std::max(0.001f, attenuationDist);
    return {
        std::exp(std::log(clampf(attenuationColor.x, 0.001f, 1.0f)) * invD * travelDist),
        std::exp(std::log(clampf(attenuationColor.y, 0.001f, 1.0f)) * invD * travelDist),
        std::exp(std::log(clampf(attenuationColor.z, 0.001f, 1.0f)) * invD * travelDist),
    };
}

// Law 4: Trowbridge-Reitz GGX NDF
inline float distributionGgx(float ndoth, float roughness) {
    float a = roughness * roughness;
    float a2 = a * a;
    float denom = ndoth * ndoth * (a2 - 1.0f) + 1.0f;
    return a2 / std::max(1e-6f, 3.14159265f * denom * denom);
}

// Law 1: AgX approximation (matches src/core/cleanGlslLib.ts & blenderPostFx.ts)
inline Vec3 toneMapAgx(const Vec3& col) {
    float r = std::max(0.0f, col.x), g = std::max(0.0f, col.y), b = std::max(0.0f, col.z);
    float vx = 0.842479f * r + 0.078434f * g + 0.079224f * b;
    float vy = 0.042328f * r + 0.878469f * g + 0.079166f * b;
    float vz = 0.042376f * r + 0.078434f * g + 0.879143f * b;
    auto poly = [](float x) {
        float v = clampf((std::log2(std::max(1e-6f, x)) + 12.47393f) / 16.5f, 0.0f, 1.0f);
        float v2 = v * v, v4 = v2 * v2;
        return 15.5f * v4 * v2 - 40.14f * v4 * v + 31.96f * v4 - 6.868f * v2 * v + 0.4298f * v2 + 0.1191f * v - 0.00232f;
    };
    vx = poly(vx); vy = poly(vy); vz = poly(vz);
    return {
        clampf(1.196879f * vx - 0.098021f * vy - 0.099030f * vz, 0.0f, 1.0f),
        clampf(-0.052897f * vx + 1.151903f * vy - 0.098961f * vz, 0.0f, 1.0f),
        clampf(-0.052972f * vx - 0.098043f * vy + 1.151074f * vz, 0.0f, 1.0f),
    };
}

// L061 Prisma Parity: AgX Punchy (Benjamin Wrensch polynomial), Khronos Neutral, Turquin GGX & Cauchy RGB IOR
inline Vec3 toneMapAgxPunchy(const Vec3& col) {
    float r = std::max(0.0f, col.x), g = std::max(0.0f, col.y), b = std::max(0.0f, col.z);
    float vx = 0.842479f * r + 0.078434f * g + 0.079224f * b;
    float vy = 0.042328f * r + 0.878469f * g + 0.079166f * b;
    float vz = 0.042376f * r + 0.078434f * g + 0.879143f * b;
    auto poly = [](float x) {
        float v = clampf((std::log2(std::max(1e-6f, x)) + 12.47393f) / 16.5f, 0.0f, 1.0f);
        float v2 = v * v, v4 = v2 * v2;
        return 15.5f * v4 * v2 - 40.14f * v4 * v + 31.96f * v4 - 6.868f * v2 * v + 0.4298f * v2 + 0.1191f * v - 0.00232f;
    };
    vx = std::pow(std::max(0.0f, poly(vx)), 1.35f);
    vy = std::pow(std::max(0.0f, poly(vy)), 1.35f);
    vz = std::pow(std::max(0.0f, poly(vz)), 1.35f);
    float l = 0.2126f * vx + 0.7152f * vy + 0.0722f * vz;
    vx = l + (vx - l) * 1.4f;
    vy = l + (vy - l) * 1.4f;
    vz = l + (vz - l) * 1.4f;
    return {
        clampf(1.196879f * vx - 0.098021f * vy - 0.099030f * vz, 0.0f, 1.0f),
        clampf(-0.052897f * vx + 1.151903f * vy - 0.098961f * vz, 0.0f, 1.0f),
        clampf(-0.052972f * vx - 0.098043f * vy + 1.151074f * vz, 0.0f, 1.0f),
    };
}

inline Vec3 toneMapKhronosNeutral(const Vec3& col) {
    constexpr float start = 0.8f - 0.04f;
    constexpr float d = 1.0f - start;
    float cx = std::max(0.0f, col.x), cy = std::max(0.0f, col.y), cz = std::max(0.0f, col.z);
    float mn = std::min(cx, std::min(cy, cz));
    float off = mn < 0.08f ? mn - 6.25f * mn * mn : 0.04f;
    cx -= off; cy -= off; cz -= off;
    float peak = std::max(cx, std::max(cy, cz));
    if (peak >= start) {
        float next = 1.0f - d * d / (peak + d - start);
        float k = next / std::max(1e-6f, peak);
        float g = 1.0f - 1.0f / (0.15f * (peak - next) + 1.0f);
        cx = cx * k * (1.0f - g) + next * g;
        cy = cy * k * (1.0f - g) + next * g;
        cz = cz * k * (1.0f - g) + next * g;
    }
    return {clampf(cx, 0.0f, 1.0f), clampf(cy, 0.0f, 1.0f), clampf(cz, 0.0f, 1.0f)};
}

inline Vec3 turquinGgxEnergy(const Vec3& f0, float singleScatterE) {
    float e = clampf(singleScatterE, 0.05f, 1.0f);
    float k = (1.0f - e) / e;
    return {1.0f + f0.x * k, 1.0f + f0.y * k, 1.0f + f0.z * k};
}

inline Vec3 cauchyIorRgb(float baseIor, float dispersionB) {
    return {
        baseIor + dispersionB / (0.65f * 0.65f),
        baseIor + dispersionB / (0.55f * 0.55f),
        baseIor + dispersionB / (0.45f * 0.45f),
    };
}

// Law 1: Linear -> sRGB OETF + TPDF dither
inline float hash12(float px, float py) {
    float h = std::sin(px * 127.1f + py * 311.7f) * 43758.5453f;
    return h - std::floor(h);
}

inline uint8_t linearToSrgbByteDither(float lin, float px, float py, int frameSeed) {
    float c = clampf(lin, 0.0f, 1.0f);
    float s = (c <= 0.0031308f) ? c * 12.92f : 1.055f * std::pow(c, 1.0f / 2.4f) - 0.055f;
    float r1 = hash12(px + frameSeed * 13.7f, py + frameSeed * 29.3f);
    float r2 = hash12(px + frameSeed * 41.1f + 7.9f, py + frameSeed * 19.9f + 3.1f);
    float dither = (r1 + r2 - 1.0f) / 255.0f;
    return static_cast<uint8_t>(std::lround(clampf(s + dither, 0.0f, 1.0f) * 255.0f));
}

}  // namespace v9_realism
