#!/usr/bin/env python3
"""
================================================================================
 DRAGON 9 // FREE BLENDER SCENE RENDERER  v2  (visual upgrade)
 - wings, back spikes, turntable sway + bob on the dragon
 - compositor bloom (glare), depth of field, cinematic lens
 - proper key/rim/fill light rig + world ambience
 - volumetric fog cube, reflective floor under the neon grid
 - finer starfield
 - SKIPS already-rendered shots (resume-safe)
================================================================================
"""
import bpy, json, sys, os, math, random

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def opt(n, d=None): return argv[argv.index(n)+1] if n in argv else d

SHOTS_JSON = opt("--shots", "shots.json")
OUT_DIR    = opt("--outdir", "/tmp/free_scenes")
FPS        = int(opt("--fps", "25"))
FRAMES     = int(opt("--frames", "200"))
RES        = opt("--res", "1080").lower()
random.seed(9)
os.makedirs(OUT_DIR, exist_ok=True)
shots = json.load(open(SHOTS_JSON))
W, H = (3840, 2160) if RES == "4k" else (1920, 1080)

THEMES = {
  "bodega":      ((0.00, 0.95, 1.00), (0.69, 0.15, 1.00), (0.012, 0.014, 0.050)),
  "slipstream":  ((0.40, 0.20, 1.00), (0.00, 0.85, 1.00), (0.010, 0.008, 0.055)),
  "shrine":      ((1.00, 0.28, 0.60), (0.70, 0.10, 1.00), (0.045, 0.008, 0.032)),
  "singularity": ((0.96, 0.62, 0.04), (1.00, 0.20, 0.40), (0.032, 0.018, 0.006)),
}

def clean():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def mat_principled(name, color, metallic=0.0, rough=0.4, emission=None, estr=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = rough
    if emission:
        b.inputs["Emission Color"].default_value = (*emission, 1)
        b.inputs["Emission Strength"].default_value = estr
    return m

def add_uv(name, loc, scale, mat, seg=32):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=16, location=loc)
    o = bpy.context.object; o.name = name; o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(mat); return o

def add_cone(name, loc, rot, r, depth, mat, verts=24):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=0, depth=depth,
                                   location=loc, rotation=rot)
    o = bpy.context.object; o.name = name; o.data.materials.append(mat); return o

def starfield():
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=400)
    sky = bpy.context.object; sky.name = "Starfield"; sky.scale = (1, 1, 0.6)
    m = bpy.data.materials.new("Stars"); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em  = nt.nodes.new("ShaderNodeEmission"); em.inputs["Strength"].default_value = 6.0
    tex = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.noise_dimensions = '4D'
    noise.inputs["Scale"].default_value = 90
    noise.inputs["Detail"].default_value = 2
    noise.inputs["W"].default_value = random.uniform(0, 10)
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.80
    ramp.color_ramp.elements[0].color = (0, 0, 0, 1)
    ramp.color_ramp.elements[1].position = 0.83
    ramp.color_ramp.elements[1].color = (0.85, 0.95, 1, 1)
    nt.links.new(tex.outputs["Generated"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], em.inputs["Color"])
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    sky.data.materials.append(m)

def build_floor(secondary):
    glossy = mat_principled("Floor", (0.015, 0.015, 0.03), metallic=0.9, rough=0.28)
    bpy.ops.mesh.primitive_plane_add(size=160, location=(0, 0, -6.05))
    bpy.context.object.data.materials.append(glossy)
    grid_mat = mat_principled("Grid", secondary, emission=secondary, estr=5.0)
    bpy.ops.mesh.primitive_plane_add(size=140, location=(0, 0, -6.0))
    g = bpy.context.object; g.name = "NeonGrid"
    wf = g.modifiers.new("Wire", "WIREFRAME"); wf.thickness = 0.04
    g.data.materials.append(grid_mat)

def add_fog(primary):
    m = bpy.data.materials.new("Fog"); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    vol = nt.nodes.new("ShaderNodeVolumePrincipled")
    vol.inputs["Density"].default_value = 0.008
    vol.inputs["Anisotropy"].default_value = 0.35
    nt.links.new(vol.outputs["Volume"], out.inputs["Volume"])
    bpy.ops.mesh.primitive_cube_add(size=2, location=(0, 0, 8))
    c = bpy.context.object; c.scale = (80, 80, 40); c.data.materials.append(m)

