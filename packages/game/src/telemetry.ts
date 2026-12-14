import { z } from "zod";

/**
 * Anonymous client error counting (#117, decision #121). A report is only
 * the game version and the kind of error — no message text, no stack, no
 * device or user identifier — so the server can keep a simple aggregate
 * count and nothing personal exists to leak.
 */
export const errorKinds = ["render", "chunk", "unknown"] as const;
export type ErrorKind = (typeof errorKinds)[number];

export const errorReportSchema = z
  .object({
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    kind: z.enum(errorKinds),
  })
  .strict();
export type ErrorReport = z.infer<typeof errorReportSchema>;
