import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Film,
  Search,
  Save,
  Sparkles,
  Volume2,
} from "lucide-react";
import type {
  GeneratedPromptResult,
  RenderJob,
  Shot,
} from "../types";
import { ACTS } from "../constants";

interface StoryboardWorkspaceProps {
  shots: Shot[];
  selectedShot: Shot;
  onSelectShot: (shotId: string) => void;
  onSaveShot: (updated: Shot) => Promise<void>;
  onQueueRender: (
    shot: Shot,
    options: { durationSec: number; aspectRatio: string; seed?: string }
  ) => Promise<void>;
  onOpenAudioForShot: (shotId: string) => void;
  jobsByShotId: Record<string, RenderJob>;
}

const STATUS_LABELS: Record<string, string> = {
  done: "Rendered",
  rendering: "Rendering",
  queued: "Queued",
  retry: "Retrying",
  failed: "Failed",
};

export function StoryboardWorkspace({
  shots,
  selectedShot,
  onSelectShot,
  onSaveShot,
  onQueueRender,
  onOpenAudioForShot,
  jobsByShotId,
}: StoryboardWorkspaceProps) {
  const [actFilter, setActFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [draft, setDraft] = useState<Shot>(selectedShot);
  const [inspectorSection, setInspectorSection] = useState<
    "prompt" | "fx" | "dialogue"
  >("prompt");

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const [customDirectives, setCustomDirectives] = useState("");
  const [cameraMotionInput, setCameraMotionInput] = useState(
    selectedShot.cameraMovement
  );
  const [synthesizing, setSynthesizing] = useState(false);
  const [synthError, setSynthError] = useState<string | null>(null);
  const [synthMeta, setSynthMeta] = useState<{
    source: string;
    lightingSpec: string;
    audioSyncNote: string;
    cameraVector: string;
  } | null>(null);

  const [renderDuration, setRenderDuration] = useState(5);
  const [renderAspect, setRenderAspect] = useState("16:9");
  const [renderSeed, setRenderSeed] = useState("");
  const [queuing, setQueuing] = useState(false);
  const [queueMessage, setQueueMessage] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  useEffect(() => {
    setDraft(selectedShot);
    setCameraMotionInput(selectedShot.cameraMovement);
    setSaveMessage(null);
    setSynthError(null);
    setSynthMeta(null);
    setQueueMessage(null);
  }, [selectedShot]);

  const filteredShots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return shots.filter((s) => {
      if (actFilter !== "all" && s.actId !== actFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.sceneAction.toLowerCase().includes(q) ||
        s.seedance25Prompt.toLowerCase().includes(q) ||
        s.vfxSoftwareTarget.toLowerCase().includes(q) ||
        String(s.shotNumber).includes(q)
      );
    });
  }, [shots, actFilter, searchQuery]);

  const actTitle =
    ACTS.find((a) => a.id === draft.actId)?.title || "Dragon 9 Sequence";

  const handleSave = async () => {
    setSaving(true);
    setSaveMessage(null);
    try {
      await onSaveShot(draft);
      setSaveMessage("Shot saved to manifest");
    } catch (err) {
      setSaveMessage(
        err instanceof Error ? err.message : "Failed to save shot"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSynthesize = async () => {
    setSynthesizing(true);
    setSynthError(null);
    try {
      const res = await fetch("/api/generate-shot-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actTitle,
          shotTitle: draft.title,
          timecode: draft.timecode,
          sceneAction: draft.sceneAction,
          characterDetail: draft.characterAction,
          mood: draft.musicMood,
          cameraMotion: cameraMotionInput || draft.cameraMovement,
          customDirectives,
        }),
      });
      const payload = (await res.json()) as {
        success?: boolean;
        source?: string;
        data?: GeneratedPromptResult;
        error?: string;
      };
      if (!res.ok || !payload.data) {
        throw new Error(payload.error || "Prompt synthesis failed");
      }
      setDraft((prev) => ({
        ...prev,
        seedance25Prompt: payload.data!.seedance25Prompt,
        negativePrompt: payload.data!.negativePrompt,
        cameraMovement: payload.data!.cameraVector || prev.cameraMovement,
      }));
      setSynthMeta({
        source: payload.source || "gemini",
        lightingSpec: payload.data.lightingSpec,
        audioSyncNote: payload.data.audioSyncNote,
        cameraVector: payload.data.cameraVector,
      });
    } catch (err) {
      setSynthError(
        err instanceof Error ? err.message : "Failed to synthesize prompt"
      );
    } finally {
      setSynthesizing(false);
    }
  };

  const handleQueue = async () => {
    setQueuing(true);
    setQueueMessage(null);
    try {
      await onQueueRender(draft, {
        durationSec: renderDuration,
        aspectRatio: renderAspect,
        seed: renderSeed,
      });
      setQueueMessage("Queued in Seedance Render Backend");
    } catch (err) {
      setQueueMessage(
        err instanceof Error ? err.message : "Failed to queue render"
      );
    } finally {
      setQueuing(false);
    }
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(draft.seedance25Prompt);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      // ignore clipboard error
    }
  };

  const job = jobsByShotId[draft.id];

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left column: Shot Directory */}
        <aside className="flex flex-col rounded-xl border border-slate-800 bg-[#111827] lg:col-span-5">
          <div className="border-b border-slate-800 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                Production Shot List
              </h2>
              <span className="font-mono text-xs tabular-nums text-slate-400">
                {filteredShots.length} of {shots.length}
              </span>
            </div>

            {/* Act Segmented Filter */}
            <div className="mb-3 flex flex-wrap gap-1 rounded-lg bg-[#090D16] p-1">
              <button
                type="button"
                onClick={() => setActFilter("all")}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  actFilter === "all"
                    ? "bg-slate-800 text-slate-100"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                All Acts
              </button>
              {ACTS.map((act, idx) => (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => setActFilter(act.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    actFilter === act.id
                      ? "bg-slate-800 text-cyan-300"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Act {idx + 1}
                </button>
              ))}
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by title, action, or VFX target..."
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="max-h-[680px] divide-y divide-slate-800/80 overflow-y-auto">
            {filteredShots.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">
                No shots match your current filter.
              </div>
            ) : (
              filteredShots.map((shot) => {
                const isSelected = shot.id === selectedShot.id;
                const shotJob = jobsByShotId[shot.id];
                return (
                  <button
                    key={shot.id}
                    type="button"
                    onClick={() => onSelectShot(shot.id)}
                    className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                      isSelected
                        ? "bg-cyan-500/10"
                        : "hover:bg-slate-800/40"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <span className="font-mono tabular-nums text-cyan-400">
                          {String(shot.shotNumber).padStart(2, "0")}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {shot.timecode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {shot.audioFrequencyHz}
                        </span>
                      </div>
                      <div
                        className={`mt-0.5 truncate text-sm font-medium ${
                          isSelected ? "text-white" : "text-slate-200"
                        }`}
                      >
                        {shot.title}
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      {shotJob ? (
                        <span
                          className={`text-xs font-medium ${
                            shotJob.status === "done"
                              ? "text-emerald-400"
                              : shotJob.status === "failed"
                                ? "text-rose-400"
                                : "text-amber-400"
                          }`}
                        >
                          {STATUS_LABELS[shotJob.status] || shotJob.status}
                        </span>
                      ) : (
                        <span className="font-mono text-xs tabular-nums text-slate-500">
                          Flow {shot.motionFlowScore.toFixed(1)}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right column: Shot Inspector & Synthesis */}
        <section className="rounded-xl border border-slate-800 bg-[#111827] lg:col-span-7">
          <div className="border-b border-slate-800 p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="font-mono tabular-nums text-cyan-400">
                    Shot {String(draft.shotNumber).padStart(2, "0")}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{actTitle}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {draft.timecode}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{draft.visualTheme}</span>
                </div>
                <h1 className="mt-1.5 font-display text-xl font-semibold text-slate-100">
                  {draft.title}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenAudioForShot(draft.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Volume2 className="h-3.5 w-3.5 text-cyan-400" />
                  {draft.audioFrequencyHz}
                </button>

                <a
                  href={`/api/blender/shot-pass/${draft.id}`}
                  download={`Dragon9_Shot${draft.shotNumber}_Blender3D.py`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5 text-slate-400" />
                  Blender .py
                </a>

                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-white disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? "Saving..." : "Save Shot"}
                </button>
              </div>
            </div>

            {saveMessage && (
              <div className="mt-3 text-xs text-cyan-300">{saveMessage}</div>
            )}

            {/* Inspector Section Tabs */}
            <div className="mt-5 flex items-center gap-1 rounded-lg bg-[#090D16] p-1">
              <button
                type="button"
                onClick={() => setInspectorSection("prompt")}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  inspectorSection === "prompt"
                    ? "bg-slate-800 text-slate-100"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Seedance Prompt & Render
              </button>
              <button
                type="button"
                onClick={() => setInspectorSection("fx")}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  inspectorSection === "fx"
                    ? "bg-slate-800 text-slate-100"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Scene Action & VFX Spec
              </button>
              <button
                type="button"
                onClick={() => setInspectorSection("dialogue")}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  inspectorSection === "dialogue"
                    ? "bg-slate-800 text-slate-100"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Dialogue & Audio Cue
              </button>
            </div>
          </div>

          <div className="space-y-6 p-6">
            {inspectorSection === "prompt" && (
              <>
                {/* Seedance 2.5 Prompt Editor */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <label
                      htmlFor="seedance-prompt"
                      className="text-xs font-semibold text-slate-200"
                    >
                      Seedance 2.5 Video Diffusion Prompt
                    </label>
                    <button
                      type="button"
                      onClick={handleCopyPrompt}
                      className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-cyan-300"
                    >
                      {copiedPrompt ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy Prompt
                        </>
                      )}
                    </button>
                  </div>
                  <textarea
                    id="seedance-prompt"
                    rows={5}
                    value={draft.seedance25Prompt}
                    onChange={(e) =>
                      setDraft({ ...draft, seedance25Prompt: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-800 bg-[#090D16] p-3 font-mono text-xs leading-relaxed text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="negative-prompt"
                    className="mb-2 block text-xs font-semibold text-slate-200"
                  >
                    Negative Prompt
                  </label>
                  <textarea
                    id="negative-prompt"
                    rows={2}
                    value={draft.negativePrompt}
                    onChange={(e) =>
                      setDraft({ ...draft, negativePrompt: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-800 bg-[#090D16] p-3 font-mono text-xs leading-relaxed text-slate-300 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                {/* Gemini Prompt Synthesis Controls */}
                <div className="border-t border-slate-800 pt-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-200">
                      Gemini Prompt Synthesis
                    </h3>
                    <span className="text-xs text-slate-500">
                      Refines prompt from shot action and camera vectors
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      value={cameraMotionInput}
                      onChange={(e) => setCameraMotionInput(e.target.value)}
                      placeholder="Camera motion vector..."
                      className="rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={customDirectives}
                      onChange={(e) => setCustomDirectives(e.target.value)}
                      placeholder="Optional lighting or lens directives..."
                      className="rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-4">
                    <button
                      type="button"
                      onClick={handleSynthesize}
                      disabled={synthesizing}
                      className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {synthesizing
                        ? "Synthesizing..."
                        : "Synthesize with Gemini"}
                    </button>
                    {synthMeta && (
                      <span className="truncate text-xs text-emerald-400">
                        Updated via {synthMeta.source}
                      </span>
                    )}
                  </div>
                  {synthError && (
                    <div className="mt-3 rounded-lg border border-rose-900/60 bg-rose-950/40 px-3 py-2 text-xs text-rose-300">
                      {synthError}
                    </div>
                  )}
                  {synthMeta && (
                    <div className="mt-3 space-y-1 text-xs text-slate-400">
                      <div>Lighting: {synthMeta.lightingSpec}</div>
                      <div>Audio Sync: {synthMeta.audioSyncNote}</div>
                    </div>
                  )}
                </div>

                {/* Seedance Render Dispatch */}
                <div className="border-t border-slate-800 pt-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-200">
                      Seedance Render Dispatch
                    </h3>
                    {job && (
                      <span className="font-mono text-xs tabular-nums text-slate-400">
                        Status: {STATUS_LABELS[job.status] || job.status}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="block">
                      <span className="mb-1 block text-[11px] text-slate-400">
                        Clip Duration (sec)
                      </span>
                      <select
                        value={renderDuration}
                        onChange={(e) =>
                          setRenderDuration(Number(e.target.value))
                        }
                        className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                      >
                        <option value={5}>5 seconds</option>
                        <option value={8}>8 seconds</option>
                        <option value={10}>10 seconds</option>
                      </select>
                    </label>

                    <label className="block">
                      <span className="mb-1 block text-[11px] text-slate-400">
                        Aspect Ratio
                      </span>
                      <select
                        value={renderAspect}
                        onChange={(e) => setRenderAspect(e.target.value)}
                        className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                      >
                        <option value="16:9">16:9 Widescreen</option>
                        <option value="9:16">9:16 Vertical</option>
                        <option value="1:1">1:1 Square</option>
                      </select>
                    </label>

                    <label className="block">
                      <span className="mb-1 block text-[11px] text-slate-400">
                        Seed (optional)
                      </span>
                      <input
                        type="text"
                        value={renderSeed}
                        onChange={(e) => setRenderSeed(e.target.value)}
                        placeholder="Random"
                        className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                      />
                    </label>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={handleQueue}
                      disabled={queuing}
                      className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Film className="h-3.5 w-3.5" />
                      {queuing ? "Submitting..." : "Send to Render Queue"}
                    </button>
                    {queueMessage && (
                      <span className="text-xs text-slate-300">
                        {queueMessage}
                      </span>
                    )}
                  </div>
                </div>
              </>
            )}

            {inspectorSection === "fx" && (
              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-200">
                    Scene Action
                  </label>
                  <textarea
                    rows={3}
                    value={draft.sceneAction}
                    onChange={(e) =>
                      setDraft({ ...draft, sceneAction: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-800 bg-[#090D16] p-3 text-xs leading-relaxed text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-200">
                    Character Action
                  </label>
                  <textarea
                    rows={3}
                    value={draft.characterAction}
                    onChange={(e) =>
                      setDraft({ ...draft, characterAction: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-800 bg-[#090D16] p-3 text-xs leading-relaxed text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-200">
                      Camera Angle
                    </label>
                    <input
                      type="text"
                      value={draft.cameraAngle}
                      onChange={(e) =>
                        setDraft({ ...draft, cameraAngle: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-200">
                      Camera Movement
                    </label>
                    <input
                      type="text"
                      value={draft.cameraMovement}
                      onChange={(e) =>
                        setDraft({ ...draft, cameraMovement: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-200">
                    Non-Seedance FX Specification
                  </label>
                  <textarea
                    rows={3}
                    value={draft.nonSeedanceFxSpec}
                    onChange={(e) =>
                      setDraft({ ...draft, nonSeedanceFxSpec: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-800 bg-[#090D16] p-3 text-xs leading-relaxed text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-200">
                      VFX Software Target
                    </label>
                    <input
                      type="text"
                      value={draft.vfxSoftwareTarget}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          vfxSoftwareTarget: e.target.value,
                        })
                      }
                      className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-200">
                      Lighting Specification
                    </label>
                    <input
                      type="text"
                      value={draft.lightingDescription}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          lightingDescription: e.target.value,
                        })
                      }
                      className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {inspectorSection === "dialogue" && (
              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-200">
                    Performance Dialogue
                  </label>
                  <textarea
                    rows={3}
                    value={draft.performanceDialogue}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        performanceDialogue: e.target.value,
                      })
                    }
                    className="w-full rounded-lg border border-slate-800 bg-[#090D16] p-3 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-200">
                    Delivery Notes
                  </label>
                  <input
                    type="text"
                    value={draft.deliveryNotes}
                    onChange={(e) =>
                      setDraft({ ...draft, deliveryNotes: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-200">
                      Solfeggio Frequency
                    </label>
                    <select
                      value={draft.audioFrequencyHz}
                      onChange={(e) =>
                        setDraft({ ...draft, audioFrequencyHz: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                    >
                      <option value="432Hz">432Hz</option>
                      <option value="528Hz">528Hz</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-200">
                      Audio Track Name
                    </label>
                    <input
                      type="text"
                      value={draft.audioTrackName}
                      onChange={(e) =>
                        setDraft({ ...draft, audioTrackName: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-200">
                    Music Mood & Instrumentation
                  </label>
                  <textarea
                    rows={2}
                    value={draft.musicMood}
                    onChange={(e) =>
                      setDraft({ ...draft, musicMood: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-800 bg-[#090D16] p-3 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
