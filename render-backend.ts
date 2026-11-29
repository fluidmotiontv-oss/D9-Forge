/**
 * ============================================================================
 * SEEDANCE 2.5 RENDER BACKEND — Dragon 9 Animation Forge
 * ----------------------------------------------------------------------------
 * Express router providing real video inference pipeline:
 *   - POST   /api/seedance/render        queue a shot for rendering
 *   - POST   /api/seedance/render-batch  queue multiple shots
 *   - GET    /api/seedance/queue         render queue status & provider metadata
 *   - POST   /api/seedance/retry/:id     re-queue a failed job
 *   - DELETE /api/seedance/job/:id       remove a job from the queue
 *   - GET    /api/seedance/video/:id     stream a finished MP4
 * ============================================================================
 */
import { Router, type Request, type Response } from "express";
import fs from "node:fs";
import path from "node:path";

export const seedanceRouter = Router();

export type RenderStatus = "queued" | "rendering" | "done" | "retry" | "failed";

export interface RenderJob {
  shotId: string;
  shotTitle: string;
  order: number;
  prompt: string;
  negativePrompt: string;
  durationSec: number;
  seed: number | null;
  aspectRatio: string;
  status: RenderStatus;
  attempts: number;
  queuedAt: string;
  startedAt?: string;
  finishedAt?: string;
  providerJobId?: string;
  file?: string;
  bytes?: number;
  lastError?: string;
}

interface ProviderRefs {
  providerJobId: string;
  statusUrl: string;
  responseUrl?: string;
}

class HttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

// ---------------------------------------------------------------- config --
const FAL_KEY = process.env.FAL_KEY || "";
const ARK_API_KEY = process.env.ARK_API_KEY || "";
const MODEL_ID =
  process.env.SEEDANCE_MODEL_ID ||
  "fal-ai/bytedance/seedance/v1/pro/text-to-video";
const ARK_MODEL_ID = process.env.SEEDANCE_ARK_MODEL_ID || "seedance-2-5-pro";
const ARK_BASE =
  process.env.ARK_BASE_URL || "https://ark.cn-beijing.volces.com/api/v3";
const CONCURRENCY = Math.max(
  1,
  parseInt(process.env.SEEDANCE_CONCURRENCY || "1", 10)
);
const MAX_DURATION = Math.min(
  30,
  parseInt(process.env.SEEDANCE_MAX_DURATION_SEC || "10", 10)
);

function resolveOutputDir(): string {
  const configured = process.env.SEEDANCE_OUTPUT_DIR;
  const preferred =
    configured ||
    (fs.existsSync("/media/single_terror_bite/studio_media_archive")
      ? "/media/single_terror_bite/studio_media_archive/video/seedance_renders"
      : path.join(process.cwd(), "renders", "seedance_renders"));

  try {
    fs.mkdirSync(preferred, { recursive: true });
    return preferred;
  } catch {
    const fallback = path.join(process.cwd(), "renders", "seedance_renders");
    fs.mkdirSync(fallback, { recursive: true });
    return fallback;
  }
}

const OUTPUT_DIR = resolveOutputDir();
const QUEUE_FILE = path.join(OUTPUT_DIR, "render_queue.json");

// ------------------------------------------------------------- queue io --
function loadQueue(): Record<string, RenderJob> {
  try {
    return JSON.parse(fs.readFileSync(QUEUE_FILE, "utf-8"));
  } catch {
    return {};
  }
}

function saveQueue(q: Record<string, RenderJob>): void {
  fs.writeFileSync(QUEUE_FILE, JSON.stringify(q, null, 2));
}

const queue: Record<string, RenderJob> = loadQueue();

// ------------------------------------------------------------ provider ---
function getActiveProvider(): "fal" | "ark" | null {
  if (FAL_KEY) return "fal";
  if (ARK_API_KEY) return "ark";
  return null;
}

function assertProvider(): "fal" | "ark" {
  const active = getActiveProvider();
  if (!active) {
    throw new HttpError(
      "No render provider configured. Set FAL_KEY or ARK_API_KEY in environment secrets.",
      503
    );
  }
  return active;
}

