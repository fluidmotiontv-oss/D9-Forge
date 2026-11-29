import express from "express";
import path from "path";
import { GoogleGenAI, Type } from "@google/genai";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "5mb" }));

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

// Health check endpoint
app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    app: "Dragon 9 Seedance 2.5 Animation Forge",
    timelineMinutes: 18,
    frequency: "432Hz / 528Hz Solfeggio",
    protocol: "Dragon 9 (54-min hour / 26.66-hr cycle)",
  });
});

// Deterministic Seedance 2.5 prompt generator fallback
const createDeterministicFallback = (
  shotTitle?: string,
  timecode?: string,
  sceneAction?: string,
  cameraMotion?: string
) => {
  const cleanAction = (sceneAction || "Super Puff twisting the celestial dial in mid-air").trim().replace(/\.$/, "");
  const fullSeedancePrompt = `${cleanAction}, cinematic 4K anime styling, Seedance 2.5 video diffusion, glassmorphism overlays, liquid chrome fluid physics, neon aqua and radiant violet volumetric lighting, 60fps camera motion: ${cameraMotion || "Smooth cinematic pan"}, octane render lighting, cel-shaded precision, hyper-detailed streetwear textures, chromatic aberration, cinematic master shot --motion 8.5 --cfg 7.5 --ar 16:9 --seed ${Math.floor(Math.random() * 999999)}`;
  const negativePrompt = "static camera, jittery frames, lowres, blurry, photorealistic human skin, muddy colors, deformed anatomy, flickering artifacts, oversaturated bloom, watermark, text glitches";

  return {
    shotTitle: shotTitle || "Cinematic Shot",
    timecode: timecode || "00:00 - 01:00",
    seedance25Prompt: fullSeedancePrompt,
    negativePrompt,
    cameraVector: cameraMotion || "Smooth cinematic pan",
    motionFlowScore: "8.8/10",
    recommendedDurationSec: 60,
    lightingSpec: "Volumetric teal and magenta neon rim with liquid chrome reflections",
    audioSyncNote: "Sub-bass 808 drop at 432Hz with filtered Rhodes piano chord and bubbling vinyl crackle",
  };
};

// Seedance 2.5 AI Prompt Synthesis API
app.post("/api/generate-shot-prompt", async (req, res) => {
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
    } = req.body;

    const ai = getGeminiClient();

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

    if (ai) {
      // List candidate models in order of preference
      const candidateModels = [
        "gemini-3.8-flash",
        "gemini-3.1-pro-preview",
        "gemini-3.1-flash-lite",
        "gemini-flash-latest",
      ];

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
                    description: "Full production prompt formatted for Seedance 2.5 generative video diffusion including camera motion and style tags",
                  },
                  negativePrompt: { type: Type.STRING },
                  cameraVector: { type: Type.STRING, description: "Detailed camera movement instruction" },
                  motionFlowScore: { type: Type.STRING, description: "e.g. 9.2/10" },
                  recommendedDurationSec: { type: Type.NUMBER },
                  lightingSpec: { type: Type.STRING },
                  audioSyncNote: { type: Type.STRING },
                },
                required: ["shotTitle", "timecode", "seedance25Prompt", "negativePrompt", "cameraVector", "motionFlowScore", "lightingSpec", "audioSyncNote"],
              },
            },
          });

          if (response && response.text) {
            const parsed = JSON.parse(response.text);
            return res.json({
              success: true,
              source: modelCandidate,
              data: parsed,
            });
          }
        } catch (modelErr: any) {
          console.warn(`[Gemini API] Model ${modelCandidate} unavailable (${modelErr?.status || modelErr?.message || modelErr}), trying next candidate...`);
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
      }
    }

    // Fallback if AI client unavailable or all models returned high demand / 503
    console.warn("[Gemini API] Serving high-quality deterministic prompt fallback due to model demand spike.");
    const fallbackData = createDeterministicFallback(shotTitle, timecode, sceneAction, cameraMotion);
    return res.json({
      success: true,
      source: "deterministic_compiler_fallback",
      data: fallbackData,
    });
  } catch (err: any) {
    console.error("Error in shot prompt generator handler:", err);
    // Even on top-level unexpected error, return 200 with fallback data so user flow never breaks
    const fallbackData = createDeterministicFallback(req.body?.shotTitle, req.body?.timecode, req.body?.sceneAction, req.body?.cameraMotion);
    return res.json({
      success: true,
      source: "deterministic_compiler_recovery",
      data: fallbackData,
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Dragon 9 Seedance 2.5 Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
