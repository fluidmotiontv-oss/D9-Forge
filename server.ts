import express, { type Request, type Response } from "express";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI, Type } from "@google/genai";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";
import { seedanceRouter } from "./render-backend.ts";

dotenv.config();

const app = express();
const PORT = 3000;
const SHOTS_PATH = path.join(process.cwd(), "data", "shots.json");

app.use(express.json({ limit: "5mb" }));

// Wire Seedance 2.5 video inference queue router
app.use("/api/seedance", seedanceRouter);

// Server-side Gemini initialization with lazy client
const getGeminiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
};

interface ShotRecord {
  id: string;
  shotNumber: number;
  actId: string;
  timeStartSec: number;
  timeEndSec: number;
  timecode: string;
  title: string;
  sceneAction: string;
  characterAction: string;
  cameraAngle: string;
  cameraMovement: string;
  motionFlowScore: number;
  seedance25Prompt: string;
  negativePrompt: string;
  nonSeedanceFxSpec: string;
  vfxSoftwareTarget: string;
  lightingDescription: string;
  audioFrequencyHz: string;
  audioTrackName: string;
  musicMood: string;
  performanceDialogue: string;
  deliveryNotes: string;
  visualTheme: string;
}

function readShots(): ShotRecord[] {
  const raw = fs.readFileSync(SHOTS_PATH, "utf-8");
  return JSON.parse(raw) as ShotRecord[];
}

function writeShots(shots: ShotRecord[]): void {
  fs.writeFileSync(SHOTS_PATH, JSON.stringify(shots, null, 2));
}

// Health check endpoint
app.get("/api/health", (_req: Request, res: Response) => {
  const geminiConfigured = Boolean(
    process.env.GEMINI_API_KEY &&
      process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY"
  );
  res.json({
    status: "ok",
    app: "Dragon 9 Seedance 2.5 Animation Forge",
    timelineMinutes: 18,
    frequency: "432Hz / 528Hz Solfeggio",
    protocol: "Dragon 9 (54-min hour / 26.66-hr cycle)",
    geminiConfigured,
  });
});

// Shots CRUD endpoints backed by data/shots.json
app.get("/api/shots", (_req: Request, res: Response) => {
  try {
    const shots = readShots().sort((a, b) => a.shotNumber - b.shotNumber);
    res.json({ shots });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load shots";
    res.status(500).json({ error: message });
  }
});

app.put("/api/shots/:id", (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const shots = readShots();
    const index = shots.findIndex((s) => s.id === id);
    if (index === -1) {
      return res.status(404).json({ error: `Shot ${id} not found` });
    }
    const updated: ShotRecord = {
      ...shots[index],
      ...req.body,
      id: shots[index].id,
      shotNumber: shots[index].shotNumber,
    };
    shots[index] = updated;
    writeShots(shots);
    return res.json({ success: true, shot: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update shot";
    return res.status(500).json({ error: message });
  }
});

// Downloadable Blender scripts & data manifest
app.get("/api/blender/script/:name", (req: Request, res: Response) => {
  const allowed: Record<string, { file: string; contentType: string }> = {
    "blender_free_scenes.py": {
      file: path.join(process.cwd(), "scripts", "blender_free_scenes.py"),
      contentType: "text/x-python",
    },
    "blender_assemble.py": {
      file: path.join(process.cwd(), "scripts", "blender_assemble.py"),
      contentType: "text/x-python",
    },
    "shots.json": {
      file: SHOTS_PATH,
      contentType: "application/json",
    },
  };

  const entry = allowed[String(req.params.name)];
  if (!entry || !fs.existsSync(entry.file)) {
    return res.status(404).json({ error: "Script not found" });
  }
  res.setHeader("Content-Type", `${entry.contentType}; charset=utf-8`);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${String(req.params.name)}"`
  );
  return res.sendFile(entry.file);
});

