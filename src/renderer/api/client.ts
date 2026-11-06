import { z } from "zod";
import { tokenStore } from "@/lib/auth/tokenStore";

/** Client HTTP của riêng desktop (§10 — mỗi repo tự sở hữu data layer). */

export type ApiError = (
  | { kind: "network" }
  | { kind: "unauthorized" }
  | { kind: "not_found" }
  | { kind: "server"; status: number }
  | { kind: "parse" }
  | { kind: "forbidden" }
  | { kind: "validation" }
  | { kind: "storage" }) & { status?: number; code?: string; errors?: string[] };

const envelopeSchema = z.object({
  success: z.boolean(), message: z.string(), data: z.unknown(),
  errors: z.array(z.string()).nullable(),
  code: z.string().optional(),
});

let authenticationRejected: ((token: string) => void) | undefined;
export function onAuthenticationRejected(handler: (token: string) => void): void {
  authenticationRejected = handler;
}

export class ApiFailure extends Error {
  constructor(public readonly detail: ApiError) {
    super(`api:${detail.kind}`);
    this.name = "ApiFailure";
  }
}

const BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";

export async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  init?: RequestInit & { json?: unknown; envelope?: boolean; token?: string | null },
): Promise<T> {
  const { json, envelope = false, token: suppliedToken, ...rest } = init ?? {};
  let token: string | null;
  try { token = suppliedToken !== undefined ? suppliedToken : await tokenStore.get(); }
  catch { throw new ApiFailure({ kind: "storage" }); }

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      ...rest,
      headers: {
        ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...rest.headers,
      },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiFailure({ kind: "network" });
  }

  if (res.status === 401 && token && suppliedToken === undefined) authenticationRejected?.(token);

  if (!res.ok) {
    let metadata: { code?: string; errors?: string[] } = {};
    try {
      const failure = envelopeSchema.safeParse(await res.json());
      if (failure.success) metadata = { code: failure.data.code ?? failure.data.errors?.find((value) => /^[A-Z][A-Z0-9_]+$/.test(value)), errors: failure.data.errors ?? undefined };
    } catch { /* JWT challenges may have no response body. Preserve the HTTP status. */ }
    const kind = res.status === 401 ? "unauthorized" : res.status === 403 ? "forbidden"
      : res.status === 404 ? "not_found" : res.status === 400 ? "validation" : "server";
    throw new ApiFailure({ kind, status: res.status, ...metadata });
  }

  if (res.status === 204) {
    const empty = schema.safeParse(undefined);
    if (envelope || !empty.success) throw new ApiFailure({ kind: "parse", status: res.status });
    return empty.data;
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new ApiFailure({ kind: "parse", status: res.status });
  }

  if (envelope) {
    const decoded = envelopeSchema.safeParse(data);
    if (!decoded.success || !decoded.data.success || !("data" in decoded.data)) throw new ApiFailure({ kind: "parse", status: res.status });
    data = decoded.data.data;
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new ApiFailure({ kind: "parse", status: res.status });
  return parsed.data;
}
