import { z } from "zod";

const timestamp = z.string().datetime({ offset: true });
export const schedulePageSchema = z.object({
  items: z.array(z.object({
    schedule: z.object({
      examScheduleId: z.string().uuid(),
      examName: z.string().nullable(),
      roomName: z.string().nullable(),
      startsAt: timestamp,
      endsAt: timestamp,
      entryOpensAt: timestamp,
      entryClosesAt: timestamp,
      status: z.enum(["Draft", "Published", "Open", "Closed", "Cancelled"]),
    }),
    seatCode: z.string().nullable().optional(),
  })),
  pageNumber: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  totalCount: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
  hasNextPage: z.boolean(),
});