// Generate standalone per-shot Blender 3D scene pass compatible with blender_assemble.py --shot-py
app.get("/api/blender/shot-pass/:id", (req: Request, res: Response) => {
  try {
    const shots = readShots();
    const shot = shots.find((s) => s.id === String(req.params.id));
    if (!shot) {
      return res.status(404).json({ error: "Shot not found" });
    }

    const themeColors: Record<
      string,
      { primary: string; secondary: string; bg: string }
    > = {
      bodega: {
        primary: "(0.00, 0.95, 1.00)",
        secondary: "(0.69, 0.15, 1.00)",
        bg: "(0.012, 0.014, 0.050)",
      },
      slipstream: {
        primary: "(0.40, 0.20, 1.00)",
        secondary: "(0.00, 0.85, 1.00)",
        bg: "(0.010, 0.008, 0.055)",
      },
      shrine: {
        primary: "(1.00, 0.28, 0.60)",
        secondary: "(0.70, 0.10, 1.00)",
        bg: "(0.045, 0.008, 0.032)",
      },
      singularity: {
        primary: "(0.96, 0.62, 0.04)",
        secondary: "(1.00, 0.20, 0.40)",
        bg: "(0.032, 0.018, 0.006)",
      },
    };
    const theme = themeColors[shot.visualTheme] || themeColors.bodega;
    const camStyle = (shot.shotNumber - 1) % 4;
    const filename = `Dragon9_Shot${shot.shotNumber}_Blender3D.py`;

    const script = `#!/usr/bin/env python3
"""
Dragon 9 Seedance 2.5 Animation Forge — Scene Pass
Shot ${shot.shotNumber}: ${shot.title} (${shot.timecode})
Theme: ${shot.visualTheme} | VFX Target: ${shot.vfxSoftwareTarget}
Run with:
  blender -b --python scripts/blender_assemble.py -- --shot-py ${filename} --out shot${shot.shotNumber}_pass.mp4 --render 1-200
"""
import bpy, math

bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
scn.render.engine = "BLENDER_EEVEE_NEXT"
scn.render.resolution_x, scn.render.resolution_y = 1920, 1080
scn.render.fps = 25
scn.render.image_settings.file_format = "FFMPEG"
scn.render.ffmpeg.format = "MPEG4"
scn.render.ffmpeg.codec = "H264"
scn.render.ffmpeg.constant_rate_factor = "MEDIUM"
scn.frame_start, scn.frame_end = 1, 200

PRIMARY = ${theme.primary}
SECONDARY = ${theme.secondary}
BG = ${theme.bg}

scn.world = bpy.data.worlds.new("D9World")
scn.world.use_nodes = True
scn.world.node_tree.nodes["Background"].inputs[0].default_value = (*BG, 1)
scn.world.node_tree.nodes["Background"].inputs[1].default_value = 0.25

def mat_principled(name, color, metallic=0.0, rough=0.4, emission=None, estr=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = rough
    if emission:
        b.inputs["Emission Color"].default_value = (*emission, 1)
        b.inputs["Emission Strength"].default_value = estr
    return m

chrome = mat_principled("ChromeBody", (0.10, 0.11, 0.16), metallic=0.85, rough=0.25)
belly = mat_principled("AccentBelly", PRIMARY, metallic=0.6, rough=0.25, emission=PRIMARY, estr=1.2)
glow = mat_principled("CoreGlow", PRIMARY, emission=PRIMARY, estr=22.0)

bpy.ops.mesh.primitive_plane_add(size=140, location=(0, 0, -6.0))
grid = bpy.context.object
grid.name = "NeonGrid"
wf = grid.modifiers.new("Wire", "WIREFRAME")
wf.thickness = 0.04
grid.data.materials.append(mat_principled("GridMat", SECONDARY, emission=SECONDARY, estr=5.0))

root = bpy.data.objects.new("SuperPuff", None)
scn.collection.objects.link(root)

bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, location=(0, 0, 0))
body = bpy.context.object
body.scale = (2.6, 2.0, 2.2)
body.data.materials.append(chrome)
body.parent = root

bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, location=(0, 0.4, 2.6))
head = bpy.context.object
head.scale = (1.5, 1.4, 1.3)
head.data.materials.append(chrome)
head.parent = root

for sx in (-1, 1):
    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=0.3, radius2=0, depth=1.6, location=(0.9 * sx, 0.15, 3.9), rotation=(0.3 * sx, 0.3 * sx, 0))
    horn = bpy.context.object
    horn.data.materials.append(glow)
    horn.parent = root

root.animation_data_create()
act = bpy.data.actions.new("Sway")
root.animation_data.action = act
rz = act.fcurves.new("rotation_euler", index=2)
rz.keyframe_points.insert(1, math.radians(-8))
rz.keyframe_points.insert(100, math.radians(8))
rz.keyframe_points.insert(200, math.radians(-8))

for name, loc, color, energy in [
    ("Key", (10, -8, 14), PRIMARY, 1800),
    ("Rim", (-9, 5, 8), SECONDARY, 2400),
]:
    ldata = bpy.data.lights.new(name, "AREA")
    ldata.energy = energy
    ldata.size = 10
    ldata.color = color
    lo = bpy.data.objects.new(name, ldata)
    scn.collection.objects.link(lo)
    lo.location = loc

cam_data = bpy.data.cameras.new("Cam")
cam_data.lens = 42
cam_data.dof.use_dof = True
cam_data.dof.focus_object = root
cam_data.dof.aperture_fstop = 2.4
cam = bpy.data.objects.new("Cam", cam_data)
scn.collection.objects.link(cam)
scn.camera = cam

style = ${camStyle}
pts = (
    [(0, 3, 14, 0), (0, 1, 10, 0), (0, 0, 7.5, 0)] if style == 0 else
    [(14, 0, 4, 90), (-14, 0, 5, 270), (0, 13, 3.5, 360)] if style == 1 else
    [(6, -7, 1.5, 15), (0, -3, 8, 8), (-6, 3, 15, 0)] if style == 2 else
    [(-10, 4, 3, 0), (0, 2, 4, 0), (10, 4, 3, 0)]
)
for frame, (x, y, z, r_z) in zip((1, 100, 200), pts):
    cam.location = (x, y, z)
    cam.rotation_euler = (math.radians(82), 0, math.radians(r_z))
    cam.keyframe_insert("location", frame=frame)
    cam.keyframe_insert("rotation_euler", frame=frame)
`;

    res.setHeader("Content-Type", "text/x-python; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    return res.send(script);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate Blender pass";
    return res.status(500).json({ error: message });
  }
});

// Seedance 2.5 AI Prompt Synthesis API
app.post("/api/generate-shot-prompt", async (req: Request, res: Response) => {
  try {
    const {
      actTitle,
      shotTitle,
      timecode,
      sceneAction,
      characterDetail,
      mood,
      cameraMotion = "Smooth cinematic pan with liquid chrome flow",
      customDirectives = "",
    } = req.body || {};

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error:
          "GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets to synthesize prompts with Gemini.",
      });
    }

    const systemInstruction = `You are the Lead Cinematographer and AI Prompt Architect for Seedance 2.5 and Dragon 9 / Super Puff 18-minute animated productions.
Seedance 2.5 is a cutting-edge video diffusion model requiring precise cinematic descriptions, camera motion vectors, lighting ratios, and aesthetic style anchors.
Core aesthetic lock-ins:
- 4K anime styling with cel-shaded vector precision
- Glassmorphism interface overlays and holographic HUD reticles
- Liquid chrome physics and iridescent mercury fluid dynamics
- Neon aqua (#00f3ff) and ultraviolet violet (#b026ff) highlights against deep obsidian
- Volumetric atmospheric fog with light shafts cutting through vapor
- Continuous motion flow index (8.5 - 9.8 / 10) with cinematic 60fps pan/tilt/zoom vectors

Return valid JSON adhering strictly to the schema.`;

    const promptText = `Generate a production-ready Seedance 2.5 generative video prompt for this shot:
Act: ${actTitle || "Act I: Cosmic Bodega"}
Shot Title: ${shotTitle || "The Invisible Dial Tuning"}
Timecode: ${timecode || "00:00 - 01:00"}
Scene Action: ${sceneAction || "Super Puff leans over the bodega counter, twisting an invisible dial in mid-air as reality peels back like CRT scanlines into an infinity void"}
Character: ${characterDetail || "Super Puff in oversized chromatic puff hoodie with glowing chrome horns and reflective sneakers"}
Mood & Atmosphere: ${mood || "Hyper-chill cyberpunk mystery with 432Hz acoustic serenity"}
Camera Motion: ${cameraMotion}
${customDirectives ? `Additional Directives: ${customDirectives}` : ""}`;

    const candidateModels = ["gemini-4-hydrogen", "gemini-3.1-flash-lite"];
    let lastErrorMessage = "Gemini synthesis failed";

    for (const modelCandidate of candidateModels) {
      try {
        const response = await ai.models.generateContent({
          model: modelCandidate,
          contents: promptText,
          config: {
            systemInstruction,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                shotTitle: { type: Type.STRING },
                timecode: { type: Type.STRING },
                seedance25Prompt: {
                  type: Type.STRING,
                  description:
                    "Full production prompt formatted for Seedance 2.5 generative video diffusion including camera motion and style tags",
                },
                negativePrompt: { type: Type.STRING },
                cameraVector: {
                  type: Type.STRING,
                  description: "Detailed camera movement instruction",
                },
                motionFlowScore: {
                  type: Type.STRING,
                  description: "e.g. 9.2/10",
                },
                recommendedDurationSec: { type: Type.NUMBER },
                lightingSpec: { type: Type.STRING },
                audioSyncNote: { type: Type.STRING },
              },
              required: [
                "shotTitle",
                "timecode",
                "seedance25Prompt",
                "negativePrompt",
                "cameraVector",
                "motionFlowScore",
                "lightingSpec",
                "audioSyncNote",
              ],
            },
          },
        });

        if (response.text) {
          const parsed = JSON.parse(response.text);
          return res.json({
            success: true,
            source: modelCandidate,
            data: parsed,
          });
        }
      } catch (modelErr) {
        lastErrorMessage =
          modelErr instanceof Error ? modelErr.message : String(modelErr);
        console.warn(
          `[Gemini API] Model ${modelCandidate} failed (${lastErrorMessage}), trying next candidate...`
        );
      }
    }

    return res.status(502).json({
      error: `Gemini API request failed: ${lastErrorMessage}`,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected prompt synthesis error";
    return res.status(500).json({ error: message });
  }
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === "true" ? false : { server: httpServer },
      },
      appType: "spa",
    });

    if (process.env.DISABLE_HMR === "true") {
      app.get("/@vite/client", async (_req: Request, res: Response, next) => {
        try {
          const result = await vite.transformRequest("/@vite/client");
          if (!result) return next();
          const code = result.code.replace(
            "transport.connect(createHMRHandler(handleMessage));",
            "/* HMR WebSocket disabled via DISABLE_HMR=true */"
          );
          res.setHeader("Content-Type", "application/javascript; charset=utf-8");
          return res.send(code);
        } catch {
          return next();
        }
      });
    }

    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(
      `Dragon 9 Seedance 2.5 Animation Forge running on http://0.0.0.0:${PORT}`
    );
  });
}

startServer();
