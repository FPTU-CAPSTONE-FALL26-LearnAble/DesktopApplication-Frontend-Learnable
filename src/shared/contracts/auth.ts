import { z } from "zod";
import type { User } from "../domain/auth";
import { MAX_TOKEN_LENGTH } from "./desktop-api";
export const userSchema = z.object({
  id: z.string(),
  userCode: z.string().optional(),
  fullName: z.string(),
  email: z.string(),
  role: z.literal("student"),
}) satisfies z.ZodType<User>;

/** Backend error code for an account that must change its password before using protected APIs. */
export const PASSWORD_CHANGE_REQUIRED = "PASSWORD_CHANGE_REQUIRED";
/** Backend error code for a password change refused because the current password is wrong. */
export const CURRENT_PASSWORD_INCORRECT = "CURRENT_PASSWORD_INCORRECT";

/** Face sign-in error codes returned by POST /auth/face/match and POST /auth/face/confirm. */
export const FACE_NOT_CLEAR = "FACE_NOT_CLEAR";
export const FACE_NO_MATCH = "FACE_NO_MATCH";
export const FACE_TICKET_INVALID = "FACE_TICKET_INVALID";
export const FACE_RATE_LIMITED = "FACE_RATE_LIMITED";
export const FACE_UNAVAILABLE = "FACE_UNAVAILABLE";

export const faceMatchSchema = z.object({
  ticket: z.string().min(1),
  expiresAt: z.string().datetime({ offset: true }),
  displayName: z.string().trim().min(1),
  universityName: z.string().trim().min(1),
  /** The student code. Backends up to a81d4dc do not send it; the question then leaves it out. */
  userCode: z.string().trim().nullish(),
});
export type FaceMatch = z.infer<typeof faceMatchSchema>;

export const loginResponseSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  accessTokenExpiresAt: z.string().datetime({ offset: true }),
  universityId: z.string().uuid().refine((id) => id !== "00000000-0000-0000-0000-000000000000"),
  role: z.string().min(1),
  mustChangePassword: z.boolean(),
});
export type LoginResponse = z.infer<typeof loginResponseSchema>;

/**
 * A freshly issued sign-in as login and renewal return it. The sign-in screen hands it to main once; main keeps the
 * refresh token and only ever hands the access token back.
 */
export const signInPairSchema = z.object({
  accessToken: z.string().min(1).max(MAX_TOKEN_LENGTH),
  refreshToken: z.string().min(1).max(MAX_TOKEN_LENGTH),
  accessTokenExpiresAt: z.string().datetime({ offset: true }),
}).strict();
export type SignInPair = z.infer<typeof signInPairSchema>;

/**
 * What main's sign-in session made of a refused access token: a renewed token to retry with once; a definitive
 * refusal of the sign-in; no answer from the exam service, which ends nothing and is retried by the next request; or
 * a refusal an attempt in progress holds: answering is paused and the student signs in again inside the exam, so the
 * request was not applied and nothing ends.
 */
export type RenewalOutcome = { kind: "renewed"; accessToken: string } | { kind: "refused" } | { kind: "unreachable" } | { kind: "held" };

export const currentUserSchema = z.object({
  userId: z.string().uuid().refine((id) => id !== "00000000-0000-0000-0000-000000000000"),
  /** Optional: older exam services do not send it, and a missing code only hides it from the exam header. */
  userCode: z.string().nullish(),
  universityId: z.string().uuid().refine((id) => id !== "00000000-0000-0000-0000-000000000000"),
  fullName: z.string().trim().min(1),
  email: z.string().email(),
  role: z.string().min(1),
  mustChangePassword: z.boolean(),
});
