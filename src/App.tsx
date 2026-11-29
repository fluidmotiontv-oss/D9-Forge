import { useCallback, useEffect, useMemo, useState } from "react";
import type { QueueResponse, RenderJob, Shot } from "./types";
import { TimelineBar } from "./components/TimelineBar";
import { StoryboardWorkspace } from "./components/StoryboardWorkspace";
import { RenderQueueWorkspace } from "./components/RenderQueueWorkspace";
import { BlenderPipelineWorkspace } from "./components/BlenderPipelineWorkspace";
import { SpatialAudioWorkspace } from "./components/SpatialAudioWorkspace";

type WorkspaceTab = "storyboard" | "queue" | "blender" | "audio";

export default function App() {
  const [shots, setShots] = useState<Shot[]>([]);
  const [selectedShotId, setSelectedShotId] = useState<string>("shot-01");
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("storyboard");
  const [loadingShots, setLoadingShots] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [queueData, setQueueData] = useState<QueueResponse | null>(null);
  const [loadingQueue, setLoadingQueue] = useState<boolean>(false);
  const [topActionStatus, setTopActionStatus] = useState<string | null>(null);

  const fetchShots = useCallback(async () => {
    setLoadingShots(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/shots");
      const data = (await res.json()) as { shots?: Shot[]; error?: string };
      if (!res.ok || !data.shots) {
        throw new Error(data.error || "Failed to load shot manifest");
      }
      setShots(data.shots);
      if (data.shots.length > 0) {
        setSelectedShotId((prev) =>
          data.shots!.some((s) => s.id === prev) ? prev : data.shots![0].id
        );
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Failed to load shot manifest"
      );
    } finally {
      setLoadingShots(false);
    }
  }, []);

  const fetchQueue = useCallback(async () => {
    setLoadingQueue(true);
    try {
      const res = await fetch("/api/seedance/queue");
      if (!res.ok) return;
      const data = (await res.json()) as QueueResponse;
      setQueueData(data);
    } catch {
      // ignore transient poll errors
    } finally {
      setLoadingQueue(false);
    }
  }, []);

  useEffect(() => {
    fetchShots();
    fetchQueue();
  }, [fetchShots, fetchQueue]);

  // Poll render queue while jobs are active
  useEffect(() => {
    const activeCount =
      (queueData?.summary.rendering || 0) + (queueData?.summary.queued || 0);
    if (activeCount === 0) return;
    const timer = setInterval(fetchQueue, 4000);
    return () => clearInterval(timer);
  }, [queueData?.summary.rendering, queueData?.summary.queued, fetchQueue]);

  const jobsByShotId = useMemo(() => {
    const map: Record<string, RenderJob> = {};
    for (const job of queueData?.jobs || []) {
      map[job.shotId] = job;
    }
    return map;
  }, [queueData]);

  const selectedShot = useMemo(() => {
    return shots.find((s) => s.id === selectedShotId) || shots[0] || null;
  }, [shots, selectedShotId]);

  const handleSaveShot = async (updated: Shot) => {
    const res = await fetch(`/api/shots/${updated.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updated),
    });
    const payload = (await res.json()) as { shot?: Shot; error?: string };
    if (!res.ok || !payload.shot) {
      throw new Error(payload.error || "Failed to save shot");
    }
    setShots((prev) =>
      prev.map((s) => (s.id === payload.shot!.id ? payload.shot! : s))
    );
  };

  const handleQueueRender = async (
    shot: Shot,
    options: { durationSec: number; aspectRatio: string; seed?: string }
  ) => {
    const res = await fetch("/api/seedance/render", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        shotId: shot.id,
        shotTitle: shot.title,
        order: shot.shotNumber,
        prompt: shot.seedance25Prompt,
        negativePrompt: shot.negativePrompt,
        durationSec: options.durationSec,
        aspectRatio: options.aspectRatio,
        seed: options.seed ? Number(options.seed) : null,
      }),
    });
    const payload = (await res.json()) as { error?: string };
    if (!res.ok) {
      throw new Error(payload.error || "Failed to queue render");
    }
    await fetchQueue();
  };

  const handleQueueBatch = async (
    targetShots: Shot[],
    durationSec: number,
    aspectRatio: string
  ) => {
    const res = await fetch("/api/seedance/render-batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shots: targetShots, durationSec, aspectRatio }),
    });
    const payload = (await res.json()) as { error?: string };
    if (!res.ok) {
      throw new Error(payload.error || "Batch render request failed");
    }
    await fetchQueue();
  };

  const handleRetryJob = async (shotId: string) => {
    const res = await fetch(`/api/seedance/retry/${shotId}`, {
      method: "POST",
    });
    const payload = (await res.json()) as { error?: string };
    if (!res.ok) {
      throw new Error(payload.error || "Retry failed");
    }
    await fetchQueue();
  };

  const handleDeleteJob = async (shotId: string) => {
    const res = await fetch(`/api/seedance/job/${shotId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await fetchQueue();
    }
  };

  const handleTopPrimaryAction = async () => {
    if (!selectedShot) return;
    setTopActionStatus(null);
    try {
      await handleQueueRender(selectedShot, {
        durationSec: 5,
        aspectRatio: "16:9",
      });
      setActiveTab("queue");
    } catch (err) {
      setTopActionStatus(
        err instanceof Error ? err.message : "Failed to queue shot"
      );
      setActiveTab("queue");
    }
  };

  const navItems: { id: WorkspaceTab; label: string }[] = [
    { id: "storyboard", label: "Storyboard" },
    { id: "queue", label: "Render Queue" },
    { id: "blender", label: "Blender Pipeline" },
    { id: "audio", label: "Spatial Audio" },
  ];

  return (
    <div className="min-h-screen bg-[#090D16] text-slate-100">
      {/* Top Bar: strict 3-zone contract */}
      <header className="border-b border-slate-800 bg-[#0B101B]">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-6 py-3.5">
          {/* Zone 1: Single-element Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab("storyboard")}
            className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          >
            Dragon 9 Forge
          </button>

          {/* Zone 2: 4 clean single-line navigation links */}
          <nav
            aria-label="Studio workspaces"
            className="flex items-center gap-6 overflow-x-auto text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? "border-cyan-400 text-slate-100"
                      : "border-transparent text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <button
            type="button"
            onClick={handleTopPrimaryAction}
            disabled={!selectedShot}
            className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-400 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {selectedShot
              ? `Queue Shot ${String(selectedShot.shotNumber).padStart(2, "0")}`
              : "Queue Shot"}
          </button>
        </div>
      </header>

      {topActionStatus && (
        <div className="border-b border-rose-900/60 bg-rose-950/40 px-6 py-2 text-center text-xs text-rose-200">
          {topActionStatus}
        </div>
      )}

      {shots.length > 0 && (
        <TimelineBar
          shots={shots}
          selectedShotId={selectedShotId}
          onSelectShot={(id) => setSelectedShotId(id)}
          jobsByShotId={jobsByShotId}
        />
      )}

      {loadingShots ? (
        <div className="mx-auto max-w-[1440px] px-6 py-16">
          <div className="h-96 animate-pulse rounded-xl border border-slate-800 bg-[#111827]" />
        </div>
      ) : loadError ? (
        <div className="mx-auto max-w-[1440px] px-6 py-16">
          <div className="rounded-xl border border-rose-900/60 bg-rose-950/30 p-6 text-sm text-rose-200">
            <div>{loadError}</div>
            <button
              type="button"
              onClick={fetchShots}
              className="mt-4 rounded-lg bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-950"
            >
              Retry Load
            </button>
          </div>
        </div>
      ) : !selectedShot ? (
        <div className="mx-auto max-w-[1440px] px-6 py-16 text-center text-sm text-slate-400">
          No shots found in data/shots.json.
        </div>
      ) : (
        <main>
          {activeTab === "storyboard" && (
            <StoryboardWorkspace
              shots={shots}
              selectedShot={selectedShot}
              onSelectShot={setSelectedShotId}
              onSaveShot={handleSaveShot}
              onQueueRender={handleQueueRender}
              onOpenAudioForShot={(shotId) => {
                setSelectedShotId(shotId);
                setActiveTab("audio");
              }}
              jobsByShotId={jobsByShotId}
            />
          )}

          {activeTab === "queue" && (
            <RenderQueueWorkspace
              shots={shots}
              queueData={queueData}
              loading={loadingQueue}
              onRefresh={fetchQueue}
              onQueueBatch={handleQueueBatch}
              onRetryJob={handleRetryJob}
              onDeleteJob={handleDeleteJob}
            />
          )}

          {activeTab === "blender" && (
            <BlenderPipelineWorkspace
              shots={shots}
              selectedShot={selectedShot}
            />
          )}

          {activeTab === "audio" && (
            <SpatialAudioWorkspace
              shots={shots}
              selectedShot={selectedShot}
              onSelectShot={setSelectedShotId}
            />
          )}
        </main>
      )}
    </div>
  );
}
