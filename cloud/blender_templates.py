#!/usr/bin/env python3
"""Procedural Blender 4.2+ Archetype Builders (`blender-skills` Standards).

Creates topic-appropriate 3D documentary geometry in `COL_Geo` when a shot needs
custom mechanical cutaways, exploded hardware assemblies, pipeline flows, city-scale
monoliths, architectural dossier scenes, or arbitrary per-beat Python `bpy` scripts.
"""

from __future__ import annotations

import importlib.util
import math
from pathlib import Path
from typing import Any, Callable


def _pbr_mat(
    bpy_mod: Any,
    name: str,
    rgba: tuple[float, float, float, float],
    metallic: float = 0.25,
    roughness: float = 0.42,
    rough_hook: Callable[[Any, float, float], None] | None = None,
) -> Any:
    mat = bpy_mod.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
    if rough_hook and metallic < 0.95:
        rough_hook(mat, max(0.14, roughness - 0.14), min(0.88, roughness + 0.14))
    return mat


def _emissive_mat(
    bpy_mod: Any,
    name: str,
    rgba: tuple[float, float, float, float],
    strength: float = 6.5,
) -> Any:
    mat = bpy_mod.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Emission Color"].default_value = rgba
        bsdf.inputs["Emission Strength"].default_value = strength
    return mat


def _register_obj(
    bpy_mod: Any,
    obj: Any,
    name: str,
    col: Any,
    mat: Any,
    wn_hook: Callable[[Any, Any], None] | None = None,
    bevel_width: float = 0.0,
) -> Any:
    obj.name = name
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)
    if bevel_width > 0.0 and obj.type == "MESH":
        bev = obj.modifiers.new(name="Bevel", type="BEVEL")
        bev.width = bevel_width
        bev.segments = 3
    if mat and obj.type == "MESH":
        obj.data.materials.append(mat)
    if wn_hook:
        wn_hook(bpy_mod, obj)
    return obj


def _keyframe_loc_rot(obj: Any, frame: int, loc: tuple[float, float, float] | None = None, rot: tuple[float, float, float] | None = None) -> None:
    if loc is not None:
        obj.location = loc
        obj.keyframe_insert(data_path="location", frame=frame)
    if rot is not None:
        obj.rotation_euler = rot
        obj.keyframe_insert(data_path="rotation_euler", frame=frame)