def build_dragon(primary, secondary, glow):
    chrome = mat_principled("Body", (0.10, 0.11, 0.16), metallic=0.85, rough=0.3)
    belly  = mat_principled("Belly", primary, metallic=0.6, rough=0.25, emission=primary, estr=1.2)
    glowm  = mat_principled("Glow", glow, emission=glow, estr=25.0)
    membrane = mat_principled("WingMembrane", (0.06, 0.03, 0.12), metallic=0.4, rough=0.5,
                              emission=secondary, estr=0.6)
    root = bpy.data.objects.new("SuperPuff", None)
    bpy.context.scene.collection.objects.link(root)

    body = add_uv("Body", (0, 0, 0), (2.6, 2.0, 2.2), chrome); body.parent = root
    bl   = add_uv("Belly", (0, -1.15, -0.5), (2.0, 1.1, 1.6), belly); bl.parent = root
    head = add_uv("Head", (0, 0.4, 2.6), (1.5, 1.4, 1.3), chrome); head.parent = root
    snout= add_uv("Snout", (0, 1.5, 2.3), (0.85, 0.75, 0.6), belly); snout.parent = root

    for sx in (-1, 1):
        horn = add_cone(f"Horn{sx}", (0.9*sx, 0.15, 3.9), (0.3*sx, 0.3*sx, 0), 0.3, 1.6, glowm); horn.parent = root
        eye  = add_uv(f"Eye{sx}", (0.55*sx, 1.2, 2.9), (0.24, 0.16, 0.24), glowm, 16); eye.parent = root
        arm  = add_uv(f"Arm{sx}", (2.0*sx, 0.6, 0.5), (0.55, 1.1, 0.5), chrome, 16); arm.parent = root
        # wing: flattened cone sweeping up-out
        wing = add_cone(f"Wing{sx}", (1.8*sx, -0.6, 2.2), (0, -0.5*sx, 0.9*sx), 2.4, 0.25, membrane, 4)
        wing.scale = (1, 1, 1); wing.parent = root
        # wing finger glow tips
        tip = add_cone(f"WingTip{sx}", (3.4*sx, -1.6, 3.6), (0, -0.7*sx, 0.9*sx), 0.12, 1.6, glowm); tip.parent = root

    # back spikes
    for i in range(4):
        sp = add_cone(f"Spike{i}", (0, 0.8 - i*0.8, 2.4 - i*0.55), (-0.35, 0, 0), 0.22, 0.9, glowm, 12)
        sp.parent = root
    # tail chain
    for i in range(5):
        t = add_uv(f"Tail{i}", (0, -1.9 - i*0.9, 0.3 - i*0.35),
                   (1.15 - i*0.18,)*3, chrome if i % 2 else belly, 16)
        t.parent = root
    return root

