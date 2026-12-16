"use server";

import { revalidatePath } from "next/cache";
import { createDemoJobs, deleteAllDemoData } from "@/lib/demo";
import { requireUser } from "@/lib/session";

export async function createDemoAction(): Promise<{ message: string; ok: boolean }> {
  const me = await requireUser("ADMIN");
  try {
    const n = await createDemoJobs(me.id);
    revalidatePath("/", "layout");
    return { ok: true, message: `${n} demo jobs created.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Failed" };
  }
}

export async function deleteDemoAction(): Promise<{ message: string; ok: boolean }> {
  const me = await requireUser("ADMIN");
  const n = await deleteAllDemoData(me.id);
  revalidatePath("/", "layout");
  return { ok: true, message: `${n} demo job(s) deleted.` };
}