def build_cutaway_housing(
    bpy_mod: Any,
    spec: dict[str, Any],
    col_geo: Any,
    accent_rgba: tuple[float, float, float, float],
    rough_hook: Callable[[Any, float, float], None] | None,
    wn_hook: Callable[[Any, Any], None] | None,
    bezier_hook: Callable[[Any], None],
) -> tuple[list[Any], tuple[float, float, float]]:
    """Boolean-free clean 270-deg cutaway industrial casing revealing glowing rotor core."""
    f0 = bpy_mod.context.scene.frame_start
    f1 = bpy_mod.context.scene.frame_end
    objs: list[Any] = []

    mat_shell = _pbr_mat(bpy_mod, "MAT_Cutaway_Steel", (0.24, 0.27, 0.31, 1.0), metallic=0.84, roughness=0.34, rough_hook=rough_hook)
    mat_copper = _pbr_mat(bpy_mod, "MAT_Core_Copper", (0.82, 0.42, 0.16, 1.0), metallic=0.92, roughness=0.24, rough_hook=rough_hook)
    mat_glow = _emissive_mat(bpy_mod, "MAT_LightInst_CoreEnergy", accent_rgba, strength=7.5)

    # Outer cylindrical housing base + solidifying sleeve leaving front-right quadrant open
    bpy_mod.ops.mesh.primitive_cylinder_add(vertices=48, radius=1.25, depth=2.1, location=(0.0, 0.0, 1.12))
    shell = _register_obj(bpy_mod, bpy_mod.context.active_object, "SM_Outer_Casing", col_geo, mat_shell, wn_hook, bevel_width=0.015)

    bpy_mod.ops.mesh.primitive_cube_add(size=1.45, location=(0.72, -0.72, 1.25))
    cutter = _register_obj(bpy_mod, bpy_mod.context.active_object, "SM_Section_Cutter", col_geo, None, None)
    cutter.display_type = "WIRE"
    cutter.hide_render = True
    bool_mod = shell.modifiers.new(name="CutawaySlice", type="BOOLEAN")
    bool_mod.operation = "DIFFERENCE"
    bool_mod.object = cutter
    objs.extend([shell, cutter])

    # Internal reciprocating core & copper stator rings
    bpy_mod.ops.mesh.primitive_cylinder_add(vertices=36, radius=0.48, depth=1.75, location=(0.0, 0.0, 1.15))
    rotor = _register_obj(bpy_mod, bpy_mod.context.active_object, "SM_Internal_Rotor", col_geo, mat_copper, wn_hook)
    _keyframe_loc_rot(rotor, f0, loc=(0.0, 0.0, 1.15), rot=(0.0, 0.0, 0.0))
    _keyframe_loc_rot(rotor, f1, loc=(0.0, 0.0, 1.48), rot=(0.0, 0.0, math.radians(160)))
    bezier_hook(rotor)
    objs.append(rotor)

    for idx, z_pos in enumerate((0.62, 1.12, 1.62)):
        bpy_mod.ops.mesh.primitive_torus_add(major_radius=0.78, minor_radius=0.075, location=(0.0, 0.0, z_pos))
        ring = _register_obj(bpy_mod, bpy_mod.context.active_object, f"SM_Coil_Ring_{idx:02d}", col_geo, mat_glow if idx == 1 else mat_copper, wn_hook)
        objs.append(ring)

    return objs, (0.0, 0.0, 1.12)


def build_exploded_assembly(
    bpy_mod: Any,
    spec: dict[str, Any],
    col_geo: Any,
    accent_rgba: tuple[float, float, float, float],
    rough_hook: Callable[[Any, float, float], None] | None,
    wn_hook: Callable[[Any, Any], None] | None,
    bezier_hook: Callable[[Any], None],
) -> tuple[list[Any], tuple[float, float, float]]:
    """4-tier silicon/hardware stacked assembly that explodes vertically to expose inner die."""
    f0 = bpy_mod.context.scene.frame_start
    f1 = bpy_mod.context.scene.frame_end
    objs: list[Any] = []

    mat_pcb = _pbr_mat(bpy_mod, "MAT_Substrate_Slate", (0.08, 0.14, 0.18, 1.0), metallic=0.25, roughness=0.46, rough_hook=rough_hook)
    mat_silicon = _pbr_mat(bpy_mod, "MAT_Silicon_Die", (0.14, 0.18, 0.24, 1.0), metallic=0.88, roughness=0.18, rough_hook=rough_hook)
    mat_copper = _pbr_mat(bpy_mod, "MAT_Via_Copper", (0.86, 0.48, 0.20, 1.0), metallic=0.92, roughness=0.28, rough_hook=rough_hook)
    mat_trace = _emissive_mat(bpy_mod, "MAT_LightInst_GateSignal", accent_rgba, strength=7.0)

    layers = [
        ("SM_Layer_BasePCB", (2.6, 2.0, 0.16), mat_pcb, 0.25, 0.25),
        ("SM_Layer_Routing", (2.2, 1.65, 0.12), mat_copper, 0.44, 0.85),
        ("SM_Layer_CoreDie", (1.35, 1.15, 0.14), mat_trace, 0.62, 1.48),
        ("SM_Layer_HeatSpreader", (2.4, 1.85, 0.18), mat_silicon, 0.82, 2.25),
    ]
    for name, dims, mat, z0, z1 in layers:
        bpy_mod.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, z0))
        slab = bpy_mod.context.active_object
        slab.scale = dims
        _register_obj(bpy_mod, slab, name, col_geo, mat, wn_hook, bevel_width=0.025)
        _keyframe_loc_rot(slab, f0, loc=(0.0, 0.0, z0))
        _keyframe_loc_rot(slab, f1, loc=(0.0, 0.0, z1))
        bezier_hook(slab)
        objs.append(slab)

    # Corner alignment standoff pins
    for idx, (px, py) in enumerate(((-1.05, -0.78), (1.05, -0.78), (-1.05, 0.78), (1.05, 0.78))):
        bpy_mod.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.045, depth=2.1, location=(px, py, 1.15))
        pin = _register_obj(bpy_mod, bpy_mod.context.active_object, f"SM_GuidePin_{idx:02d}", col_geo, mat_copper, wn_hook)
        objs.append(pin)

    return objs, (0.0, 0.0, 1.25)


