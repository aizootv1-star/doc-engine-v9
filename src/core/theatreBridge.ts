/**
 * React-19-Safe Imperative Bridge to `@theatre/core@0.7.2` (`theatreBridge.ts`).
 *
 * Intentionally avoids `@theatre/r3f` because `@theatre/r3f@0.7.2` requires
 * `@react-three/fiber@^8.13.6`, which conflicts with our R3F `9.8.2` + React 19 stack.
 *
 * Use desktop Theatre Studio (optional dev tool) to author keyframes and export `state.json`,
 * then sample values deterministically per Remotion frame via `sheet.sequence.position = frame / fps`.
 */

import { getProject, types, type IProject, type ISheet, type ISheetObject } from "@theatre/core";

export { types };

export interface TheatreSheetHandle {
  project: IProject;
  sheet: ISheet;
  seekFrame: (frame: number, fps: number) => void;
  getObject: <T extends Record<string, any>>(key: string, props: T) => ISheetObject<T>;
}

const _projectCache = new Map<string, IProject>();

/**
 * Load or reuse a Theatre.js project backed by an exported `state.json` keyframe sheet.
 * Zero Studio UI overhead in production renders.
 */
export function openTheatreSheet(
  projectId: string,
  sheetId: string,
  exportedState?: Record<string, unknown>,
): TheatreSheetHandle {
  let project = _projectCache.get(projectId);
  if (!project) {
    project = exportedState
      ? getProject(projectId, { state: exportedState as any })
      : getProject(projectId);
    _projectCache.set(projectId, project);
  }
  const sheet = project.sheet(sheetId);

  return {
    project,
    sheet,
    seekFrame: (frame: number, fps: number) => {
      sheet.sequence.position = Math.max(0, frame) / Math.max(1, fps);
    },
    getObject: <T extends Record<string, any>>(key: string, props: T) =>
      sheet.object(key, props),
  };
}
