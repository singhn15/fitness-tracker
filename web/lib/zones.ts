/** Heart rate zones, easiest first. Adjacent colors are checked for color-blind readers. */
export const ZONES = [
  { name: "Zone 1", label: "Very light", color: "#8b93a1", use: "Warming up, cooling down, recovery" },
  { name: "Zone 2", label: "Easy", color: "var(--color-blue)", use: "Most of your running. You can talk in full sentences" },
  { name: "Zone 3", label: "Steady", color: "var(--color-aqua)", use: "Moderate effort. Talking comes in short phrases" },
  { name: "Zone 4", label: "Threshold", color: "var(--color-yellow)", use: "Tempo runs. A few words at a time" },
  { name: "Zone 5", label: "Maximum", color: "#e24d8b", use: "Short, hard intervals. No talking" },
] as const;

/** "135 to 148 bpm". `floors` are the lowest heart rates of zones 1 to 5. */
export function zoneRange(floors: number[], index: number, maxHr?: number): string {
  if (index < floors.length - 1) return `${floors[index]} to ${floors[index + 1] - 1} bpm`;
  return maxHr && maxHr > floors[index] ? `${floors[index]} to ${maxHr} bpm` : `${floors[index]} bpm and up`;
}
