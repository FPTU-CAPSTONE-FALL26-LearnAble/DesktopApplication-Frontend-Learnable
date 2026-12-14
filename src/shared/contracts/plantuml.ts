import { z } from "zod";

/**
 * Drawing a PlantUML answer as a diagram preview. The exam window may not reach the PlantUML server while restricted,
 * so main draws it: the renderer hands over the source only, never a URL. Main sends the source to the PlantUML server
 * configured at build time (`VITE_PLANTUML_URL`); with none configured, no answer leaves the computer and the exam
 * shows the workspace without a preview.
 */
export const MAX_PLANTUML_SOURCE = 64 * 1024;

export const plantUmlRenderRequestSchema = z.object({ source: z.string().min(1).max(MAX_PLANTUML_SOURCE) }).strict();
export type PlantUmlRenderRequest = z.infer<typeof plantUmlRenderRequestSchema>;

/**
 * `ok`: the diagram as SVG text, shown as an image and never inlined. `error`: a syntax error; `line` is 1-based when
 * the server knows it. `unavailable`: no server configured or reachable, or the request was refused.
 */
export type PlantUmlRenderResponse =
  | { status: "ok"; svg: string }
  | { status: "error"; line: number | null; message: string }
  | { status: "unavailable" };

export interface PlantUmlApi {
  /** Whether a PlantUML server is configured, so the exam can offer a preview at all. */
  enabled(): Promise<boolean>;
  render(request: PlantUmlRenderRequest): Promise<PlantUmlRenderResponse>;
}

export const PLANTUML_IPC = { enabled: "plantuml:enabled", render: "plantuml:render" } as const;
