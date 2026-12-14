import type { VisualModuleId } from "../types/episode.v9";

export function DARK_POLARITY_CHECK(moduleId: VisualModuleId): boolean {
  return moduleId === "PolarityFlipXRay" || moduleId === "GoboDarkDesk";
}
