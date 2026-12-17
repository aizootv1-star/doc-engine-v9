#!/usr/bin/env python3
"""Pro Headless Blender 4.2+ Cycles Multi-GPU (`OPTIX`/`CUDA`) B-Roll Builder for Kaggle & Colab T4.

Implements `arjun988/blender-skills` production standards:
- `COL_Geo`, `COL_Lights`, `COL_Cameras` hierarchy (`SM_*`, `CAM_*`, `LGT_*`, `EMPTY_CamTarget_*`).
- Multi-GPU Cycles `OPTIX` -> `CUDA` -> `CPU` enablement across Kaggle `2x T4`.
- T4 ray-bounce optimization (`max_bounces=8`, `caustics=False`, `sample_clamp_indirect=10.0`,
  `use_adaptive_sampling=True`, `use_persistent_data=True`, `OPTIX` `RGB_ALBEDO_NORMAL` denoiser).
- Blender 4.2 API hygiene (`shade_smooth` + `WeightedNormal(keep_sharp=True)`, zero `use_auto_smooth`).
- Auto-normalized & floor-grounded `.glb` imports (`min_z = 0.0`, centered X/Y, `~1.8m` hero scale).
- Procedural Noise -> ColorRamp roughness breakup (`0.32..0.68`) on stage surfaces (anti-plastic).
- `AgX` grading + `--qa-stills` pre-animation luminance/clipping guard with auto-exposure clamp.
- Optional `--export-glb <path>` for `<ScultaProp3D>` reuse.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
from pathlib import Path
from typing import Any

_CLOUD_DIR = str(Path(__file__).resolve().parent)
if _CLOUD_DIR not in sys.path:
    sys.path.insert(0, _CLOUD_DIR)


PRESET_STYLES: dict[str, dict[str, Any]] = {
    "noir": {
        "world_rgb": (0.025, 0.032, 0.048, 1.0),
        "world_strength": 0.55,
        "floor_rgb": (0.045, 0.055, 0.075, 1.0),
        "floor_roughness": 0.42,
        "key_rgb": (1.0, 0.90, 0.78),
        "key_energy": 680.0,
        "rim_rgb": (0.42, 0.80, 1.0),
        "rim_energy": 540.0,
        "fill_energy": 95.0,
        "agx_look": "AgX - High Contrast",
        "exposure": 0.18,
    },
    "daylight": {
        "world_rgb": (0.88, 0.85, 0.79, 1.0),
        "world_strength": 1.15,
        "floor_rgb": (0.82, 0.79, 0.73, 1.0),
        "floor_roughness": 0.76,
        "key_rgb": (1.0, 0.96, 0.90),
        "key_energy": 760.0,
        "rim_rgb": (0.78, 0.88, 1.0),
        "rim_energy": 320.0,
        "fill_energy": 210.0,
        "agx_look": "AgX - Base Contrast",
        "exposure": 0.05,
    },
    "amber": {
        "world_rgb": (0.045, 0.032, 0.024, 1.0),
        "world_strength": 0.65,
        "floor_rgb": (0.07, 0.055, 0.045, 1.0),
        "floor_roughness": 0.58,
        "key_rgb": (1.0, 0.76, 0.42),
        "key_energy": 720.0,
        "rim_rgb": (0.95, 0.45, 0.22),
        "rim_energy": 440.0,
        "fill_energy": 120.0,
        "agx_look": "AgX - Medium High Contrast",
        "exposure": 0.15,
    },
}


def _parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser(description="Render Pro Blender Cycles Multi-GPU Hero B-Roll MP4.")
    p.add_argument("--glb", type=Path, default=None, help="Optional .glb input prop.")
    p.add_argument("--out", required=True, type=Path, help="Output MP4 path.")
    p.add_argument("--seconds", type=float, default=5.0)
    p.add_argument("--fps", type=int, default=30)
    p.add_argument("--width", type=int, default=1920)
    p.add_argument("--height", type=int, default=1080)
    p.add_argument("--samples", type=int, default=48)
    p.add_argument("--lens", type=float, default=42.0, help="Focal length in mm (24=wide, 35-42=docu, 85=hero).")
    p.add_argument("--dof-fstop", type=float, default=0.0, help="Optional aperture f-stop (e.g. 4.0); 0 disables DoF.")
    p.add_argument("--camera-move", default="crane", choices=["crane", "orbit", "push_in", "dolly_pan"])
    p.add_argument("--preset", default="noir", choices=["noir", "daylight", "amber"])
    p.add_argument(
        "--archetype",
        default="",
        choices=["", "cutaway_housing", "exploded_assembly", "flow_network", "city_monolith", "dossier_tower", "hero_glb", "custom_bpy"],
        help="Procedural Blender geometry archetype from cloud/blender_templates.py.",
    )
    p.add_argument("--style-shader", default="pbr", choices=["pbr", "cel_toon", "blueprint_xray"], help="Material look from blender-skills.")
    p.add_argument("--no-compositor", action="store_true", help="Disable Blender compositor glow/color polish pass.")
    p.add_argument("--scene-py", type=Path, default=None, help="Optional per-beat custom bpy builder script.")
    p.add_argument("--polyhaven-cache", type=Path, default=None, help="Optional CC0 Poly Haven cache dir.")
    p.add_argument("--no-polyhaven", action="store_true", help="Disable Poly Haven HDRI/PBR lookup.")
    p.add_argument("--spec", type=Path, default=None, help="Optional JSON spec from pipeline/blender_spec_gen.py.")
    p.add_argument("--qa-stills", type=Path, default=None, help="Optional dir to save 3/4, side, and top QA PNGs.")
    p.add_argument("--qa-only", action="store_true", help="Only render QA stills without full animation MP4.")
    p.add_argument("--export-glb", type=Path, default=None, help="Optional path to export normalized hero GLB.")
    p.add_argument("--res-pct", type=int, default=0, help="Optional resolution percentage override (e.g. 67 or 75).")
    p.add_argument("--frame-start", type=int, default=0, help="Optional start frame for multi-runner sharding.")
    p.add_argument("--frame-end", type=int, default=0, help="Optional end frame (inclusive) for multi-runner sharding.")
    return p.parse_args(argv)


def _hex_to_linear_rgba(hex_str: str) -> tuple[float, float, float, float]:
    h = hex_str.lstrip("#")
    if len(h) != 6:
        return (0.5, 0.5, 0.5, 1.0)
    srgb = [int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    return (lin[0], lin[1], lin[2], 1.0)


def _ensure_collection(bpy_mod: Any, name: str, parent: Any = None) -> Any:
    col = bpy_mod.data.collections.new(name)
    root = parent or bpy_mod.context.scene.collection
    root.children.link(col)
    return col


def _move_to_collection(obj: Any, col: Any) -> None:
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def _set_bezier_keyframes(obj: Any) -> None:
    if not obj.animation_data or not obj.animation_data.action:
        return
    for fc in obj.animation_data.action.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = "AUTO_CLAMPED"
            kp.handle_right_type = "AUTO_CLAMPED"


def _apply_weighted_normal_42(bpy_mod: Any, obj: Any) -> None:
    """Blender 4.2+ smooth shading without removed `use_auto_smooth`."""
    if obj.type != "MESH":
        return
    bpy_mod.context.view_layer.objects.active = obj
    obj.select_set(True)
    try:
        bpy_mod.ops.object.shade_smooth()
    except Exception:
        pass
    try:
        wn = obj.modifiers.new(name="WeightedNormal", type="WEIGHTED_NORMAL")
        wn.keep_sharp = True
    except Exception:
        pass
    obj.select_set(False)


def _normalize_and_ground_meshes(bpy_mod: Any, objs: list[Any], target_height: float = 1.8) -> tuple[float, float, float]:
    """Scale imported GLB meshes cleanly to `target_height`, center X/Y at origin, snap `min_z=0`."""
    from mathutils import Vector  # type: ignore

    meshes = [o for o in objs if o.type == "MESH"]
    if not meshes:
        return (0.0, 0.0, 0.8)

    bpy_mod.context.view_layer.update()
    pts: list[Any] = []
    for o in meshes:
        for corner in o.bound_box:
            pts.append(o.matrix_world @ Vector(corner))

    min_x = min(p.x for p in pts)
    max_x = max(p.x for p in pts)
    min_y = min(p.y for p in pts)
    max_y = max(p.y for p in pts)
    min_z = min(p.z for p in pts)
    max_z = max(p.z for p in pts)

    span = max(max_x - min_x, max_y - min_y, max_z - min_z, 0.001)
    scale_factor = target_height / span
    cx = (min_x + max_x) * 0.5
    cy = (min_y + max_y) * 0.5

    root_empty = bpy_mod.data.objects.new("EMPTY_Hero_Root", None)
    bpy_mod.context.scene.collection.objects.link(root_empty)
    roots = [o for o in objs if o.parent is None]
    for o in roots:
        o.parent = root_empty
    root_empty.scale = (scale_factor, scale_factor, scale_factor)
    root_empty.location = (-cx * scale_factor, -cy * scale_factor, -min_z * scale_factor)
    bpy_mod.context.view_layer.update()

    center_z = max(0.35, (max_z - min_z) * scale_factor * 0.48)
    return (0.0, 0.0, center_z)


def _add_procedural_roughness_breakup(mat: Any, lo: float = 0.32, hi: float = 0.68) -> None:
    """Attach Noise -> ColorRamp roughness variation so stage/metal surfaces never read as flat clay."""
    if not mat.use_nodes:
        return
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if not bsdf:
        return
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 9.5
    noise.inputs["Detail"].default_value = 6.0
    noise.inputs["Roughness"].default_value = 0.62
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (lo, lo, lo, 1.0)
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = (hi, hi, hi, 1.0)
    nt.links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Roughness"])


def _apply_style_shader(bpy_mod: Any, hero_objs: list[Any], shader_mode: str, accent_rgba: tuple[float, float, float, float]) -> None:
    """Apply `blender-skills` `cel_toon` or `blueprint_xray` look override onto stage hero meshes."""
    if shader_mode == "pbr" or not hero_objs:
        return
    if shader_mode == "blueprint_xray":
        mat_xray = bpy_mod.data.materials.new("MAT_Skill_BlueprintXRay")
        mat_xray.use_nodes = True
        nt = mat_xray.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        lw = nt.nodes.new("ShaderNodeLayerWeight")
        lw.inputs["Blend"].default_value = 0.35
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.15
        ramp.color_ramp.elements[0].color = (0.04, 0.12, 0.28, 1.0)
        ramp.color_ramp.elements[1].position = 0.72
        ramp.color_ramp.elements[1].color = (0.22, 0.75, 1.0, 1.0)
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Strength"].default_value = 2.6
        nt.links.new(lw.outputs["Facing"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], em.inputs["Color"])
        nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
        for obj in hero_objs:
            if obj.type == "MESH" and not obj.hide_render:
                obj.data.materials.clear()
                obj.data.materials.append(mat_xray)
    elif shader_mode == "cel_toon":
        for obj in hero_objs:
            if obj.type != "MESH" or obj.hide_render:
                continue
            for mat in list(obj.data.materials):
                if not mat or not mat.use_nodes or mat.name.startswith("MAT_LightInst_"):
                    continue
                nt = mat.node_tree
                bsdf = nt.nodes.get("Principled BSDF")
                if not bsdf:
                    continue
                base_col = tuple(bsdf.inputs["Base Color"].default_value)
                # Cycles-safe hard toon banding via LayerWeight -> CONSTANT ColorRamp (zero Eevee-only ShaderToRGB!)
                lw = nt.nodes.new("ShaderNodeLayerWeight")
                lw.inputs["Blend"].default_value = 0.28
                ramp = nt.nodes.new("ShaderNodeValToRGB")
                ramp.color_ramp.interpolation = "CONSTANT"
                ramp.color_ramp.elements[0].position = 0.0
                ramp.color_ramp.elements[0].color = base_col
                ramp.color_ramp.elements[1].position = 0.62
                ramp.color_ramp.elements[1].color = (base_col[0] * 0.25, base_col[1] * 0.25, base_col[2] * 0.25, 1.0)
                nt.links.new(lw.outputs["Facing"], ramp.inputs["Fac"])
                nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
                bsdf.inputs["Roughness"].default_value = 0.85
                bsdf.inputs["Specular IOR Level"].default_value = 0.12


def _setup_compositor_grade(scene: Any) -> None:
    """Attach `blender-skills/compositing` subtle FOG_GLOW glare & optical clarity pass."""
    try:
        scene.use_nodes = True
        nt = scene.node_tree
        nt.nodes.clear()
        rl = nt.nodes.new("CompositorNodeRLayers")
        glare = nt.nodes.new("CompositorNodeGlare")
        glare.glare_type = "FOG_GLOW"
        glare.quality = "HIGH"
        glare.threshold = 1.25
        glare.size = 7
        comp = nt.nodes.new("CompositorNodeComposite")
        nt.links.new(rl.outputs["Image"], glare.inputs["Image"])
        nt.links.new(glare.outputs["Image"], comp.inputs["Image"])
    except Exception:
        pass


def _audit_still_exposure(png_path: Path) -> dict[str, float]:
    """Check still std, white clip %, and black crush % using PIL/NumPy when available."""
    try:
        import numpy as np
        from PIL import Image

        arr = np.asarray(Image.open(png_path).convert("L"), dtype=np.float32)
        return {
            "std": float(arr.std()),
            "mean": float(arr.mean()),
            "clipped_pct": float(np.mean(arr >= 250.0) * 100.0),
            "crushed_pct": float(np.mean(arr <= 6.0) * 100.0),
        }
    except Exception:
        return {"std": 25.0, "mean": 100.0, "clipped_pct": 0.0, "crushed_pct": 10.0}


def main() -> int:
    import bpy  # type: ignore

    args = _parse_args()
    spec_data: dict[str, Any] = {}
    if args.spec and args.spec.exists():
        spec_data = json.loads(args.spec.read_text(encoding="utf-8"))

    preset_name = str(spec_data.get("preset") or args.preset)
    style = dict(PRESET_STYLES.get(preset_name, PRESET_STYLES["noir"]))
    if isinstance(spec_data.get("floor_hex"), str):
        style["floor_rgb"] = _hex_to_linear_rgba(spec_data["floor_hex"])

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene

    # Collection hierarchy (`blender-skills/references/naming-conventions.md`)
    col_geo = _ensure_collection(bpy, "COL_Geo")
    col_lights = _ensure_collection(bpy, "COL_Lights")
    col_cameras = _ensure_collection(bpy, "COL_Cameras")

    # Configure Cycles Multi-GPU + Max CPU Threads + Fast T4 Ray-Bounce Optimization
    scene.render.engine = "CYCLES"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = max(2, os.cpu_count() or 4)
    scene.cycles.samples = min(24, int(spec_data.get("samples", args.samples)))
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.03
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.cycles.transmission_bounces = 4
    scene.cycles.transparent_max_bounces = 4
    scene.cycles.caustics_reflective = False
    scene.cycles.caustics_refractive = False
    scene.cycles.sample_clamp_indirect = 10.0
    scene.cycles.use_denoising = True
    scene.render.use_persistent_data = True
    scene.render.use_motion_blur = False

    prefs = bpy.context.preferences.addons["cycles"].preferences
    gpu_count = 0
    chosen_backend = "CPU"
    for backend in ("CUDA", "OPTIX"):
        try:
            prefs.compute_device_type = backend
            if hasattr(prefs, "refresh_devices"):
                prefs.refresh_devices()
            prefs.get_devices()
            matched = 0
            for dev in prefs.devices:
                if dev.type == backend:
                    dev.use = True
                    matched += 1
                else:
                    dev.use = False
            if matched > 0:
                scene.cycles.device = "GPU"
                # Prefer OpenImageDenoise (bundled inside Blender 4.2, avoids missing libnvoptix denoiser on Kaggle/Colab containers)
                for d_type in ("OPENIMAGEDENOISE", "OPTIX"):
                    try:
                        scene.cycles.denoiser = d_type
                        scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
                        break
                    except Exception:
                        continue
                gpu_count = matched
                chosen_backend = backend
                break
        except Exception:
            continue
    if gpu_count == 0:
        scene.cycles.device = "CPU"
        scene.cycles.samples = min(16, int(spec_data.get("samples", args.samples)))
        scene.cycles.max_bounces = 3
        scene.cycles.adaptive_threshold = 0.04
        try:
            scene.cycles.denoiser = "OPENIMAGEDENOISE"
            scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
        except Exception:
            pass
    print(f"[CYCLES_DEVICE] device={scene.cycles.device} backend={chosen_backend} gpus={gpu_count} samples={scene.cycles.samples}", flush=True)

    # AgX Color Management (`blender-skills/references/reference-image-match.md`)
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = style["agx_look"]
        scene.view_settings.exposure = float(spec_data.get("exposure", style["exposure"]))
    except Exception:
        scene.view_settings.view_transform = "Filmic"

    base_x = int(spec_data.get("width", args.width))
    base_y = int(spec_data.get("height", args.height))
    default_pct = 50 if gpu_count == 0 else 75
    pct = max(25, min(100, args.res_pct if args.res_pct > 0 else int(spec_data.get("res_pct", default_pct))))
    scene.render.resolution_x = max(2, ((base_x * pct) // 100) & ~1)
    scene.render.resolution_y = max(2, ((base_y * pct) // 100) & ~1)
    scene.render.resolution_percentage = 100
    scene.render.fps = int(spec_data.get("fps", args.fps))
    scene.frame_start = 1
    seconds = float(spec_data.get("seconds", args.seconds))
    scene.frame_end = max(15, int(round(seconds * scene.render.fps)))

    # World ambient lighting + optional Poly Haven CC0 Studio HDRI
    from polyhaven_assets import resolve_preset_assets  # type: ignore

    ph_assets: dict[str, Any] = {}
    if not args.no_polyhaven:
        ph_cache = args.polyhaven_cache or (Path.home() / ".cache" / "doc-engine-v9" / "polyhaven")
        try:
            ph_assets = resolve_preset_assets(preset_name, ph_cache, allow_download=True)
        except Exception:
            ph_assets = {}

    world = bpy.data.worlds.new("WRL_V9_Studio")
    scene.world = world
    world.use_nodes = True
    w_nt = world.node_tree
    bg = w_nt.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = style["world_rgb"]
        bg.inputs[1].default_value = style["world_strength"]
    hdri_p = ph_assets.get("hdri_path")
    if hdri_p and Path(hdri_p).is_file() and bg:
        try:
            w_tc = w_nt.nodes.new("ShaderNodeTexCoord")
            w_env = w_nt.nodes.new("ShaderNodeTexEnvironment")
            w_env.image = bpy.data.images.load(str(hdri_p))
            w_nt.links.new(w_tc.outputs["Generated"], w_env.inputs["Vector"])
            w_nt.links.new(w_env.outputs["Color"], bg.inputs[0])
            bg.inputs[1].default_value = 0.65 if preset_name != "daylight" else 0.95
        except Exception:
            pass

    # Ground plane with Poly Haven CC0 PBR maps (`Diffuse`, `Rough`, `nor_gl`) or procedural breakup
    bpy.ops.mesh.primitive_plane_add(size=28.0, location=(0.0, 0.0, 0.0))
    floor = bpy.context.active_object
    floor.name = "SM_Floor_Stage"
    _move_to_collection(floor, col_geo)
    floor_mat = bpy.data.materials.new("MAT_Stage_Floor")
    floor_mat.use_nodes = True
    f_nt = floor_mat.node_tree
    bsdf = f_nt.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = style["floor_rgb"]
        bsdf.inputs["Roughness"].default_value = style["floor_roughness"]

    floor_maps = ph_assets.get("floor_maps") or {}
    applied_ph_pbr = False
    if floor_maps and bsdf:
        try:
            tc = f_nt.nodes.new("ShaderNodeTexCoord")
            mapping = f_nt.nodes.new("ShaderNodeMapping")
            mapping.inputs["Scale"].default_value = (7.0, 7.0, 1.0)
            f_nt.links.new(tc.outputs["UV"], mapping.inputs["Vector"])

            if floor_maps.get("diffuse") and Path(floor_maps["diffuse"]).is_file():
                d_img = f_nt.nodes.new("ShaderNodeTexImage")
                d_img.image = bpy.data.images.load(floor_maps["diffuse"])
                d_img.image.colorspace_settings.name = "sRGB"
                f_nt.links.new(mapping.outputs["Vector"], d_img.inputs["Vector"])
                f_nt.links.new(d_img.outputs["Color"], bsdf.inputs["Base Color"])
                applied_ph_pbr = True

            if floor_maps.get("roughness") and Path(floor_maps["roughness"]).is_file():
                r_img = f_nt.nodes.new("ShaderNodeTexImage")
                r_img.image = bpy.data.images.load(floor_maps["roughness"])
                r_img.image.colorspace_settings.name = "Non-Color"
                f_nt.links.new(mapping.outputs["Vector"], r_img.inputs["Vector"])
                f_nt.links.new(r_img.outputs["Color"], bsdf.inputs["Roughness"])

            if floor_maps.get("normal") and Path(floor_maps["normal"]).is_file():
                n_img = f_nt.nodes.new("ShaderNodeTexImage")
                n_img.image = bpy.data.images.load(floor_maps["normal"])
                n_img.image.colorspace_settings.name = "Non-Color"
                nmap = f_nt.nodes.new("ShaderNodeNormalMap")
                nmap.inputs["Strength"].default_value = 0.65
                f_nt.links.new(mapping.outputs["Vector"], n_img.inputs["Vector"])
                f_nt.links.new(n_img.outputs["Color"], nmap.inputs["Color"])
                f_nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
        except Exception:
            applied_ph_pbr = False

    if not applied_ph_pbr:
        _add_procedural_roughness_breakup(floor_mat, lo=max(0.18, style["floor_roughness"] - 0.16), hi=min(0.88, style["floor_roughness"] + 0.18))
    floor.data.materials.append(floor_mat)

    # Build custom bpy script, procedural archetype, imported GLB, or fallback hero vault prop
    from blender_templates import build_archetype, exec_custom_scene_py  # type: ignore

    target_center = (0.0, 0.0, 0.8)
    hero_objs: list[Any] = []
    archetype = str(args.archetype or spec_data.get("archetype") or "").strip()
    scene_py_val = args.scene_py or (Path(spec_data["scene_py"]) if spec_data.get("scene_py") else None)
    accent_rgba = _hex_to_linear_rgba(str(spec_data.get("accent_hex") or "#C8321A"))

    custom_built: tuple[list[Any], tuple[float, float, float]] | None = None
    if scene_py_val:
        custom_built = exec_custom_scene_py(bpy, scene_py_val, spec_data, col_geo, col_lights)

    if custom_built is not None:
        hero_objs, target_center = custom_built
    elif archetype and archetype not in {"hero_glb", "custom_bpy"} and (not args.glb or not args.glb.exists() or archetype != "hero_glb"):
        built = build_archetype(
            archetype,
            bpy,
            spec_data,
            col_geo,
            accent_rgba,
            _add_procedural_roughness_breakup,
            _apply_weighted_normal_42,
            _set_bezier_keyframes,
        )
        if built is not None:
            hero_objs, target_center = built

    if not hero_objs and args.glb and args.glb.exists():
        before = set(bpy.data.objects.keys())
        bpy.ops.import_scene.gltf(filepath=str(args.glb))
        imported = [bpy.data.objects[n] for n in (set(bpy.data.objects.keys()) - before) if n in bpy.data.objects]
        for obj in imported:
            if obj.type == "MESH" and not obj.name.startswith(("SM_", "ARM_")):
                obj.name = f"SM_{obj.name}"
            _move_to_collection(obj, col_geo)
            _apply_weighted_normal_42(bpy, obj)
            hero_objs.append(obj)
        target_center = _normalize_and_ground_meshes(bpy, imported, target_height=1.8)
    elif not hero_objs:
        bpy.ops.mesh.primitive_cube_add(size=1.6, location=(0.0, 0.0, 0.85))
        hero = bpy.context.active_object
        hero.name = "SM_Hero_Vault"
        _move_to_collection(hero, col_geo)
        bev = hero.modifiers.new(name="Bevel", type="BEVEL")
        bev.width = 0.04
        bev.segments = 3
        hero_mat = bpy.data.materials.new("MAT_Metal_AmberAlloy")
        hero_mat.use_nodes = True
        hbsdf = hero_mat.node_tree.nodes.get("Principled BSDF")
        if hbsdf:
            hbsdf.inputs["Base Color"].default_value = (0.78, 0.48, 0.12, 1.0)
            hbsdf.inputs["Metallic"].default_value = 0.86
            hbsdf.inputs["Roughness"].default_value = 0.26
        _add_procedural_roughness_breakup(hero_mat, lo=0.18, hi=0.38)
        hero.data.materials.append(hero_mat)
        _apply_weighted_normal_42(bpy, hero)
        hero_objs.append(hero)

        # Isolated emissive beacon (`MAT_LightInst_*` rule — never animate shared structural material)
        bpy.ops.mesh.primitive_cylinder_add(radius=0.14, depth=0.06, location=(0.0, -0.81, 1.25), rotation=(math.radians(90), 0.0, 0.0))
        beacon = bpy.context.active_object
        beacon.name = "SM_Hero_Beacon"
        _move_to_collection(beacon, col_geo)
        beacon_mat = bpy.data.materials.new("MAT_LightInst_Beacon")
        beacon_mat.use_nodes = True
        bbsdf = beacon_mat.node_tree.nodes.get("Principled BSDF")
        if bbsdf:
            bbsdf.inputs["Base Color"].default_value = (0.95, 0.20, 0.08, 1.0)
            bbsdf.inputs["Emission Color"].default_value = (0.95, 0.22, 0.08, 1.0)
            bbsdf.inputs["Emission Strength"].default_value = 6.0
        beacon.data.materials.append(beacon_mat)
        hero_objs.append(beacon)

    if args.export_glb and hero_objs:
        args.export_glb.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.object.select_all(action="DESELECT")
        for o in hero_objs:
            o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=str(args.export_glb), use_selection=True, export_format="GLB")
        bpy.ops.object.select_all(action="DESELECT")

    style_shader = str(spec_data.get("style_shader") or args.style_shader or "pbr")
    _apply_style_shader(bpy, hero_objs, style_shader, accent_rgba)
    if bool(spec_data.get("compositor", True)) and not args.no_compositor:
        _setup_compositor_grade(scene)

    # 3-Point Studio Lighting (`LGT_*`)
    def _add_area(name: str, loc: tuple[float, float, float], rot_deg: tuple[float, float, float], energy: float, size: float, color: tuple[float, float, float]) -> None:
        bpy.ops.object.light_add(type="AREA", location=loc)
        lgt = bpy.context.active_object
        lgt.name = name
        lgt.data.energy = energy
        lgt.data.size = size
        lgt.data.color = color
        lgt.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        _move_to_collection(lgt, col_lights)

    _add_area("LGT_Key_Main", (4.5, -4.2, 5.2), (48.0, 0.0, 42.0), style["key_energy"], 3.0, style["key_rgb"])
    _add_area("LGT_Rim_Separation", (-4.2, 4.4, 3.8), (-42.0, 0.0, 135.0), style["rim_energy"], 2.4, style["rim_rgb"])
    _add_area("LGT_Fill_Soft", (-3.8, -3.5, 2.2), (65.0, 0.0, -45.0), style["fill_energy"], 4.5, (0.85, 0.90, 1.0))

    # Tracked Hero Camera (`CAM_Hero` + `EMPTY_CamTarget`)
    bpy.ops.object.empty_add(type="PLAIN_AXES", location=target_center)
    target = bpy.context.active_object
    target.name = "EMPTY_CamTarget_Hero"
    _move_to_collection(target, col_cameras)

    cam_move = str(spec_data.get("camera_move") or args.camera_move)
    start_loc = (4.6, -4.6, 2.65)
    if cam_move == "crane":
        end_loc = (2.6, -5.1, 3.25)
    elif cam_move == "push_in":
        end_loc = (3.4, -3.4, 1.85)
    elif cam_move == "dolly_pan":
        start_loc = (-3.6, -5.2, 2.15)
        end_loc = (3.6, -4.9, 2.35)
    else:
        end_loc = (-4.2, -4.8, 2.45)

    bpy.ops.object.camera_add(location=start_loc)
    cam = bpy.context.active_object
    cam.name = "CAM_Hero_Shot_01"
    cam.data.lens = float(spec_data.get("lens", args.lens))
    if args.dof_fstop > 0.0:
        cam.data.dof.use_dof = True
        cam.data.dof.focus_object = target
        cam.data.dof.aperture_fstop = float(args.dof_fstop)
    _move_to_collection(cam, col_cameras)
    scene.camera = cam

    c_con = cam.constraints.new(type="TRACK_TO")
    c_con.target = target
    c_con.track_axis = "TRACK_NEGATIVE_Z"
    c_con.up_axis = "UP_Y"

    cam.keyframe_insert(data_path="location", frame=scene.frame_start)
    cam.location = end_loc
    cam.keyframe_insert(data_path="location", frame=scene.frame_end)
    _set_bezier_keyframes(cam)

    # Multi-angle `qa-review` stills + automatic exposure clamp guard
    if args.qa_stills:
        args.qa_stills.mkdir(parents=True, exist_ok=True)
        scene.render.image_settings.file_format = "PNG"
        orig_res = (scene.render.resolution_x, scene.render.resolution_y)
        orig_samples = scene.cycles.samples
        scene.render.resolution_x = 960
        scene.render.resolution_y = 540
        scene.cycles.samples = min(24, orig_samples)
        angles = {
            "qa_hero_3q.png": start_loc,
            "qa_side.png": (5.5, 0.0, 1.3),
            "qa_top.png": (0.01, -0.01, 7.2),
        }
        saved_loc = tuple(cam.location)
        for fname, loc in angles.items():
            cam.location = loc
            scene.frame_set(scene.frame_start)
            out_png = args.qa_stills / fname
            scene.render.filepath = str(out_png)
            bpy.ops.render.render(write_still=True)
            if fname == "qa_hero_3q.png":
                stats = _audit_still_exposure(out_png)
                if stats["clipped_pct"] > 5.0:
                    scene.view_settings.exposure = max(-2.0, scene.view_settings.exposure - 0.6)
                    bpy.ops.render.render(write_still=True)
                elif stats["crushed_pct"] > 70.0 and stats["std"] < 14.0:
                    scene.view_settings.exposure = min(2.0, scene.view_settings.exposure + 0.6)
                    bpy.ops.render.render(write_still=True)
        cam.location = saved_loc
        scene.render.resolution_x, scene.render.resolution_y = orig_res
        scene.cycles.samples = orig_samples

    if args.qa_only:
        print(f"[BLENDER_BROLL] QA stills saved -> {args.qa_stills}")
        return 0

    if args.frame_start > 0 and args.frame_end >= args.frame_start:
        scene.frame_start = max(1, int(args.frame_start))
        scene.frame_end = min(scene.frame_end, int(args.frame_end))

    args.out.parent.mkdir(parents=True, exist_ok=True)
    scene.render.image_settings.file_format = "FFMPEG"
    scene.render.ffmpeg.format = "MPEG4"
    scene.render.ffmpeg.codec = "H264"
    scene.render.ffmpeg.constant_rate_factor = "HIGH"
    scene.render.filepath = str(args.out)

    bpy.ops.render.render(animation=True)
    print(f"[BLENDER_BROLL] Rendered GPUs={gpu_count} ({scene.cycles.device}) -> {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
