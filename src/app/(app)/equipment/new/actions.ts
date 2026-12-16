"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createEquipment,
  type CreateResult,
  type NewEquipmentInput,
} from "@/lib/equipment/create";
import { todayMyt } from "@/lib/dates";
import { requireUser } from "@/lib/session";

export async function createEquipmentAction(
  input: NewEquipmentInput,
): Promise<CreateResult | { error: string }> {
  const me = await requireUser("LAB_MANAGER");
  try {
    const res = await createEquipment(input, me.id, todayMyt());
    if ("id" in res) revalidatePath("/equipment");
    return res;
  } catch (e) {
    if (e instanceof z.ZodError) return { error: "Invalid input." };
    throw e;
  }
}