def build_flow_network(
    bpy_mod: Any,
    spec: dict[str, Any],
    col_geo: Any,
    accent_rgba: tuple[float, float, float, float],
    rough_hook: Callable[[Any, float, float], None] | None,
    wn_hook: Callable[[Any, Any], None] | None,
    bezier_hook: Callable[[Any], None],
) -> tuple[list[Any], tuple[float, float, float]]:
    """Curved armored cable / pipeline corridor with glowing signal pulses traveling along Bezier path."""
    f0 = bpy_mod.context.scene.frame_start
    f1 = bpy_mod.context.scene.frame_end
    objs: list[Any] = []

    mat_pipe = _pbr_mat(bpy_mod, "MAT_Conduit_Armor", (0.16, 0.20, 0.26, 1.0), metallic=0.80, roughness=0.38, rough_hook=rough_hook)
    mat_node = _pbr_mat(bpy_mod, "MAT_Repeater_Hub", (0.34, 0.38, 0.44, 1.0), metallic=0.85, roughness=0.30, rough_hook=rough_hook)
    mat_pulse = _emissive_mat(bpy_mod, "MAT_LightInst_DataPulse", accent_rgba, strength=9.0)

    bpy_mod.ops.curve.primitive_bezier_curve_add(location=(0.0, 0.0, 0.0))
    curve_obj = bpy_mod.context.active_object
    curve_obj.name = "SM_Flow_Conduit"
    for c in list(curve_obj.users_collection):
        c.objects.unlink(curve_obj)
    col_geo.objects.link(curve_obj)
    curve_obj.data.bevel_depth = 0.095
    curve_obj.data.bevel_resolution = 6
    curve_obj.data.materials.append(mat_pipe)

    pts = curve_obj.data.splines[0].bezier_points
    pts.add(2)
    coords = [(-2.6, -1.2, 0.45), (-0.8, 0.4, 0.72), (0.9, -0.35, 0.65), (2.6, 1.15, 0.55)]
    for pt, co in zip(pts, coords):
        pt.co = co
        pt.handle_left_type = "AUTO"
        pt.handle_right_type = "AUTO"
    objs.append(curve_obj)

    for idx, co in enumerate((coords[0], coords[2], coords[3])):
        bpy_mod.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.26, depth=0.65, location=(co[0], co[1], co[2]))
        hub = _register_obj(bpy_mod, bpy_mod.context.active_object, f"SM_Flow_Hub_{idx:02d}", col_geo, mat_node, wn_hook)
        objs.append(hub)

    # Traveling optical packet along conduit
    bpy_mod.ops.mesh.primitive_uv_sphere_add(radius=0.16, location=coords[0])
    pulse = _register_obj(bpy_mod, bpy_mod.context.active_object, "SM_Signal_Packet", col_geo, mat_pulse, wn_hook)
    for step_idx, co in enumerate(coords):
        fr = int(round(f0 + (f1 - f0) * (step_idx / max(1, len(coords) - 1))))
        _keyframe_loc_rot(pulse, fr, loc=(co[0], co[1], co[2] + 0.14))
    bezier_hook(pulse)
    objs.append(pulse)

    return objs, (0.0, 0.0, 0.75)


