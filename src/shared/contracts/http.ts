import { z } from "zod";

export const apiResponseEnvelopeSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  data: z.unknown(),
  errors: z.array(z.string()).nullable(),
  code: z.string().optional(),
});
