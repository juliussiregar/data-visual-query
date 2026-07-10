export type GridDensity = "compact" | "normal" | "relaxed";

export const GRID_DENSITY_OPTIONS: { id: GridDensity; label: string }[] = [
  { id: "compact", label: "Rapat" },
  { id: "normal", label: "Normal" },
  { id: "relaxed", label: "Longgar" },
];

export function normalizeGridDensity(density?: GridDensity | null): GridDensity {
  if (density === "compact" || density === "relaxed") return density;
  return "normal";
}

export function gridGapClass(density?: GridDensity | null): string {
  switch (normalizeGridDensity(density)) {
    case "compact":
      return "gap-2";
    case "relaxed":
      return "gap-5";
    default:
      return "gap-3";
  }
}

export function overviewRowSpacing(density?: GridDensity | null): string {
  switch (normalizeGridDensity(density)) {
    case "compact":
      return "space-y-2";
    case "relaxed":
      return "space-y-5";
    default:
      return "space-y-3";
  }
}

export function overviewRootSpacing(density?: GridDensity | null): string {
  switch (normalizeGridDensity(density)) {
    case "compact":
      return "space-y-3";
    case "relaxed":
      return "space-y-6";
    default:
      return "space-y-5";
  }
}
