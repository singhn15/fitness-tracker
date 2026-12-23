/** Plain-language descriptions of the formulas in ingest/src/fitness_ingest/derive.py. */

export const READINESS_PARTS = {
  r_hrv: {
    label: "HRV", weight: 35,
    how: "Last night's HRV against your previous 60 days. A normal night scores 75.",
  },
  r_sleep: {
    label: "Sleep", weight: 30,
    how: "Time asleep against Garmin's estimated need. Meeting it scores 100, half of it scores 0.",
  },
  r_rhr: {
    label: "Resting heart rate", weight: 20,
    how: "Today's resting heart rate against your previous 60 days. Lower scores higher.",
  },
  r_load: {
    label: "Training load", weight: 15,
    how: "How this morning's fatigue compares with your fitness.",
  },
} as const;

export type ReadinessPart = keyof typeof READINESS_PARTS;

export const BANDS = [
  { min: 80, label: "Primed", color: "var(--color-good)", advice: "A good day for a hard session." },
  { min: 60, label: "Ready", color: "var(--color-blue)", advice: "Normal training is fine." },
  { min: 40, label: "Take it easier", color: "var(--color-warn)", advice: "Keep the effort light if you train." },
  { min: 0, label: "Recover", color: "var(--color-bad)", advice: "Rest or gentle movement will help most." },
] as const;

export const band = (score: number) => BANDS.find((b) => score >= b.min) ?? BANDS[BANDS.length - 1];

export function readinessReason(parts: Record<ReadinessPart, number | null>): string {
  const low: Record<ReadinessPart, string> = {
    r_hrv: "HRV is below your norm",
    r_sleep: "you slept well short of your need",
    r_rhr: "resting heart rate is above your norm",
    r_load: "you are carrying training fatigue",
  };
  const reasons = (Object.keys(low) as ReadinessPart[])
    .filter((k) => parts[k] != null && parts[k]! < 60)
    .sort((a, b) => parts[a]! - parts[b]!)
    .slice(0, 2)
    .map((k) => low[k]);
  if (!reasons.length) return "Nothing is holding you back today.";
  const text = reasons.join(", and ");
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}

type Side = { name: string; high: string; low: string; unit: string; digits: number };

const SIDES: Record<string, Side> = {
  load: { name: "training load", high: "harder days", low: "lighter days", unit: "", digits: 0 },
  steps: { name: "steps", high: "high-step days", low: "low-step days", unit: " steps", digits: 0 },
  stress_avg: { name: "stress", high: "stressful days", low: "calm days", unit: " points", digits: 1 },
  bed_min: { name: "bedtime", high: "late nights", low: "early nights", unit: " min", digits: 0 },
  sleep_h: { name: "sleep", high: "long nights", low: "short nights", unit: " min", digits: 0 },
  deep_h: { name: "deep sleep", high: "", low: "", unit: " min", digits: 0 },
  sleep_score: { name: "sleep score", high: "", low: "", unit: " points", digits: 1 },
  hrv: { name: "HRV", high: "high-HRV mornings", low: "low-HRV mornings", unit: " ms", digits: 1 },
  rhr: { name: "resting heart rate", high: "", low: "", unit: " bpm", digits: 1 },
};

export type Link = {
  id: string; x: string; y: string; lag: number; expected: number; question: string;
  n: number; rho: number; solid: number; low_mean: number; high_mean: number;
};

export function describeLink(link: Link) {
  const x = SIDES[link.x];
  const y = SIDES[link.y];
  const scale = link.y === "sleep_h" || link.y === "deep_h" ? 60 : 1;
  const strength = Math.abs(link.rho);
  const value = (v: number) =>
    `${v >= 0 ? "+" : "−"}${Math.abs(v * scale).toFixed(y.digits)}${y.unit}`;
  return {
    answer: !link.solid ? "No clear pattern" : Math.sign(link.rho) === link.expected ? "Yes" : "The opposite",
    strength: strength >= 0.4 ? "Strong" : strength >= 0.2 ? "Moderate" : "Weak",
    outcome: y.name,
    rows: [
      { label: `${link.lag ? "After" : "On"} ${x.high}`, value: link.high_mean, text: value(link.high_mean) },
      { label: `${link.lag ? "After" : "On"} ${x.low}`, value: link.low_mean, text: value(link.low_mean) },
    ],
  };
}