def build_city_monolith(
    bpy_mod: Any,
    spec: dict[str, Any],
    col_geo: Any,
    accent_rgba: tuple[float, float, float, float],
    rough_hook: Callable[[Any, float, float], None] | None,
    wn_hook: Callable[[Any, Any], None] | None,
    bezier_hook: Callable[[Any], None],
) -> tuple[list[Any], tuple[float, float, float]]:
    """Urban concrete context + rising giant scale comparison monolith."""
    f0 = bpy_mod.context.scene.frame_start
    f1 = bpy_mod.context.scene.frame_end
    objs: list[Any] = []

    mat_city = _pbr_mat(bpy_mod, "MAT_City_Concrete", (0.48, 0.50, 0.54, 1.0), metallic=0.05, roughness=0.76, rough_hook=rough_hook)
    mat_gold = _pbr_mat(bpy_mod, "MAT_Hero_BrassMonolith", (0.85, 0.58, 0.14, 1.0), metallic=0.88, roughness=0.28, rough_hook=rough_hook)
    mat_cap = _emissive_mat(bpy_mod, "MAT_LightInst_ScaleCrown", accent_rgba, strength=4.5)

    skyline = [(-2.2, -1.1, 0.55), (-1.4, -0.7, 0.95), (-1.9, 0.8, 0.50), (1.7, -1.0, 0.80), (2.2, 0.5, 0.60), (1.4, 1.0, 1.05)]
    for idx, (bx, by, bh) in enumerate(skyline):
        bpy_mod.ops.mesh.primitive_cube_add(size=1.0, location=(bx, by, bh * 0.5))
        b = bpy_mod.context.active_object
        b.scale = (0.58, 0.58, bh)
        _register_obj(bpy_mod, b, f"SM_CityBlock_{idx:02d}", col_geo, mat_city, wn_hook, bevel_width=0.01)
        objs.append(b)

    bpy_mod.ops.mesh.primitive_cube_add(size=1.0, location=(0.2, 0.0, 1.35))
    monolith = bpy_mod.context.active_object
    _register_obj(bpy_mod, monolith, "SM_Scale_Monolith", col_geo, mat_gold, wn_hook, bevel_width=0.025)
    monolith.scale = (0.95, 0.95, 0.25)
    monolith.location = (0.2, 0.0, 0.125)
    monolith.keyframe_insert(data_path="scale", frame=f0)
    monolith.keyframe_insert(data_path="location", frame=f0)
    monolith.scale = (0.95, 0.95, 3.1)
    monolith.location = (0.2, 0.0, 1.55)
    monolith.keyframe_insert(data_path="scale", frame=f1)
    monolith.keyframe_insert(data_path="location", frame=f1)
    bezier_hook(monolith)
    objs.append(monolith)

    bpy_mod.ops.mesh.primitive_cube_add(size=1.0, location=(-0.85, 0.35, 0.42))
    side_ref = bpy_mod.context.active_object
    side_ref.scale = (0.42, 0.42, 0.84)
    _register_obj(bpy_mod, side_ref, "SM_Scale_Baseline", col_geo, mat_cap, wn_hook)
    objs.append(side_ref)

    return objs, (0.0, 0.0, 1.25)


