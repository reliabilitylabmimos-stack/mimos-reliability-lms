"use server";

import { revalidatePath } from "next/cache";
import { RescheduleError, rescheduleJob } from "@/lib/schedule/server";
import { requireUser } from "@/lib/session";

export async function rescheduleAction(jobId: string, baseVersion: number, deltaDays: number): Promise<{ error?: string }> {
  const me = await requireUser("LAB_MANAGER");
  try {
    await rescheduleJob(jobId, baseVersion, deltaDays, me);
  } catch (e) {
    if (e instanceof RescheduleError) return { error: e.message };
    throw e;
  }
  revalidatePath("/schedule");
  return {};
}
