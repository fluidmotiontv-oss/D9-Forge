import type { RenderJob, Shot } from "../types";
import { ACTS, TOTAL_TIMELINE_SEC } from "../constants";

interface TimelineBarProps {
  shots: Shot[];
  selectedShotId: string;
  onSelectShot: (shotId: string) => void;
  jobsByShotId: Record<string, RenderJob>;
}

export function TimelineBar({
  shots,
  selectedShotId,
  onSelectShot,
  jobsByShotId,
}: TimelineBarProps) {
  const selectedShot = shots.find((s) => s.id === selectedShotId);

  return (
    <section className="border-b border-slate-800 bg-[#0D1320] px-6 py-4">
      <div className="mx-auto max-w-[1440px]">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-xs text-slate-400">
            <span className="font-medium text-slate-200">
              Master Sequence Timeline
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">18:00 Total (1080s)</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">18 Shots</span>
          </div>

          {selectedShot && (
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <span className="font-mono tabular-nums text-cyan-400">
                Shot {String(selectedShot.shotNumber).padStart(2, "0")}
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="max-w-[320px] truncate font-medium text-slate-100">
                {selectedShot.title}
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="font-mono tabular-nums text-slate-400">
                {selectedShot.timecode}
              </span>
            </div>
          )}
        </div>

        {/* Proportional 18-minute shot track */}
        <div
          className="flex h-9 w-full overflow-hidden rounded-lg border border-slate-800 bg-[#090D16]"
          role="listbox"
          aria-label="18-minute animation shot timeline"
        >
          {shots.map((shot) => {
            const duration = Math.max(10, shot.timeEndSec - shot.timeStartSec);
            const widthPct = (duration / TOTAL_TIMELINE_SEC) * 100;
            const isSelected = shot.id === selectedShotId;
            const job = jobsByShotId[shot.id];

            let statusColor = "bg-slate-900/90 hover:bg-slate-800 text-slate-400";
            if (isSelected) {
              statusColor = "bg-cyan-500/20 text-cyan-200 ring-1 ring-inset ring-cyan-400";
            } else if (job?.status === "done") {
              statusColor = "bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-300";
            } else if (job?.status === "rendering") {
              statusColor = "bg-amber-950/60 hover:bg-amber-900/60 text-amber-300";
            } else if (job?.status === "failed") {
              statusColor = "bg-rose-950/60 hover:bg-rose-900/60 text-rose-300";
            }

            return (
              <button
                key={shot.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => onSelectShot(shot.id)}
                style={{ width: `${widthPct}%` }}
                title={`Shot ${shot.shotNumber}: ${shot.title} (${shot.timecode})`}
                className={`flex items-center justify-center border-r border-slate-800/80 last:border-r-0 font-mono text-[11px] tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-cyan-400 ${statusColor}`}
              >
                {String(shot.shotNumber).padStart(2, "0")}
              </button>
            );
          })}
        </div>

        {/* Act markers */}
        <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
          {ACTS.map((act) => {
            const actActive = selectedShot?.actId === act.id;
            return (
              <div
                key={act.id}
                className={`flex items-center justify-between text-xs ${
                  actActive ? "text-cyan-300" : "text-slate-500"
                }`}
              >
                <span className="truncate font-medium">{act.title}</span>
                <span className="ml-2 shrink-0 font-mono text-[11px] tabular-nums">
                  {act.timeRange}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
