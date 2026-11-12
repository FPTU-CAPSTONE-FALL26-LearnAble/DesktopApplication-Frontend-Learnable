import { z } from "zod";
import type { User } from "../domain/auth";
export const userSchema = z.object({
  id: z.string(),
  fullName: z.string(),
  email: z.string(),
  role: z.literal("student"),
}) satisfies z.ZodType<User>;

/** Backend error code for an account that must change its password before using protected APIs. */
export const PASSWORD_CHANGE_REQUIRED = "PASSWORD_CHANGE_REQUIRED";

export const loginResponseSchema = z.object({
  accessToken: z.string().min(1),
  accessTokenExpiresAt: z.string().datetime({ offset: true }),
  universityId: z.string().uuid().refine((id) => id !== "00000000-0000-0000-0000-000000000000"),
  role: z.string().min(1),
  mustChangePassword: z.boolean(),
});
export type LoginResponse = z.infer<typeof loginResponseSchema>;

export const currentUserSchema = z.object({
  userId: z.string().uuid().refine((id) => id !== "00000000-0000-0000-0000-000000000000"),
  universityId: z.string().uuid().refine((id) => id !== "00000000-0000-0000-0000-000000000000"),
  fullName: z.string().trim().min(1),
  email: z.string().email(),
  role: z.string().min(1),
  mustChangePassword: z.boolean(),
});