def animate_dragon(root, frames):
    root.animation_data_create()
    act = bpy.data.actions.new("Sway"); root.animation_data.action = act
    rz = act.fcurves.new("rotation_euler", index=2)
    rz.keyframe_points.insert(1, math.radians(-8))
    rz.keyframe_points.insert(frames // 2, math.radians(8))
    rz.keyframe_points.insert(frames, math.radians(-8))
    z = act.fcurves.new("location", index=2)
    z.keyframe_points.insert(1, 0); z.keyframe_points.insert(frames // 2, 0.7)
    z.keyframe_points.insert(frames, 0)
    for fc in act.fcurves:
        for kp in fc.keyframe_points: kp.interpolation = 'SINE'

def setup_compositor():
    scn = bpy.context.scene
    scn.use_nodes = True
    nt = scn.node_tree; nt.nodes.clear()
    rl = nt.nodes.new("CompositorNodeRLayers")
    glare = nt.nodes.new("CompositorNodeGlare")
    glare.glare_type = 'FOG_GLOW'; glare.quality = 'HIGH'
    glare.threshold = 0.8; glare.size = 7
    comp = nt.nodes.new("CompositorNodeComposite")
    nt.links.new(rl.outputs["Image"], glare.inputs["Image"])
    nt.links.new(glare.outputs["Image"], comp.inputs["Image"])

def light_rig(primary, secondary):
    def area(name, loc, color, energy, size):
        data = bpy.data.lights.new(name, "AREA"); data.energy = energy
        data.shape = 'DISK'; data.size = size; data.color = color
        o = bpy.data.objects.new(name, data); bpy.context.scene.collection.objects.link(o)
        o.location = loc
        # aim at origin
        d = math.sqrt(sum(c*c for c in loc)) or 1
        o.rotation_euler = (math.atan2(math.hypot(loc[0], loc[1]), -loc[2]) if loc[2] else 1.2,
                            0, math.atan2(loc[1], loc[0]) + math.pi)
        return o
    area("Key",  (10, -8, 14),  primary,   1800, 10)
    area("Rim",  (-9, 5, 8),   secondary, 2400, 8)
    area("Fill", (0, 10, 4),   (0.4, 0.5, 1.0), 700, 12)
    sun = bpy.data.lights.new("Sun", "SUN"); sun.energy = 0.4
    so = bpy.data.objects.new("Sun", sun); bpy.context.scene.collection.objects.link(so)
    so.rotation_euler = (0.6, 0.2, 0.5)

def camera_move(cam, style, frames, focus):
    cam_data = cam.data
    cam_data.lens = 42
    cam_data.dof.use_dof = True
    cam_data.dof.focus_object = focus
    cam_data.dof.aperture_fstop = 2.4
    mid, end = frames // 2, frames
    if style == 0:    pts = [(0, 3, 14, 0), (0, 1, 10, 0), (0, 0, 7.5, 0)]       # push-in
    elif style == 1:  pts = [(14, 0, 4, 90), (-14, 0, 5, 270), (0, 13, 3.5, 360)]  # orbit
    elif style == 2:  pts = [(6, -7, 1.5, 15), (0, -3, 8, 8), (-6, 3, 15, 0)]      # crane
    else:             pts = [(-10, 4, 3, 0), (0, 2, 4, 0), (10, 4, 3, 0)]          # dolly
    for f, (x, y, z, rz) in zip((1, mid, end), pts):
        cam.location = (x, y, z)
        cam.rotation_euler = (math.radians(82), 0, math.radians(rz))
        cam.keyframe_insert("location", frame=f)
        cam.keyframe_insert("rotation_euler", frame=f)
    for fc in cam.animation_data.action.fcurves:
        for kp in fc.keyframe_points: kp.interpolation = 'BEZIER'
        n = fc.modifiers.new("NOISE"); n.strength = 0.12; n.scale = 50

def render_shot(shot):
    slug = f"{int(shot.get('shotNumber',0)):02d}-{shot['id']}"
    out = os.path.join(OUT_DIR, f"{slug}.mp4")
    if os.path.exists(out) and os.path.getsize(out) > 10000:
        print(f"⏭️  {slug} already rendered — skipping"); return out

    clean()
    scn = bpy.context.scene
    scn.render.engine = "BLENDER_EEVEE_NEXT"
    scn.render.resolution_x, scn.render.resolution_y = W, H
    scn.render.resolution_percentage = 100
    scn.render.fps = FPS
    scn.render.image_settings.file_format = "FFMPEG"
    scn.render.ffmpeg.format = "MPEG4"; scn.render.ffmpeg.codec = "H264"
    scn.render.ffmpeg.constant_rate_factor = "MEDIUM"
    try:
        scn.view_settings.view_transform = "AgX"; scn.view_settings.look = "AgX - Medium High Contrast"
    except Exception: pass
    scn.frame_start, scn.frame_end = 1, FRAMES

    theme = THEMES.get(shot.get("visualTheme", "bodega"), THEMES["bodega"])
    primary, secondary, bg = theme
    scn.world = bpy.data.worlds.new("D9World"); scn.world.use_nodes = True
    wbg = scn.world.node_tree.nodes["Background"]
    wbg.inputs[0].default_value = (*bg, 1); wbg.inputs[1].default_value = 0.25

    starfield()
    build_floor(secondary)
    add_fog(primary)
    dragon = build_dragon(primary, secondary, primary)
    animate_dragon(dragon, FRAMES)
    light_rig(primary, secondary)
    setup_compositor()

    cam_data = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cam_data)
    scn.collection.objects.link(cam); scn.camera = cam
    cam.animation_data_create(); cam.animation_data.action = bpy.data.actions.new("CamMove")
    camera_move(cam, (shot.get("shotNumber", 1) - 1) % 4, FRAMES, dragon)

    scn.render.filepath = out
    bpy.ops.render.render(animation=True)
    print(f"[✅] {out}")
    return out

manifest = []
for s in sorted(shots, key=lambda x: x.get("shotNumber", 0)):
    print(f"[*] {s['shotNumber']}: {s['title']}")
    path = render_shot(s)
    manifest.append({"order": s["shotNumber"], "shotId": s["id"],
                     "title": s["title"], "file": path})
json.dump(manifest, open(os.path.join(OUT_DIR, "free_manifest.json"), "w"), indent=2)
print(f"[🏁] {len(manifest)} shots -> {OUT_DIR}")

