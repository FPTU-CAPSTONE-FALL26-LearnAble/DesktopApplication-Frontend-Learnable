import { z } from "zod";
import { tokenStore } from "@/lib/auth/tokenStore";
import { PASSWORD_CHANGE_REQUIRED, type RenewalOutcome } from "@shared/contracts/auth";
import { apiResponseEnvelopeSchema } from "@shared/contracts/http";

/** Client HTTP của riêng desktop (§10 — mỗi repo tự sở hữu data layer). */

export type ApiError = (
  /** `unsent`: the exam service definitively did not act on the request (refused for expiry, renewal unreachable or held). */
  | { kind: "network"; unsent?: true }
  | { kind: "unauthorized" }
  | { kind: "not_found" }
  | { kind: "server"; status: number }
  /** The exam service refused the request because it conflicts with current state; never a server fault. */
  | { kind: "conflict" }
  | { kind: "parse" }
  | { kind: "forbidden" }
  | { kind: "validation" }
  | { kind: "storage" }) & { status?: number; code?: string; errors?: string[]; /** The refusal's prose, bounded; shown to the student only where a screen has no better wording. */ message?: string };

/** The shape of a stable error code in a refusal's error list, as opposed to prose. */
export const STABLE_ERROR_CODE = /^[A-Z][A-Z0-9_]+$/;

let authenticationRejected: ((token: string) => void) | undefined;
export function onAuthenticationRejected(handler: (token: string) => void): void {
  authenticationRejected = handler;
}

let passwordChangeRequired: ((token: string) => void) | undefined;
/** Called when the server refuses the saved sign-in because the account must change its password. */
export function onPasswordChangeRequired(handler: (token: string) => void): void {
  passwordChangeRequired = handler;
}

export class ApiFailure extends Error {
  constructor(public readonly detail: ApiError) {
    super(`api:${detail.kind}`);
    this.name = "ApiFailure";
  }
}

/** A failure of this kind. */
export const isFailureKind = (error: unknown, kind: ApiError["kind"]): error is ApiFailure =>
  error instanceof ApiFailure && error.detail.kind === kind;
/** No answer from the exam service at all, or a server fault: an outage, which may last longer than any retry budget. */
export const isOutage = (error: unknown): error is ApiFailure =>
  isFailureKind(error, "network") || (isFailureKind(error, "server") && (error.detail.status ?? 0) >= 500);
/** The request may or may not have taken effect: an outage, or a response that could not be read. */
export const isOutcomeUnknown = (error: unknown): error is ApiFailure => isOutage(error) || isFailureKind(error, "parse");
/** The exam service definitively did not act on the request, so sending the same request again is safe. */
export const wasUnsent = (error: unknown): error is ApiFailure =>
  error instanceof ApiFailure && error.detail.kind === "network" && error.detail.unsent === true;

const BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";

export async function request<T>(
  path: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  init?: RequestInit & { json?: unknown; envelope?: boolean; token?: string | null; baseUrl?: string },
): Promise<T> {
  const { json, envelope = false, token: suppliedToken, baseUrl = BASE_URL, ...rest } = init ?? {};
  let token: string | null;
  try { token = suppliedToken !== undefined ? suppliedToken : await tokenStore.get(); }
  catch { throw new ApiFailure({ kind: "storage" }); }

  const send = async (bearer: string | null): Promise<Response> => {
    try {
      return await fetch(`${baseUrl}${path}`, {
        ...rest,
        headers: {
          ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
          ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
          ...rest.headers,
        },
        body: json !== undefined ? JSON.stringify(json) : rest.body,
      });
    } catch {
      throw new ApiFailure({ kind: "network" });
    }
  };
  let res = await send(token);

  // Refused for expiry: main renews the stored sign-in once and the same request is retried once (ADR 0013).
  if (res.status === 401 && token && suppliedToken === undefined) {
    let renewal: RenewalOutcome;
    // A bridge that failed to answer said nothing definitive about the sign-in, so it is never taken as a refusal.
    try { renewal = await tokenStore.renew(token); } catch { renewal = { kind: "unreachable" }; }
    if (renewal.kind === "unreachable" || renewal.kind === "held") {
      // The sign-in still stands: the exam service is out of reach, or it refused renewal and the attempt in progress
      // holds the sign-in until the student signs in again inside the exam. The refused request was not applied, so it
      // fails as a connection error that is safe to send again, and the student stays signed in.
      await res.body?.cancel().catch(() => {});
      throw new ApiFailure({ kind: "network", unsent: true });
    }
    if (renewal.kind === "renewed" && renewal.accessToken !== token) {
      await res.body?.cancel().catch(() => {});
      token = renewal.accessToken;
      res = await send(token);
    }
  }

  if (res.status === 401 && token && suppliedToken === undefined) authenticationRejected?.(token);

  if (!res.ok) {
    let metadata: { code?: string; errors?: string[]; message?: string } = {};
    try {
      const failure = apiResponseEnvelopeSchema.safeParse(await res.json());
      if (failure.success) metadata = { code: failure.data.code ?? failure.data.errors?.find((value) => STABLE_ERROR_CODE.test(value)), errors: failure.data.errors ?? undefined, message: failure.data.message.trim().slice(0, 500) || undefined };
    } catch { /* JWT challenges may have no response body. Preserve the HTTP status. */ }
    const kind = res.status === 401 ? "unauthorized" : res.status === 403 ? "forbidden"
      : res.status === 404 ? "not_found" : res.status === 400 ? "validation" : res.status === 409 ? "conflict" : "server";
    if (res.status === 403 && metadata.code === PASSWORD_CHANGE_REQUIRED && token && suppliedToken === undefined) passwordChangeRequired?.(token);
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
    const decoded = apiResponseEnvelopeSchema.safeParse(data);
    if (!decoded.success || !decoded.data.success || !("data" in decoded.data)) throw new ApiFailure({ kind: "parse", status: res.status });
    data = decoded.data.data;
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new ApiFailure({ kind: "parse", status: res.status });
  return parsed.data;
}