def build_dossier_tower(
    bpy_mod: Any,
    spec: dict[str, Any],
    col_geo: Any,
    accent_rgba: tuple[float, float, float, float],
    rough_hook: Callable[[Any, float, float], None] | None,
    wn_hook: Callable[[Any, Any], None] | None,
    bezier_hook: Callable[[Any], None],
) -> tuple[list[Any], tuple[float, float, float]]:
    """Minimalist architectural mystery block with illuminated crimson/accent target structure."""
    f0 = bpy_mod.context.scene.frame_start
    f1 = bpy_mod.context.scene.frame_end
    objs: list[Any] = []

    mat_muted = _pbr_mat(bpy_mod, "MAT_Arch_MutedConcrete", (0.22, 0.24, 0.28, 1.0), metallic=0.08, roughness=0.78, rough_hook=rough_hook)
    mat_red = _pbr_mat(bpy_mod, "MAT_Target_Vermilion", (0.76, 0.14, 0.10, 1.0), metallic=0.15, roughness=0.38, rough_hook=rough_hook)
    mat_floor_beacon = _emissive_mat(bpy_mod, "MAT_LightInst_FloorMarker", accent_rgba, strength=8.0)

    for idx, (ax, ay, sx, sy, sz) in enumerate(((-2.1, 0.9, 1.2, 0.9, 0.8), (2.2, 0.6, 1.0, 1.4, 1.1), (-1.7, -1.5, 0.9, 0.8, 0.5))):
        bpy_mod.ops.mesh.primitive_cube_add(size=1.0, location=(ax, ay, sz * 0.5))
        ctx = bpy_mod.context.active_object
        ctx.scale = (sx, sy, sz)
        _register_obj(bpy_mod, ctx, f"SM_Dossier_Context_{idx:02d}", col_geo, mat_muted, wn_hook)
        objs.append(ctx)

    # Central crimson tiered target tower
    for lvl in range(4):
        bpy_mod.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 0.32 + lvl * 0.64))
        tier = bpy_mod.context.active_object
        tier.scale = (0.92, 0.72, 0.54)
        _register_obj(bpy_mod, tier, f"SM_Target_Tier_{lvl:02d}", col_geo, mat_red, wn_hook, bevel_width=0.015)
        objs.append(tier)

    # Pulsing floor level indicator ring moving between target tiers
    bpy_mod.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 0.32))
    ring = bpy_mod.context.active_object
    ring.scale = (1.06, 0.86, 0.09)
    _register_obj(bpy_mod, ring, "SM_Evidence_FloorRing", col_geo, mat_floor_beacon, wn_hook)
    _keyframe_loc_rot(ring, f0, loc=(0.0, 0.0, 0.32))
    _keyframe_loc_rot(ring, f1, loc=(0.0, 0.0, 1.60))
    bezier_hook(ring)
    objs.append(ring)

    return objs, (0.0, 0.0, 1.25)


ARCHETYPE_BUILDERS = {
    "cutaway_housing": build_cutaway_housing,
    "exploded_assembly": build_exploded_assembly,
    "flow_network": build_flow_network,
    "city_monolith": build_city_monolith,
    "dossier_tower": build_dossier_tower,
}


def build_archetype(
    archetype: str,
    bpy_mod: Any,
    spec: dict[str, Any],
    col_geo: Any,
    accent_rgba: tuple[float, float, float, float],
    rough_hook: Callable[[Any, float, float], None] | None,
    wn_hook: Callable[[Any, Any], None] | None,
    bezier_hook: Callable[[Any], None],
) -> tuple[list[Any], tuple[float, float, float]] | None:
    builder = ARCHETYPE_BUILDERS.get(archetype)
    if builder is None:
        return None
    return builder(bpy_mod, spec, col_geo, accent_rgba, rough_hook, wn_hook, bezier_hook)


def exec_custom_scene_py(
    bpy_mod: Any,
    scene_py: Path,
    spec: dict[str, Any],
    col_geo: Any,
    col_lights: Any,
) -> tuple[list[Any], tuple[float, float, float]] | None:
    """Execute a beat-specific Python `bpy` scene builder exporting `build_custom_scene(bpy, spec, col_geo, col_lights)`."""
    if not scene_py.exists():
        return None
    mod_spec = importlib.util.spec_from_file_location("v9_custom_bpy_shot", scene_py)
    if mod_spec is None or mod_spec.loader is None:
        return None
    mod = importlib.util.module_from_spec(mod_spec)
    mod_spec.loader.exec_module(mod)
    fn = getattr(mod, "build_custom_scene", None)
    if not callable(fn):
        return None
    res = fn(bpy_mod, spec, col_geo, col_lights)
    if isinstance(res, tuple) and len(res) == 2:
        return res
    return None
