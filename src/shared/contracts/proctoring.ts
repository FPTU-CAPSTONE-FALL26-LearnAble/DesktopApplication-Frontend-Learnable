import { z } from "zod";
export const proctoringResponseSchema = z.object({ logged: z.literal(true) });
