import { useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import type { Shot } from "../types";
import { VISUAL_THEMES } from "../constants";

interface BlenderPipelineWorkspaceProps {
  shots: Shot[];
  selectedShot: Shot;
}

export function BlenderPipelineWorkspace({
  shots,
  selectedShot,
}: BlenderPipelineWorkspaceProps) {
  const [resolution, setResolution] = useState<"1080" | "4k">("1080");
  const [fps, setFps] = useState<number>(25);
  const [frames, setFrames] = useState<number>(200);
  const [outDir, setOutDir] = useState<string>("/tmp/free_scenes");

  const [queuePath, setQueuePath] = useState<string>(
    "/media/single_terror_bite/studio_media_archive/video/seedance_renders/render_queue.json"
  );
  const [masterOut, setMasterOut] = useState<string>(
    "/media/single_terror_bite/studio_media_archive/video/super_puff_master.mp4"
  );
  const [fadeFrames, setFadeFrames] = useState<number>(8);
  const [includeTitles, setIncludeTitles] = useState<boolean>(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const freeScenesCmd = `blender -b --python scripts/blender_free_scenes.py -- --shots data/shots.json --outdir ${outDir} --fps ${fps} --frames ${frames} --res ${resolution}`;

  const assembleCmd = `blender -b --python scripts/blender_assemble.py -- --queue ${queuePath} --out ${masterOut} --fps ${fps}${fadeFrames > 0 ? ` --fade ${fadeFrames}` : ""}${includeTitles ? " --titles" : ""}`;

  const shotPassCmd = `blender -b --python scripts/blender_assemble.py -- --shot-py Dragon9_Shot${selectedShot.shotNumber}_Blender3D.py --out shot${selectedShot.shotNumber}_pass.mp4 --render 1-${frames}`;

  const copyCommand = async (id: string, cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-100">
            Blender 3D & Headless Master Assembly
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Zero-cost EEVEE Next procedural scene rendering for all 18 shots and VSE timeline compilation into the 18-minute master MP4.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/blender/script/blender_free_scenes.py"
            download="blender_free_scenes.py"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5 text-cyan-400" />
            blender_free_scenes.py
          </a>
          <a
            href="/api/blender/script/blender_assemble.py"
            download="blender_assemble.py"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5 text-cyan-400" />
            blender_assemble.py
          </a>
          <a
            href="/api/blender/script/shots.json"
            download="shots.json"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5 text-slate-400" />
            shots.json
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Procedural Free Scenes Renderer */}
        <section className="rounded-xl border border-slate-800 bg-[#111827] p-6 lg:col-span-6">
          <h2 className="text-base font-semibold text-slate-100">
            01. Procedural Blender Scene Renderer
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Renders all {shots.length} shots locally with Super Puff rig, wings, back spikes, starfield, volumetric fog, reflective neon grid, and compositor glare.
          </p>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs text-slate-300">
                Resolution
              </span>
              <select
                value={resolution}
                onChange={(e) => setResolution(e.target.value as "1080" | "4k")}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
              >
                <option value="1080">1920x1080 (EEVEE Next)</option>
                <option value="4k">3840x2160 (4K UHD)</option>
              </select>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs text-slate-300">
                Frame Rate (FPS)
              </span>
              <select
                value={fps}
                onChange={(e) => setFps(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
              >
                <option value={24}>24 fps</option>
                <option value={25}>25 fps</option>
                <option value={30}>30 fps</option>
                <option value={60}>60 fps</option>
              </select>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs text-slate-300">
                Frames per Shot
              </span>
              <input
                type="number"
                min={25}
                max={1500}
                value={frames}
                onChange={(e) => setFrames(Number(e.target.value) || 200)}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs text-slate-300">
                Output Directory
              </span>
              <input
                type="text"
                value={outDir}
                onChange={(e) => setOutDir(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </label>
          </div>

          <div className="mt-5">
            <div className="mb-1.5 flex items-center justify-between text-xs text-slate-400">
              <span>CLI Command</span>
              <button
                type="button"
                onClick={() => copyCommand("free", freeScenesCmd)}
                className="inline-flex items-center gap-1 text-cyan-400 hover:text-cyan-300"
              >
                {copiedId === "free" ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Command
                  </>
                )}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-[#090D16] p-3 font-mono text-xs leading-relaxed text-slate-200">
              {freeScenesCmd}
            </pre>
          </div>

          {/* Single-shot Pass */}
          <div className="mt-6 border-t border-slate-800 pt-5">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">
                Single-Shot Pass (Shot {String(selectedShot.shotNumber).padStart(2, "0")})
              </span>
              <a
                href={`/api/blender/shot-pass/${selectedShot.id}`}
                download={`Dragon9_Shot${selectedShot.shotNumber}_Blender3D.py`}
                className="text-xs text-cyan-400 hover:underline"
              >
                Download Shot .py
              </a>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#090D16] p-3">
              <code className="overflow-x-auto font-mono text-[11px] text-slate-300">
                {shotPassCmd}
              </code>
              <button
                type="button"
                onClick={() => copyCommand("shot", shotPassCmd)}
                className="shrink-0 text-slate-400 hover:text-cyan-300"
                title="Copy single-shot command"
              >
                {copiedId === "shot" ? (
                  <Check className="h-4 w-4 text-emerald-400" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </section>

        {/* Right: Headless VSE Master Assembler */}
        <section className="rounded-xl border border-slate-800 bg-[#111827] p-6 lg:col-span-6">
          <h2 className="text-base font-semibold text-slate-100">
            02. Headless Master Timeline Assembler
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Compiles finished Seedance MP4s from <code className="font-mono">render_queue.json</code> into the 18-minute H.264 master with crossfades and title card.
          </p>

          <div className="mt-5 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-xs text-slate-300">
                Render Queue JSON Path
              </span>
              <input
                type="text"
                value={queuePath}
                onChange={(e) => setQueuePath(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs text-slate-300">
                Master Output MP4 Path
              </span>
              <input
                type="text"
                value={masterOut}
                onChange={(e) => setMasterOut(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </label>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-xs text-slate-300">
                  Crossfade Overlap (frames)
                </span>
                <input
                  type="number"
                  min={0}
                  max={48}
                  value={fadeFrames}
                  onChange={(e) => setFadeFrames(Number(e.target.value) || 0)}
                  className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
              </label>

              <label className="flex items-center gap-2.5 pt-6 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={includeTitles}
                  onChange={(e) => setIncludeTitles(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-700 bg-[#090D16] accent-cyan-500"
                />
                Include Sovereign Title Card (--titles)
              </label>
            </div>
          </div>

          <div className="mt-5">
            <div className="mb-1.5 flex items-center justify-between text-xs text-slate-400">
              <span>CLI Command</span>
              <button
                type="button"
                onClick={() => copyCommand("assemble", assembleCmd)}
                className="inline-flex items-center gap-1 text-cyan-400 hover:text-cyan-300"
              >
                {copiedId === "assemble" ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Command
                  </>
                )}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-[#090D16] p-3 font-mono text-xs leading-relaxed text-slate-200">
              {assembleCmd}
            </pre>
          </div>

          {/* Blender Theme Palette Reference */}
          <div className="mt-6 border-t border-slate-800 pt-5">
            <h3 className="mb-3 text-xs font-semibold text-slate-200">
              Scene Theme Lighting & Shader Palettes
            </h3>
            <div className="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-[#090D16]">
              {Object.entries(VISUAL_THEMES).map(([key, theme]) => (
                <div
                  key={key}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-3 w-3 rounded-sm"
                      style={{ backgroundColor: theme.primaryHex }}
                    />
                    <span
                      className="h-3 w-3 rounded-sm"
                      style={{ backgroundColor: theme.secondaryHex }}
                    />
                    <span className="font-medium text-slate-200">
                      {theme.label}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-slate-400">
                    {theme.primaryRgb} · {theme.secondaryRgb}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
