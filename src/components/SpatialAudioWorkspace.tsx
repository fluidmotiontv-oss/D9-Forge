import { useEffect, useRef, useState } from "react";
import { Play, Square, Volume2 } from "lucide-react";
import type { Shot } from "../types";

interface SpatialAudioWorkspaceProps {
  shots: Shot[];
  selectedShot: Shot;
  onSelectShot: (shotId: string) => void;
}

export function SpatialAudioWorkspace({
  shots,
  selectedShot,
  onSelectShot,
}: SpatialAudioWorkspaceProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [baseHz, setBaseHz] = useState<number>(
    selectedShot.audioFrequencyHz.includes("528") ? 528 : 432
  );
  const [binauralBeatHz, setBinauralBeatHz] = useState<number>(4.5);
  const [subHarmonicMix, setSubHarmonicMix] = useState<number>(0.35);
  const [filterCutoffHz, setFilterCutoffHz] = useState<number>(1200);
  const [masterGain, setMasterGain] = useState<number>(0.25);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const oscLeftRef = useRef<OscillatorNode | null>(null);
  const oscRightRef = useRef<OscillatorNode | null>(null);
  const oscSubRef = useRef<OscillatorNode | null>(null);
  const subGainNodeRef = useRef<GainNode | null>(null);
  const filterNodeRef = useRef<BiquadFilterNode | null>(null);
  const masterGainNodeRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);

  // Sync frequency when user clicks a different shot
  useEffect(() => {
    const hz = selectedShot.audioFrequencyHz.includes("528") ? 528 : 432;
    setBaseHz(hz);
  }, [selectedShot]);

  // Update active Web Audio nodes in real time
  useEffect(() => {
    const ctx = audioCtxRef.current;
    if (!ctx || !isPlaying) return;
    const now = ctx.currentTime;
    oscLeftRef.current?.frequency.setTargetAtTime(baseHz, now, 0.05);
    oscRightRef.current?.frequency.setTargetAtTime(
      baseHz + binauralBeatHz,
      now,
      0.05
    );
    oscSubRef.current?.frequency.setTargetAtTime(baseHz / 4, now, 0.05);
    subGainNodeRef.current?.gain.setTargetAtTime(subHarmonicMix, now, 0.05);
    filterNodeRef.current?.frequency.setTargetAtTime(filterCutoffHz, now, 0.05);
    masterGainNodeRef.current?.gain.setTargetAtTime(masterGain, now, 0.05);
  }, [baseHz, binauralBeatHz, subHarmonicMix, filterCutoffHz, masterGain, isPlaying]);

  const stopAudio = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    try {
      oscLeftRef.current?.stop();
      oscRightRef.current?.stop();
      oscSubRef.current?.stop();
      audioCtxRef.current?.close();
    } catch {
      // ignore teardown error if context already closed
    }
    oscLeftRef.current = null;
    oscRightRef.current = null;
    oscSubRef.current = null;
    audioCtxRef.current = null;
    analyserRef.current = null;
    setIsPlaying(false);
  };

  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, []);

  const drawWaveform = () => {
    const canvas = canvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;

    ctx.fillStyle = "#090D16";
    ctx.fillRect(0, 0, width, height);

    // Subtle grid lines
    ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();

    if (!analyser || !isPlaying) {
      ctx.strokeStyle = "rgba(6, 182, 212, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, height / 2);
      ctx.lineTo(width, height / 2);
      ctx.stroke();
      return;
    }

    const bufferLength = analyser.fftSize;
    const dataArray = new Uint8Array(bufferLength);
    analyser.getByteTimeDomainData(dataArray);

    ctx.strokeStyle = baseHz === 528 ? "#34D399" : "#22D3EE";
    ctx.lineWidth = 2;
    ctx.beginPath();

    const sliceWidth = width / bufferLength;
    let x = 0;
    for (let i = 0; i < bufferLength; i++) {
      const v = dataArray[i] / 128.0;
      const y = (v * height) / 2;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      x += sliceWidth;
    }
    ctx.lineTo(width, height / 2);
    ctx.stroke();

    rafRef.current = requestAnimationFrame(drawWaveform);
  };

  useEffect(() => {
    drawWaveform();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, baseHz]);

  const startAudio = async () => {
    stopAudio();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    audioCtxRef.current = ctx;

    const merger = ctx.createChannelMerger(2);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = filterCutoffHz;

    const master = ctx.createGain();
    master.gain.value = masterGain;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;

    const oscL = ctx.createOscillator();
    oscL.type = "sine";
    oscL.frequency.value = baseHz;

    const oscR = ctx.createOscillator();
    oscR.type = "sine";
    oscR.frequency.value = baseHz + binauralBeatHz;

    const oscSub = ctx.createOscillator();
    oscSub.type = "triangle";
    oscSub.frequency.value = baseHz / 4;

    const subGain = ctx.createGain();
    subGain.gain.value = subHarmonicMix;

    oscL.connect(merger, 0, 0);
    oscR.connect(merger, 0, 1);
    oscSub.connect(subGain);
    subGain.connect(merger, 0, 0);
    subGain.connect(merger, 0, 1);

    merger.connect(filter);
    filter.connect(master);
    master.connect(analyser);
    analyser.connect(ctx.destination);

    oscL.start();
    oscR.start();
    oscSub.start();

    oscLeftRef.current = oscL;
    oscRightRef.current = oscR;
    oscSubRef.current = oscSub;
    subGainNodeRef.current = subGain;
    filterNodeRef.current = filter;
    masterGainNodeRef.current = master;
    analyserRef.current = analyser;

    setIsPlaying(true);
  };

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-100">
            Solfeggio Spatial Audio Synthesizer
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Real-time 432Hz and 528Hz binaural carrier engine synced to each shot cue and performance dialogue.
          </p>
        </div>

        <button
          type="button"
          onClick={isPlaying ? stopAudio : startAudio}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
            isPlaying
              ? "bg-rose-600 text-white hover:bg-rose-500"
              : "bg-cyan-500 text-slate-950 hover:bg-cyan-400"
          }`}
        >
          {isPlaying ? (
            <>
              <Square className="h-4 w-4" />
              Stop Audio Engine
            </>
          ) : (
            <>
              <Play className="h-4 w-4" />
              Start Audio Engine
            </>
          )}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Oscilloscope & Controls */}
        <div className="space-y-6 lg:col-span-7">
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#111827] p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Volume2 className="h-4 w-4 text-cyan-400" />
                <span className="font-medium text-slate-200">
                  Oscilloscope Time-Domain Monitor
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-cyan-300">
                  {baseHz}Hz / {(baseHz + binauralBeatHz).toFixed(1)}Hz
                </span>
              </div>
              <span className="font-mono text-xs tabular-nums text-slate-400">
                {isPlaying ? "Audio Active" : "Standby"}
              </span>
            </div>
            <canvas
              ref={canvasRef}
              width={720}
              height={220}
              className="h-52 w-full rounded-lg border border-slate-800 bg-[#090D16]"
            />
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#111827] p-6">
            <h2 className="mb-4 text-sm font-semibold text-slate-100">
              Harmonic Tuning Parameters
            </h2>

            <div className="mb-6 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setBaseHz(432)}
                className={`rounded-lg px-4 py-2 font-mono text-xs font-medium tabular-nums transition-colors ${
                  baseHz === 432
                    ? "bg-cyan-500 text-slate-950"
                    : "border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                }`}
              >
                432Hz Theta Grounding
              </button>
              <button
                type="button"
                onClick={() => setBaseHz(528)}
                className={`rounded-lg px-4 py-2 font-mono text-xs font-medium tabular-nums transition-colors ${
                  baseHz === 528
                    ? "bg-emerald-500 text-slate-950"
                    : "border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                }`}
              >
                528Hz Solfeggio Harmonic
              </button>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>Binaural Detune (L/R Offset)</span>
                  <span className="font-mono tabular-nums text-cyan-400">
                    {binauralBeatHz.toFixed(1)} Hz
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={12}
                  step={0.5}
                  value={binauralBeatHz}
                  onChange={(e) => setBinauralBeatHz(Number(e.target.value))}
                  className="w-full accent-cyan-400"
                />
              </label>

              <label className="block space-y-1.5">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>Sub-Bass Octave ({(baseHz / 4).toFixed(0)} Hz)</span>
                  <span className="font-mono tabular-nums text-cyan-400">
                    {Math.round(subHarmonicMix * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.8}
                  step={0.05}
                  value={subHarmonicMix}
                  onChange={(e) => setSubHarmonicMix(Number(e.target.value))}
                  className="w-full accent-cyan-400"
                />
              </label>

              <label className="block space-y-1.5">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>Lowpass Filter Cutoff</span>
                  <span className="font-mono tabular-nums text-cyan-400">
                    {filterCutoffHz} Hz
                  </span>
                </div>
                <input
                  type="range"
                  min={180}
                  max={3600}
                  step={20}
                  value={filterCutoffHz}
                  onChange={(e) => setFilterCutoffHz(Number(e.target.value))}
                  className="w-full accent-cyan-400"
                />
              </label>

              <label className="block space-y-1.5">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>Master Output Gain</span>
                  <span className="font-mono tabular-nums text-cyan-400">
                    {Math.round(masterGain * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={0.6}
                  step={0.05}
                  value={masterGain}
                  onChange={(e) => setMasterGain(Number(e.target.value))}
                  className="w-full accent-cyan-400"
                />
              </label>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#111827] p-6">
            <div className="mb-2 flex items-center gap-2 text-xs text-slate-400">
              <span className="font-mono tabular-nums text-cyan-400">
                Shot {String(selectedShot.shotNumber).padStart(2, "0")}
              </span>
              <span aria-hidden="true">·</span>
              <span>{selectedShot.audioTrackName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {selectedShot.audioFrequencyHz}
              </span>
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              {selectedShot.title}
            </h3>
            <p className="mt-2 text-sm text-slate-300">
              {selectedShot.musicMood}
            </p>
            <div className="mt-4 border-t border-slate-800 pt-4">
              <div className="text-xs font-medium text-slate-400">
                Performance Dialogue
              </div>
              <p className="mt-1 text-sm text-slate-100">
                "{selectedShot.performanceDialogue}"
              </p>
              <div className="mt-2 text-xs text-slate-400">
                Delivery: {selectedShot.deliveryNotes}
              </div>
            </div>
          </div>
        </div>

        {/* Right: 18-Shot Audio Cue Sheet */}
        <div className="rounded-xl border border-slate-800 bg-[#111827] lg:col-span-5">
          <div className="border-b border-slate-800 px-5 py-4">
            <h2 className="text-sm font-semibold text-slate-100">
              18-Shot Audio Cue Sheet
            </h2>
          </div>
          <div className="max-h-[600px] divide-y divide-slate-800/80 overflow-y-auto">
            {shots.map((shot) => {
              const active = shot.id === selectedShot.id;
              return (
                <button
                  key={shot.id}
                  type="button"
                  onClick={() => onSelectShot(shot.id)}
                  className={`flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors ${
                    active
                      ? "bg-cyan-500/10 text-slate-100"
                      : "hover:bg-slate-800/40 text-slate-300"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span className="font-mono tabular-nums text-cyan-400">
                        {String(shot.shotNumber).padStart(2, "0")}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {shot.timecode}
                      </span>
                    </div>
                    <div className="truncate text-sm font-medium text-slate-100">
                      {shot.audioTrackName}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-xs tabular-nums text-slate-300">
                    {shot.audioFrequencyHz}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
