#!/usr/bin/env python3
"""
================================================================================
 DRAGON 9 // BLENDER HEADLESS MASTER ASSEMBLER
 Assembles Seedance render_queue.json into a master timeline via Blender VSE.
 ALSO handles the Forge's exported shot .py files as scene passes.

 USAGE:
   # Fast path — concat rendered MP4s into the 18-min master:
   blender -b --python blender_assemble.py -- \
       --queue /media/single_terror_bite/studio_media_archive/video/seedance_renders/render_queue.json \
       --out   /media/single_terror_bite/studio_media_archive/video/super_puff_master.mp4

   # With 8-frame crossfades + generated title card:
   blender -b --python blender_assemble.py -- --queue ... --out ... --fade 8 --titles

   # Build ONE Forge scene pass headless (per-shot .py from the Export Studio):
   blender -b --python blender_assemble.py -- --shot-py Dragon9_Shot1_Blender3D.py \
       --out /path/shot1_pass.mp4 --render 1-250

 HARDWARE NOTE (dragon9 Quadro P620, 4GB Pascal):
   EEVEE Next works (OpenGL 4.6) at 1080p. Cycles CUDA also works, no OptiX.
   Headless EEVEE needs NVIDIA EGL: sudo apt install libegl1 libgl1 libgles2
================================================================================
"""
import bpy, json, sys, os, math

# ------------------------------------------------------- parse argv after --
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def opt(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default

QUEUE   = opt("--queue")
OUT     = opt("--out", "/tmp/super_puff_master.mp4")
FADE    = int(opt("--fade", "0"))
TITLES  = "--titles" in argv
SHOT_PY = opt("--shot-py")
RENDER_RANGE = opt("--render")          # e.g. "1-250"
FPS     = int(opt("--fps", "25"))

# ------------------------------------------------------- scene pass mode ---
if SHOT_PY:
    print(f"[*] Forge scene pass mode: {SHOT_PY}")
    exec(compile(open(SHOT_PY).read(), SHOT_PY, "exec"))
    scn = bpy.context.scene
    scn.render.filepath = OUT
    if RENDER_RANGE:
        a, b = RENDER_RANGE.split("-")
        scn.frame_start, scn.frame_end = int(a), int(b)
    bpy.ops.render.render(animation=True)
    print(f"[✅] Scene pass rendered -> {OUT}")
    raise SystemExit(0)

# ----------------------------------------------------------- assemble mode -
if not QUEUE or not os.path.exists(QUEUE):
    print("❌ --queue path to render_queue.json required"); raise SystemExit(1)

queue = json.load(open(QUEUE))
jobs  = sorted((j for j in queue.values() if j.get("status") == "done" and j.get("file")),
               key=lambda j: j.get("order", 0))
if not jobs:
    print("❌ no completed renders in queue"); raise SystemExit(1)
print(f"[*] Assembling {len(jobs)} clips -> {OUT}")

scn = bpy.context.scene
scn.render.engine = "BLENDER_EEVEE_NEXT"
scn.render.fps = FPS
scn.render.resolution_x, scn.render.resolution_y = 1920, 1080
scn.render.image_settings.file_format = "FFMPEG"
scn.render.ffmpeg.format = "MPEG4"
scn.render.ffmpeg.codec = "H264"
scn.render.ffmpeg.constant_rate_factor = "MEDIUM"
scn.render.ffmpeg.ffmpeg_preset = "GOOD"
scn.render.film_transparent = False
try:
    scn.view_settings.view_transform = "AgX"; scn.view_settings.look = "High Contrast"
except Exception: pass

if not scn.sequence_editor:
    scn.sequence_editor_create()

ch = 1
cur = 1
title_hold = 50 if TITLES else 0

if TITLES:
    # "SUPER PUFF // Dragon 9 Sovereign Sequence" title card
    t = scn.sequence_editor.sequences.new_effect(
        name="Title", type="TEXT", channel=2, frame_start=cur, frame_end=cur + title_hold)
    t.text = "SUPER PUFF // Dragon 9 Sovereign Sequence"
    t.font_size = 72; t.align_x = 'CENTER'; t.align_y = 'CENTER'
    t.color = (0.0, 0.95, 1.0, 1.0)
    cur += title_hold

strips = []
for j in jobs:
    path = j["file"]
    if not os.path.exists(path):
        print(f"⚠️  missing file for {j['shotId']}: {path}"); continue
    # probe duration via movie strip
    s = scn.sequence_editor.sequences.new_movie(
        name=j.get("shotTitle", j["shotId"]), filepath=path,
        channel=ch, frame_start=cur)
    strips.append(s)
    cur += s.frame_duration

# crossfades
if FADE > 0 and len(strips) > 1:
    for a, b in zip(strips, strips[1:]):
        # overlap b over the tail of a
        overlap = min(FADE, a.frame_duration - 1)
        b.frame_start = a.frame_end - overlap + 1
        b.blend_type = 'CROSS'
        cur = max(cur, b.frame_end)

scn.frame_start, scn.frame_end = 1, cur
scn.render.filepath = OUT
print(f"[*] Timeline: {scn.frame_end} frames @ {FPS}fps = {scn.frame_end/FPS/60:.1f} min")
bpy.ops.render.render(animation=True)
print(f"[✅] Master rendered -> {OUT}")

