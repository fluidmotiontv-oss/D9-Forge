import type { ActDefinition, VisualTheme } from "./types";

export const ACTS: ActDefinition[] = [
  {
    id: "act-01",
    title: "Act I: Cosmic Bodega",
    subtitle: "Neon Deli & Dimensional Dial",
    timeRange: "00:00 – 04:30",
    theme: "bodega",
  },
  {
    id: "act-02",
    title: "Act II: Slipstream",
    subtitle: "Mercury Hoverboard & Drone Escape",
    timeRange: "04:30 – 09:00",
    theme: "slipstream",
  },
  {
    id: "act-03",
    title: "Act III: Shrine",
    subtitle: "Fiber-Optic Bamboo & Aegis Shield",
    timeRange: "09:00 – 13:30",
    theme: "shrine",
  },
  {
    id: "act-04",
    title: "Act IV: Singularity",
    subtitle: "Quantum Pawn Shop & Bernoulli Vortex",
    timeRange: "13:30 – 18:00",
    theme: "singularity",
  },
];

export const VISUAL_THEMES: Record<
  VisualTheme,
  {
    label: string;
    primaryHex: string;
    secondaryHex: string;
    worldHex: string;
    primaryRgb: string;
    secondaryRgb: string;
    worldRgb: string;
  }
> = {
  bodega: {
    label: "Cosmic Bodega",
    primaryHex: "#00F2FF",
    secondaryHex: "#B026FF",
    worldHex: "#03040D",
    primaryRgb: "(0.00, 0.95, 1.00)",
    secondaryRgb: "(0.69, 0.15, 1.00)",
    worldRgb: "(0.012, 0.014, 0.050)",
  },
  slipstream: {
    label: "Skyline Slipstream",
    primaryHex: "#6633FF",
    secondaryHex: "#00D9FF",
    worldHex: "#03020E",
    primaryRgb: "(0.40, 0.20, 1.00)",
    secondaryRgb: "(0.00, 0.85, 1.00)",
    worldRgb: "(0.010, 0.008, 0.055)",
  },
  shrine: {
    label: "Cyber Shinto Shrine",
    primaryHex: "#FF4799",
    secondaryHex: "#B31AFF",
    worldHex: "#0B0208",
    primaryRgb: "(1.00, 0.28, 0.60)",
    secondaryRgb: "(0.70, 0.10, 1.00)",
    worldRgb: "(0.045, 0.008, 0.032)",
  },
  singularity: {
    label: "Bernoulli Singularity",
    primaryHex: "#F59E0A",
    secondaryHex: "#FF3366",
    worldHex: "#080502",
    primaryRgb: "(0.96, 0.62, 0.04)",
    secondaryRgb: "(1.00, 0.20, 0.40)",
    worldRgb: "(0.032, 0.018, 0.006)",
  },
};

export const TOTAL_TIMELINE_SEC = 1080; // 18 minutes
