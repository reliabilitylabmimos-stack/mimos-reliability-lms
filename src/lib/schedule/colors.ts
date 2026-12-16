import type { JobStatus } from "@/generated/prisma/enums";

/** Bar / chip colours by job status (Gantt, calendar, legend). */
export const STATUS_BAR: Record<JobStatus, string> = {
  DRAFT: "bg-slate-300 text-slate-900",
  REGISTERED: "bg-blue-200 text-blue-950",
  SAMPLE_RECEIVED: "bg-sky-300 text-sky-950",
  IN_TEST: "bg-amber-400 text-amber-950",
  TEST_COMPLETED: "bg-yellow-200 text-yellow-950",
  VERIFIED: "bg-green-300 text-green-950",
  CLOSED: "bg-purple-300 text-purple-950",
  ON_HOLD: "bg-slate-500 text-white",
  CANCELLED: "bg-red-200 text-red-950 line-through",
};
