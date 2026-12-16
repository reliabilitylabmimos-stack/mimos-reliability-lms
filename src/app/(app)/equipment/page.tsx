import Link from "next/link";
import { CalibrationBadge } from "@/components/calibration-badge";
import { Badge, Card, Table, Td, Th } from "@/components/ui";
import { calibrationStatus } from "@/lib/calibration/status";
import { dbDateToIso, formatDbDate, todayMyt } from "@/lib/dates";
import { db } from "@/lib/db";
import { EQUIPMENT_STATUS_LABEL, ISO_LABEL } from "@/lib/equipment-labels";
import { requireUser } from "@/lib/session";

export default async function EquipmentPage() {
  await requireUser();
  const today = todayMyt();
  const items = await db.equipment.findMany({
    where: { deletedAt: null },
    orderBy: [{ type: "asc" }, { sourceRow: "asc" }],
    include: { parent: { select: { eqtId: true } } },
  });

  if (items.length === 0)
    return (
      <Card>
        <p className="text-sm text-muted-foreground">No equipment yet. An Admin must import the REL-L4-08 master list.</p>
      </Card>
    );

  return (
    <div className="space-y-6">
      {(["EQUIPMENT", "TOOL"] as const).map((type) => (
        <Card key={type}>
          <h1 className="mb-3 text-lg font-semibold">{type === "EQUIPMENT" ? "Test equipment (REL-L4-08 Part 1)" : "Support tools (REL-L4-08 Part 2)"}</h1>
          <Table>
            <thead>
              <tr>
                <Th>Eqt ID</Th>
                <Th>Description</Th>
                <Th>Manufacturer / Model</Th>
                <Th>Cal. date</Th>
                <Th>Due date</Th>
                <Th>Calibration</Th>
                <Th>Status</Th>
                <Th>ISO scope</Th>
              </tr>
            </thead>
            <tbody>
              {items
                .filter((i) => i.type === type)
                .map((i) => {
                  const cal = calibrationStatus({ status: i.status, dueDate: dbDateToIso(i.dueDate) }, today);
                  return (
                    <tr key={i.id}>
                      <Td className="font-medium whitespace-nowrap">
                        {i.parentId && <span className="text-muted-foreground">↳ </span>}
                        <Link href={`/equipment/${i.id}`} className="text-primary hover:underline">
                          {i.eqtId ?? <Badge tone="red">no Eqt ID</Badge>}
                        </Link>
                      </Td>
                      <Td className="whitespace-pre-line">{i.description}</Td>
                      <Td>
                        {i.manufacturer}
                        <div className="text-muted-foreground">{i.modelNo}</div>
                      </Td>
                      <Td className="whitespace-nowrap">{formatDbDate(i.calibrationDate)}</Td>
                      <Td className="whitespace-nowrap">{formatDbDate(i.dueDate)}</Td>
                      <Td>
                        <CalibrationBadge status={cal.status} daysRemaining={cal.daysRemaining} />
                      </Td>
                      <Td className="whitespace-nowrap">
                        {EQUIPMENT_STATUS_LABEL[i.status]}
                        {i.status === "ENGINEERING_USE_ONLY" && <div className="text-xs text-red-700">Not for accredited results</div>}
                      </Td>
                      <Td className="whitespace-nowrap">{ISO_LABEL[i.isoScope]}</Td>
                    </tr>
                  );
                })}
            </tbody>
          </Table>
        </Card>
      ))}
    </div>
  );
}