async function submitToFal(job: RenderJob): Promise<ProviderRefs> {
  const res = await fetch(`https://queue.fal.run/${MODEL_ID}`, {
    method: "POST",
    headers: {
      Authorization: `Key ${FAL_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      prompt: job.prompt,
      negative_prompt: job.negativePrompt || undefined,
      duration: String(
        Math.min(MAX_DURATION, Math.max(5, job.durationSec || 5))
      ),
      aspect_ratio: job.aspectRatio || "16:9",
      seed: job.seed ?? Math.floor(Math.random() * 999999),
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`fal submit ${res.status}: ${body.slice(0, 300)}`);
  }
  const data = (await res.json()) as {
    request_id: string;
    status_url: string;
    response_url: string;
  };
  return {
    providerJobId: data.request_id,
    statusUrl: data.status_url,
    responseUrl: data.response_url,
  };
}

async function pollFal(
  refs: ProviderRefs
): Promise<{ done: boolean; videoUrl?: string }> {
  const res = await fetch(refs.statusUrl, {
    headers: { Authorization: `Key ${FAL_KEY}` },
  });
  if (!res.ok) throw new Error(`fal poll ${res.status}`);
  const data = (await res.json()) as { status: string; error?: unknown };
  if (data.status === "COMPLETED") {
    if (!refs.responseUrl) {
      throw new Error("fal response URL missing");
    }
    const out = await fetch(refs.responseUrl, {
      headers: { Authorization: `Key ${FAL_KEY}` },
    });
    const outData = (await out.json()) as { video?: { url?: string } };
    return { done: true, videoUrl: outData.video?.url };
  }
  if (data.status === "FAILED") {
    throw new Error(
      `fal render failed: ${JSON.stringify(data.error).slice(0, 300)}`
    );
  }
  return { done: false };
}

async function submitToArk(job: RenderJob): Promise<ProviderRefs> {
  const res = await fetch(`${ARK_BASE}/contents/generations/tasks`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ARK_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: ARK_MODEL_ID,
      content: [
        { type: "text", text: job.prompt },
        ...(job.negativePrompt
          ? [{ type: "text", text: `Negative prompt: ${job.negativePrompt}` }]
          : []),
      ],
      generate_options: {
        aspect_ratio: job.aspectRatio || "16:9",
        duration: String(
          Math.min(MAX_DURATION, Math.max(5, job.durationSec || 5))
        ),
        seed: String(job.seed ?? Math.floor(Math.random() * 999999)),
      },
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`ark submit ${res.status}: ${body.slice(0, 300)}`);
  }
  const data = (await res.json()) as { id: string };
  return {
    providerJobId: data.id,
    statusUrl: `${ARK_BASE}/contents/generations/tasks/${data.id}`,
  };
}

async function pollArk(
  refs: ProviderRefs
): Promise<{ done: boolean; videoUrl?: string }> {
  const res = await fetch(refs.statusUrl, {
    headers: { Authorization: `Bearer ${ARK_API_KEY}` },
  });
  if (!res.ok) throw new Error(`ark poll ${res.status}`);
  const data = (await res.json()) as {
    status: string;
    content?: { video_url?: string };
    video_url?: string;
    output?: { video?: { url?: string } };
    error?: unknown;
  };
  if (data.status === "succeeded") {
    const content =
      data.content?.video_url || data.video_url || data.output?.video?.url;
    return { done: true, videoUrl: content };
  }
  if (data.status === "failed" || data.status === "cancelled") {
    throw new Error(
      `ark render ${data.status}: ${JSON.stringify(data.error || data).slice(0, 300)}`
    );
  }
  return { done: false };
}

// ------------------------------------------------------------- worker ----
let running = 0;

function pump(): void {
  while (running < CONCURRENCY) {
    const next = Object.entries(queue).find(
      ([, j]) => j.status === "queued" || j.status === "retry"
    );
    if (!next) return;
    const [id, job] = next;
    running++;
    job.status = "rendering";
    job.startedAt = new Date().toISOString();
    saveQueue(queue);
    runJob(id, job).finally(() => {
      running--;
      setImmediate(pump);
    });
  }
}

async function runJob(id: string, job: RenderJob): Promise<void> {
  try {
    const provider = assertProvider();
    console.log(
      `[seedance] render start ${id} via ${provider}: "${job.shotTitle}"`
    );
    const refs =
      provider === "fal" ? await submitToFal(job) : await submitToArk(job);
    job.providerJobId = refs.providerJobId;

    const deadline =
      Date.now() + parseInt(process.env.SEEDANCE_JOB_TIMEOUT_MS || "720000", 10);
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 5000));
      const st = provider === "fal" ? await pollFal(refs) : await pollArk(refs);
      if (st.done) {
        if (!st.videoUrl) throw new Error("provider returned no video URL");
        const slug = (job.shotTitle || id)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "");
        const dest = path.join(
          OUTPUT_DIR,
          `${String(job.order ?? 0).padStart(2, "0")}-${slug}-${id}.mp4`
        );
        const vid = await fetch(st.videoUrl);
        if (!vid.ok || !vid.body) throw new Error(`video download ${vid.status}`);
        const buf = Buffer.from(await vid.arrayBuffer());
        fs.writeFileSync(dest, buf);
        job.status = "done";
        job.file = dest;
        job.bytes = buf.length;
        job.finishedAt = new Date().toISOString();
        console.log(
          `[seedance] ${id} -> ${dest} (${(buf.length / 1e6).toFixed(1)} MB)`
        );
        saveQueue(queue);
        return;
      }
    }
    throw new Error("render timed out");
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    job.attempts = (job.attempts || 0) + 1;
    job.lastError = message.slice(0, 500);
    job.status = job.attempts < 3 ? "retry" : "failed";
    job.finishedAt = new Date().toISOString();
    console.error(
      `[seedance] ${id}: ${job.lastError} (attempt ${job.attempts})`
    );
    saveQueue(queue);
  }
}

// ------------------------------------------------------------ routes -----
seedanceRouter.post("/render", (req: Request, res: Response) => {
  try {
    const {
      shotId,
      shotTitle,
      order,
      prompt,
      negativePrompt,
      durationSec,
      seed,
      aspectRatio,
      force,
    } = req.body || {};

    if (!shotId || !prompt) {
      return res.status(400).json({ error: "shotId and prompt are required" });
    }
    assertProvider();

    if (queue[shotId]?.status === "done" && !force) {
      return res.json({
        success: true,
        skipped: "already rendered",
        job: queue[shotId],
      });
    }

    queue[shotId] = {
      shotId,
      shotTitle: shotTitle || shotId,
      order: order ?? 0,
      prompt,
      negativePrompt: negativePrompt || "",
      durationSec: Math.min(MAX_DURATION, Math.max(5, Number(durationSec) || 5)),
      seed: seed !== undefined && seed !== null && seed !== "" ? Number(seed) : null,
      aspectRatio: aspectRatio || "16:9",
      status: "queued",
      attempts: 0,
      queuedAt: new Date().toISOString(),
    };

    saveQueue(queue);
    setImmediate(pump);
    return res.json({ success: true, job: queue[shotId] });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    const message = err instanceof Error ? err.message : "Failed to queue render";
    return res.status(status).json({ error: message });
  }
});

seedanceRouter.post("/render-batch", (req: Request, res: Response) => {
  try {
    const { shots, durationSec = 5, aspectRatio = "16:9" } = req.body || {};
    if (!Array.isArray(shots) || shots.length === 0) {
      return res.status(400).json({ error: "shots array is required" });
    }
    assertProvider();

    const queuedIds: string[] = [];
    const skippedIds: string[] = [];

    for (const s of shots) {
      if (!s?.id || !s?.seedance25Prompt) continue;
      if (queue[s.id]?.status === "done" || queue[s.id]?.status === "rendering") {
        skippedIds.push(s.id);
        continue;
      }
      queue[s.id] = {
        shotId: s.id,
        shotTitle: s.title || s.id,
        order: s.shotNumber ?? 0,
        prompt: s.seedance25Prompt,
        negativePrompt: s.negativePrompt || "",
        durationSec: Math.min(MAX_DURATION, Math.max(5, Number(durationSec) || 5)),
        seed: null,
        aspectRatio,
        status: "queued",
        attempts: 0,
        queuedAt: new Date().toISOString(),
      };
      queuedIds.push(s.id);
    }

    saveQueue(queue);
    setImmediate(pump);
    return res.json({ success: true, queuedIds, skippedIds });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    const message = err instanceof Error ? err.message : "Failed to queue batch";
    return res.status(status).json({ error: message });
  }
});

seedanceRouter.get("/queue", (_req: Request, res: Response) => {
  const activeProvider = getActiveProvider();
  const jobs = Object.values(queue).sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0)
  );
  const summary = {
    total: jobs.length,
    done: jobs.filter((j) => j.status === "done").length,
    rendering: jobs.filter((j) => j.status === "rendering").length,
    queued: jobs.filter((j) => j.status === "queued" || j.status === "retry")
      .length,
    failed: jobs.filter((j) => j.status === "failed").length,
  };

  res.json({
    providerConfigured: activeProvider !== null,
    activeProvider,
    modelId: activeProvider === "ark" ? ARK_MODEL_ID : MODEL_ID,
    outputDir: OUTPUT_DIR,
    maxDurationSec: MAX_DURATION,
    concurrency: CONCURRENCY,
    summary,
    jobs,
  });
});

seedanceRouter.post("/retry/:id", (req: Request, res: Response) => {
  try {
    assertProvider();
    const job = queue[String(req.params.id)];
    if (!job) {
      return res.status(404).json({ error: "Job not found" });
    }
    job.status = "queued";
    job.attempts = 0;
    job.lastError = undefined;
    saveQueue(queue);
    setImmediate(pump);
    return res.json({ success: true, job });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    const message = err instanceof Error ? err.message : "Failed to retry job";
    return res.status(status).json({ error: message });
  }
});

seedanceRouter.delete("/job/:id", (req: Request, res: Response) => {
  const id = String(req.params.id);
  if (!queue[id]) {
    return res.status(404).json({ error: "Job not found" });
  }
  delete queue[id];
  saveQueue(queue);
  return res.json({ success: true });
});

seedanceRouter.get("/video/:id", (req: Request, res: Response) => {
  const job = queue[String(req.params.id)];
  if (!job?.file || !fs.existsSync(job.file)) {
    return res.status(404).json({ error: "not rendered yet" });
  }
  return res.sendFile(job.file);
});
