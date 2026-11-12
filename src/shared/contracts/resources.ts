import { z } from "zod";

export const blockedKinds = ["navigation", "redirect", "popup", "download", "frame", "request"] as const;
export type BlockedKind = typeof blockedKinds[number];
/** Redacted: `label` is origin and path only, never credentials, query or fragment. */
export interface BlockedResource { id: number; kind: BlockedKind; label: string }
export const openResourceSchema = z.object({ requestId: z.string().uuid(), lockdownId: z.string().uuid(), url: z.string().min(1).max(2048) }).strict();
export const closeResourceSchema = z.object({ requestId: z.string().uuid(), lockdownId: z.string().uuid() }).strict();
export type ResourceResult = { ok: true; open: boolean } | { ok: false; error: "DENIED" | "UNAVAILABLE" };
export interface ResourceApi {
  open(request: z.infer<typeof openResourceSchema>): Promise<ResourceResult>;
  close(request: z.infer<typeof closeResourceSchema>): Promise<ResourceResult>;
  onBlocked(listener: (blocked: BlockedResource) => void): () => void;
}
export const RESOURCE_IPC = { open: "resources:open", close: "resources:close", subscribe: "resources:subscribe", unsubscribe: "resources:unsubscribe", blocked: "resources:blocked" } as const;
