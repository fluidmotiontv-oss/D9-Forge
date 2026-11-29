/**
 * ============================================================================
 * SEEDANCE 2.5 RENDER BACKEND — Dragon 9 Animation Forge
 * ----------------------------------------------------------------------------
 * Add-on for server.ts. Gives the Forge a real video inference pipeline:
 *   - POST /api/seedance/render        queue a shot for rendering
 *   - GET  /api/seedance/queue         render queue status
 *   - GET  /api/seedance/video/:id     stream a finished MP4
 *
 * WIRE-IN (2 lines in server.ts):
 *   import { seedanceRouter } from "./render-backend";
 *   app.use("/api/seedance", seedanceRouter);
 *
 * PROVIDERS (set ONE in .env):
 *   FAL_KEY=...          -> fal.ai queue API (recommended, simplest)
 *   ARK_API_KEY=...      -> BytePlus / Volcengine ARK (official Seedance)
 *
 * OPTIONAL:
 *   SEEDANCE_MODEL_ID    override model (default: fal-ai seedance pro)
 *   SEEDANCE_OUTPUT_DIR  where MP4s land (default below)
 *   SEEDANCE_CONCURRENCY parallel renders (default 1 — cost control)
 *   SEEDANCE_MAX_DURATION_SEC hard cap per clip (default 10)
 * ============================================================================
 */
import { Router } from "express";
import fs from "node:fs";
import path from "node:path";

export const seedanceRouter = Router();

// ---------------------------------------------------------------- config --
const FAL_KEY        = process.env.FAL_KEY || "";
const ARK_API_KEY    = process.env.ARK_API_KEY || "";
const MODEL_ID       = process.env.SEEDANCE_MODEL_ID ||
                       "fal-ai/bytedance/seedance/v1/pro/text-to-video";
const ARK_BASE       = process.env.ARK_BASE_URL || "https://ark.cn-beijing.volces.com/api/v3";
const OUTPUT_DIR     = process.env.SEEDANCE_OUTPUT_DIR ||
                       "/media/single_terror_bite/studio_media_archive/video/seedance_renders";
const QUEUE_FILE     = path.join(OUTPUT_DIR, "render_queue.json");
const CONCURRENCY    = Math.max(1, parseInt(process.env.SEEDANCE_CONCURRENCY || "1", 10));
const MAX_DURATION   = Math.min(30, parseInt(process.env.SEEDANCE_MAX_DURATION_SEC || "10", 10));

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

// ------------------------------------------------------------- queue io --
function loadQueue() {
  try { return JSON.parse(fs.readFileSync(QUEUE_FILE, "utf-8")); }
  catch { return {}; }
}
function saveQueue(q) {
  fs.writeFileSync(QUEUE_FILE, JSON.stringify(q, null, 2));
}
const queue = loadQueue();

// ------------------------------------------------------------ provider ---
function assertProvider() {
  if (!FAL_KEY && !ARK_API_KEY) {
    const err = new Error(
      "No render provider configured. Set FAL_KEY or ARK_API_KEY in .env");
    err.status = 503;
    throw err;
  }
  return FAL_KEY ? "fal" : "ark";
}

