import { useState } from "react";
import { Play, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import type { QueueResponse, Shot } from "../types";
import { ACTS } from "../constants";

interface RenderQueueWorkspaceProps {
  shots: Shot[];
  queueData: QueueResponse | null;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onQueueBatch: (
    targetShots: Shot[],
    durationSec: number,
    aspectRatio: string
  ) => Promise<void>;
  onRetryJob: (shotId: string) => Promise<void>;
  onDeleteJob: (shotId: string) => Promise<void>;
}

const STATUS_BADGES: Record<
  string,
  { label: string; className: string }
> = {
  done: { label: "Rendered", className: "text-emerald-400" },
  rendering: { label: "Rendering", className: "text-amber-400" },
  queued: { label: "Queued", className: "text-cyan-400" },
  retry: { label: "Retrying", className: "text-amber-300" },
  failed: { label: "Failed", className: "text-rose-400" },
};

export function RenderQueueWorkspace({
  shots,
  queueData,
  loading,
  onRefresh,
  onQueueBatch,
  onRetryJob,
  onDeleteJob,
}: RenderQueueWorkspaceProps) {
  const [batchTarget, setBatchTarget] = useState<string>("all");
  const [batchDuration, setBatchDuration] = useState<number>(5);
  const [batchAspect, setBatchAspect] = useState<string>("16:9");
  const [batchSubmitting, setBatchSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [previewShotId, setPreviewShotId] = useState<string | null>(null);

  const handleBatchQueue = async () => {
    setBatchSubmitting(true);
    setActionError(null);
    try {
      const targetShots =
        batchTarget === "all"
          ? shots
          : shots.filter((s) => s.actId === batchTarget);
      await onQueueBatch(targetShots, batchDuration, batchAspect);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Batch queue request failed"
      );
    } finally {
      setBatchSubmitting(false);
    }
  };

  const handleRetry = async (shotId: string) => {
    setActionError(null);
    try {
      await onRetryJob(shotId);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to retry render job"
      );
    }
  };

  const handleDelete = async (shotId: string) => {
    setActionError(null);
    try {
      await onDeleteJob(shotId);
      if (previewShotId === shotId) {
        setPreviewShotId(null);
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to remove render job"
      );
    }
  };

  const summary = queueData?.summary || {
    total: 0,
    done: 0,
    rendering: 0,
    queued: 0,
    failed: 0,
  };

  const jobs = queueData?.jobs || [];

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-100">
            Seedance 2.5 Video Render Queue
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>
              Provider:{" "}
              <strong className="font-medium text-slate-200">
                {queueData?.activeProvider === "fal"
                  ? "fal.ai Queue API"
                  : queueData?.activeProvider === "ark"
                    ? "BytePlus ARK"
                    : "Not Configured"}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{queueData?.modelId || "—"}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              Output: {queueData?.outputDir || "—"}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
          />
          Refresh Queue
        </button>
      </div>

      {!queueData?.providerConfigured && (
        <div className="mb-6 rounded-xl border border-amber-900/60 bg-amber-950/30 p-4 text-sm text-amber-200">
          Set <code className="font-mono text-xs">FAL_KEY</code> or{" "}
          <code className="font-mono text-xs">ARK_API_KEY</code> in your server
          environment to dispatch cloud video inference jobs. For zero-cost
          local 3D rendering, switch to the Blender Pipeline workspace.
        </div>
      )}

      {actionError && (
        <div className="mb-6 rounded-xl border border-rose-900/60 bg-rose-950/30 p-4 text-sm text-rose-200">
          {actionError}
        </div>
      )}

      {/* Queue Summary Strip */}
      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-5">
        {[
          { label: "Total Jobs", value: summary.total, color: "text-slate-100" },
          { label: "Rendered", value: summary.done, color: "text-emerald-400" },
          {
            label: "Rendering",
            value: summary.rendering,
            color: "text-amber-400",
          },
          { label: "Queued", value: summary.queued, color: "text-cyan-400" },
          { label: "Failed", value: summary.failed, color: "text-rose-400" },
        ].map((metric) => (
          <div
            key={metric.label}
            className="rounded-xl border border-slate-800 bg-[#111827] px-4 py-3.5"
          >
            <div className="text-xs text-slate-400">{metric.label}</div>
            <div
              className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${metric.color}`}
            >
              {metric.value}
            </div>
          </div>
        ))}
      </div>

      {/* Batch Queue Controls */}
      <div className="mb-6 flex flex-wrap items-end gap-4 rounded-xl border border-slate-800 bg-[#111827] p-5">
        <label className="block min-w-[200px] flex-1">
          <span className="mb-1.5 block text-xs font-medium text-slate-300">
            Batch Scope
          </span>
          <select
            value={batchTarget}
            onChange={(e) => setBatchTarget(e.target.value)}
            className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
          >
            <option value="all">All 18 Shots (18:00 Master)</option>
            {ACTS.map((act) => (
              <option key={act.id} value={act.id}>
                {act.title} ({act.timeRange})
              </option>
            ))}
          </select>
        </label>

        <label className="block w-36">
          <span className="mb-1.5 block text-xs font-medium text-slate-300">
            Clip Duration
          </span>
          <select
            value={batchDuration}
            onChange={(e) => setBatchDuration(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
          >
            <option value={5}>5 sec</option>
            <option value={8}>8 sec</option>
            <option value={10}>10 sec</option>
          </select>
        </label>

        <label className="block w-36">
          <span className="mb-1.5 block text-xs font-medium text-slate-300">
            Aspect Ratio
          </span>
          <select
            value={batchAspect}
            onChange={(e) => setBatchAspect(e.target.value)}
            className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
          >
            <option value="16:9">16:9</option>
            <option value="9:16">9:16</option>
            <option value="1:1">1:1</option>
          </select>
        </label>

        <button
          type="button"
          onClick={handleBatchQueue}
          disabled={batchSubmitting}
          className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {batchSubmitting ? "Queueing..." : "Queue Batch Render"}
        </button>
      </div>

      {/* Video Player Preview when a completed job is selected */}
      {previewShotId && (
        <div className="mb-6 rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              Rendered Clip Preview ({previewShotId})
            </h2>
            <button
              type="button"
              onClick={() => setPreviewShotId(null)}
              className="text-xs text-slate-400 hover:text-slate-200"
            >
              Close Preview
            </button>
          </div>
          <video
            key={previewShotId}
            src={`/api/seedance/video/${previewShotId}`}
            controls
            autoPlay
            className="max-h-[420px] w-full rounded-lg bg-black"
          />
        </div>
      )}

      {/* Render Jobs Table */}
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#111827]">
        {jobs.length === 0 ? (
          <div className="p-10 text-center">
            <div className="text-sm font-medium text-slate-200">
              Render queue is empty
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Select a shot in the Storyboard workspace or submit a batch above
              to queue MP4 renders.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0D1320] text-slate-400">
                  <th className="px-4 py-3 font-medium">Shot</th>
                  <th className="px-4 py-3 font-medium">Title</th>
                  <th className="px-4 py-3 font-medium">Spec</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Size</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {jobs.map((job) => {
                  const statusMeta = STATUS_BADGES[job.status] || {
                    label: job.status,
                    className: "text-slate-300",
                  };
                  return (
                    <tr
                      key={job.shotId}
                      className="hover:bg-slate-800/30"
                    >
                      <td className="px-4 py-3 font-mono tabular-nums text-cyan-400">
                        {String(job.order).padStart(2, "0")}
                      </td>
                      <td className="max-w-[300px] px-4 py-3">
                        <div className="truncate font-medium text-slate-100">
                          {job.shotTitle}
                        </div>
                        {job.lastError && (
                          <div className="mt-0.5 truncate text-[11px] text-rose-400">
                            {job.lastError}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-400">
                        {job.durationSec}s · {job.aspectRatio}
                      </td>
                      <td className={`px-4 py-3 font-medium ${statusMeta.className}`}>
                        {statusMeta.label}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300">
                        {job.bytes
                          ? `${(job.bytes / 1e6).toFixed(1)} MB`
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {job.status === "done" && (
                            <button
                              type="button"
                              onClick={() => setPreviewShotId(job.shotId)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                            >
                              <Play className="h-3 w-3 text-emerald-400" />
                              Play
                            </button>
                          )}
                          {(job.status === "failed" ||
                            job.status === "retry") && (
                            <button
                              type="button"
                              onClick={() => handleRetry(job.shotId)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                            >
                              <RotateCcw className="h-3 w-3 text-cyan-400" />
                              Retry
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDelete(job.shotId)}
                            title="Remove job from queue"
                            className="inline-flex items-center rounded-md border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
