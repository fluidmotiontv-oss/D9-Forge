export type VisualTheme = "bodega" | "slipstream" | "shrine" | "singularity";

export interface Shot {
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
  visualTheme: VisualTheme;
}

export interface ActDefinition {
  id: string;
  title: string;
  subtitle: string;
  timeRange: string;
  theme: VisualTheme;
}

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

export interface QueueSummary {
  total: number;
  done: number;
  rendering: number;
  queued: number;
  failed: number;
}

export interface QueueResponse {
  providerConfigured: boolean;
  activeProvider: "fal" | "ark" | null;
  modelId: string;
  outputDir: string;
  maxDurationSec: number;
  concurrency: number;
  summary: QueueSummary;
  jobs: RenderJob[];
}

export interface GeneratedPromptResult {
  shotTitle: string;
  timecode: string;
  seedance25Prompt: string;
  negativePrompt: string;
  cameraVector: string;
  motionFlowScore: string;
  recommendedDurationSec: number;
  lightingSpec: string;
  audioSyncNote: string;
}