async function submitToFal(job) {
  const res = await fetch(`https://queue.fal.run/${MODEL_ID}`, {
    method: "POST",
    headers: {
      Authorization: `Key ${FAL_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      prompt:           job.prompt,
      negative_prompt:  job.negativePrompt || undefined,
      duration:         String(Math.min(MAX_DURATION, Math.max(5, job.durationSec || 5))),
      aspect_ratio:     job.aspectRatio || "16:9",
      seed:             job.seed ?? Math.floor(Math.random() * 999999),
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`fal submit ${res.status}: ${body.slice(0, 300)}`);
  }
  const data = await res.json();
  // fal returns { request_id, status_url, response_url, ... }
  return {
    providerJobId:  data.request_id,
    statusUrl:      data.status_url,
    responseUrl:    data.response_url,
  };
}

async function pollFal(refs) {
  const res = await fetch(refs.statusUrl, {
    headers: { Authorization: `Key ${FAL_KEY}` },
  });
  if (!res.ok) throw new Error(`fal poll ${res.status}`);
  const data = await res.json();
  // status: IN_QUEUE | IN_PROGRESS | COMPLETED | FAILED
  if (data.status === "COMPLETED") {
    const out = await fetch(refs.responseUrl, {
      headers: { Authorization: `Key ${FAL_KEY}` },
    });
    const outData = await out.json();
    return { done: true, videoUrl: outData.video?.url };
  }
  if (data.status === "FAILED") {
    throw new Error(`fal render failed: ${JSON.stringify(data.error).slice(0, 300)}`);
  }
  return { done: false };
}

// BytePlus ARK (official Seedance). Endpoint shape per ARK "contents/generations/tasks".
// NOTE: verify exact model id + payload in your BytePlus console — ARK video schema
// evolves; this branch is intentionally isolated so only this function changes.
async function submitToArk(job) {
  const res = await fetch(`${ARK_BASE}/contents/generations/tasks`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ARK_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.SEEDANCE_ARK_MODEL_ID || "seedance-2-5-pro",
      content: [
        { type: "text", text: job.prompt },
        ...(job.negativePrompt
          ? [{ type: "text", text: `Negative prompt: ${job.negativePrompt}` }]
          : []),
      ],
      generate_options: {
        aspect_ratio: job.aspectRatio || "16:9",
        duration:     String(Math.min(MAX_DURATION, Math.max(5, job.durationSec || 5))),
        seed:         String(job.seed ?? Math.floor(Math.random() * 999999)),
      },
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`ark submit ${res.status}: ${body.slice(0, 300)}`);
  }
  const data = await res.json();
  return { providerJobId: data.id, statusUrl: `${ARK_BASE}/contents/generations/tasks/${data.id}` };
}

async function pollArk(refs) {
  const res = await fetch(refs.statusUrl, {
    headers: { Authorization: `Bearer ${ARK_API_KEY}` },
  });
  if (!res.ok) throw new Error(`ark poll ${res.status}`);
  const data = await res.json();
  // ARK: queued | running | succeeded | failed | cancelled
  if (data.status === "succeeded") {
    const content = data.content?.video_url || data.video_url ||
                    data.output?.video?.url;
    return { done: true, videoUrl: content };
  }
  if (data.status === "failed" || data.status === "cancelled") {
    throw new Error(`ark render ${data.status}: ${JSON.stringify(data.error || data).slice(0, 300)}`);
  }
  return { done: false };
}

// ------------------------------------------------------------- worker ----
let running = 0;

async function pump() {
  while (running < CONCURRENCY) {
    const next = Object.entries(queue)
      .find(([, j]) => j.status === "queued" || j.status === "retry");
    if (!next) return;
    const [id, job] = next;
    running++;
    job.status = "rendering";
    job.startedAt = new Date().toISOString();
    saveQueue(queue);
    runJob(id, job).finally(() => { running--; setImmediate(pump); });
  }
}

async function runJob(id, job) {
  try {
    const provider = assertProvider();
    console.log(`[seedance] render start ${id} via ${provider}: "${job.shotTitle}"`);
    const refs = provider === "fal" ? await submitToFal(job) : await submitToArk(job);
    job.providerJobId = refs.providerJobId;

    // poll with timeout (default 12 min)
    const deadline = Date.now() + (parseInt(process.env.SEEDANCE_JOB_TIMEOUT_MS || "720000", 10));
    while (Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 5000));
      const st = provider === "fal" ? await pollFal(refs) : await pollArk(refs);
      if (st.done) {
        if (!st.videoUrl) throw new Error("provider returned no video URL");
        const slug = (job.shotTitle || id).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        const dest = path.join(OUTPUT_DIR, `${String(job.order ?? 0).padStart(2, "0")}-${slug}-${id}.mp4`);
        const vid = await fetch(st.videoUrl);
        if (!vid.ok || !vid.body) throw new Error(`video download ${vid.status}`);
        const buf = Buffer.from(await vid.arrayBuffer());
        fs.writeFileSync(dest, buf);
        job.status = "done";
        job.file = dest;
        job.bytes = buf.length;
        job.finishedAt = new Date().toISOString();
        console.log(`[seedance] ✅ ${id} -> ${dest} (${(buf.length / 1e6).toFixed(1)} MB)`);
        saveQueue(queue);
        return;
      }
    }
    throw new Error("render timed out");
  } catch (err) {
    job.attempts = (job.attempts || 0) + 1;
    job.lastError = String(err.message || err).slice(0, 500);
    job.status = job.attempts < 3 ? "retry" : "failed";
    job.finishedAt = new Date().toISOString();
    console.error(`[seedance] ❌ ${id}: ${job.lastError} (attempt ${job.attempts})`);
    saveQueue(queue);
  }
}

// ------------------------------------------------------------ routes -----
seedanceRouter.post("/render", async (req, res) => {
  try {
    const { shotId, shotTitle, order, prompt, negativePrompt, durationSec, seed, aspectRatio } = req.body || {};
    if (!shotId || !prompt) {
      return res.status(400).json({ error: "shotId and prompt are required" });
    }
    assertProvider();
    if (queue[shotId]?.status === "done") {
      return res.json({ success: true, skipped: "already rendered", job: queue[shotId] });
    }
    queue[shotId] = {
      shotId, shotTitle: shotTitle || shotId, order: order ?? 0,
      prompt, negativePrompt: negativePrompt || "",
      durationSec: Math.min(MAX_DURATION, durationSec || 5),
      seed: seed ?? null, aspectRatio: aspectRatio || "16:9",
      status: "queued", attempts: 0,
      queuedAt: new Date().toISOString(),
    };
    saveQueue(queue);
    setImmediate(pump);
    res.json({ success: true, job: queue[shotId] });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

seedanceRouter.get("/queue", (_req, res) => {
  const jobs = Object.values(queue).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const summary = {
    total: jobs.length,
    done:  jobs.filter(j => j.status === "done").length,
    rendering: jobs.filter(j => j.status === "rendering").length,
    queued: jobs.filter(j => j.status === "queued" || j.status === "retry").length,
    failed: jobs.filter(j => j.status === "failed").length,
  };
  res.json({ summary, jobs });
});

seedanceRouter.get("/video/:id", (req, res) => {
  const job = queue[req.params.id];
  if (!job?.file || !fs.existsSync(job.file)) {
    return res.status(404).json({ error: "not rendered yet" });
  }
  res.sendFile(job.file);
});

