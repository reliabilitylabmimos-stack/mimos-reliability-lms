import { Card, CardTitle } from "@/components/ui";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { NewEquipmentForm } from "./new-equipment-form";

export default async function NewEquipmentPage() {
  await requireUser("LAB_MANAGER");
  const parents = await db.equipment.findMany({
    where: { deletedAt: null, parentId: null, eqtId: { not: null } },
    orderBy: [{ type: "asc" }, { eqtId: "asc" }],
    select: { id: true, eqtId: true, type: true, description: true },
  });
  return (
    <Card className="max-w-3xl">
      <CardTitle>Add equipment or tool</CardTitle>
      <p className="mb-4 text-sm text-muted-foreground">
        After saving, open the item and use “Record new calibration” to enter
        its calibration date with the certificate PDF.
      </p>
      <NewEquipmentForm
        parents={parents.map((p) => ({
          id: p.id,
          label: `${p.eqtId} – ${(p.description ?? "").split("\n")[0].slice(0, 60)}`,
          type: p.type,
        }))}
      />
    </Card>
  );
}
