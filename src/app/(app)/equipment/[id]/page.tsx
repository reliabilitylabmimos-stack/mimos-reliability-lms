import Link from "next/link";
import { notFound } from "next/navigation";
import { CalibrationBadge } from "@/components/calibration-badge";
import { RecipientList } from "@/components/recipient-list";
import { StorageWarning } from "@/components/storage-warning";
import { Badge, Card, CardTitle, Table, Td, Th } from "@/components/ui";
import { computeDueDate } from "@/lib/calibration/record-rules";
import { calibrationStatus } from "@/lib/calibration/status";
import {
  dbDateToIso,
  formatDateTime,
  formatDbDate,
  todayMyt,
} from "@/lib/dates";
import { db } from "@/lib/db";
import { EQUIPMENT_STATUS_LABEL, ISO_LABEL } from "@/lib/equipment-labels";
import { hasRole, ROLE_LABEL } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { storageMode } from "@/lib/storage";
import {
  AvailabilityForm,
  CalibrationForm,
  OwnerForm,
  StatusForm,
} from "./equipment-forms";

function show(v: unknown): string {
  if (v === null || v === undefined || v === "") return "–";
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}(T00:00:00\.000Z)?$/.test(v))
    return formatDbDate(new Date(v.slice(0, 10)));
  return String(v);
}

export default async function EquipmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const me = await requireUser();
  const { id } = await params;
  const eq = await db.equipment.findFirst({
    where: { id, deletedAt: null },
    include: {
      parent: { select: { id: true, eqtId: true } },
      subComponents: {
        where: { deletedAt: null },
        select: { id: true, eqtId: true, importKey: true, description: true },
      },
      owner: { select: { id: true, name: true } },
      calibrationRecords: {
        where: { deletedAt: null },
        orderBy: { createdAt: "desc" },
        include: {
          createdBy: { select: { name: true } },
          certificate: { select: { id: true, originalFilename: true } },
        },
      },
      statusHistory: { orderBy: { fromDate: "desc" } },
      recipients: {
        where: { deletedAt: null },
        include: { user: { select: { name: true, email: true } } },
      },
    },
  });
  if (!eq) notFound();

  const recordIds = eq.calibrationRecords.map((r) => r.id);
  const [audit, users] = await Promise.all([
    db.auditLog.findMany({
      where: {
        OR: [
          { entityType: "Equipment", entityId: eq.id },
          { entityType: "CalibrationRecord", entityId: { in: recordIds } },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { user: { select: { name: true } } },
    }),
    hasRole(me.role, "LAB_MANAGER")
      ? db.user.findMany({
          where: { isActive: true, deletedAt: null },
          select: { id: true, name: true, role: true },
          orderBy: { name: "asc" },
        })
      : Promise.resolve([]),
  ]);

  const today = todayMyt();
  const cal = calibrationStatus(
    { status: eq.status, dueDate: dbDateToIso(eq.dueDate) },
    today,
  );
  const canManage = hasRole(me.role, "LAB_MANAGER");
  const isAdmin = hasRole(me.role, "ADMIN");
  const label = eq.eqtId ?? eq.importKey;
  const interval = eq.intervalYears === null ? null : Number(eq.intervalYears);

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">
              <Link href="/equipment" className="text-primary">
                Equipment
              </Link>{" "}
              / {eq.type === "EQUIPMENT" ? "Test equipment" : "Support tool"}
            </p>
            <h1 className="text-2xl font-semibold">{label}</h1>
            <p className="whitespace-pre-line">{eq.description}</p>
          </div>
          <CalibrationBadge
            status={cal.status}
            daysRemaining={cal.daysRemaining}
          />
        </div>
        <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Item k="Manufacturer" v={eq.manufacturer} />
          <Item k="Equipment / Tool" v={eq.name} />
          <Item k="Model No." v={eq.modelNo} />
          <Item k="Specification" v={eq.specification} />
          <Item
            k="Calibration date"
            v={formatDbDate(eq.calibrationDate) || "No calibration date"}
          />
          <Item k="Calibration due date" v={formatDbDate(eq.dueDate) || "–"} />
          <Item
            k="Interval (years)"
            v={interval === null ? "–" : String(interval)}
          />
          <Item
            k="Status"
            v={
              EQUIPMENT_STATUS_LABEL[eq.status] +
              (eq.status === "ENGINEERING_USE_ONLY"
                ? " – NOT for accredited results"
                : "")
            }
          />
          <Item k="ISO 17025 scope" v={ISO_LABEL[eq.isoScope]} />
          <Item k="Owner" v={eq.owner?.name ?? "–"} />
          <Item
            k="Available hours"
            v={`${eq.availabilityMode === "CONTINUOUS_24H" ? "Continuous, every day" : "Working days only"} – ${eq.hoursPerDay === null ? (eq.availabilityMode === "CONTINUOUS_24H" ? 24 : 8) : Number(eq.hoursPerDay)} h/day`}
          />
          <Item k="Remarks (master list)" v={eq.remarks} />
          <Item k="Calibrated via" v={eq.calibratedVia} />
          {eq.parent && (
            <div>
              <dt className="text-muted-foreground">Part of</dt>
              <dd>
                <Link
                  className="text-primary"
                  href={`/equipment/${eq.parent.id}`}
                >
                  {eq.parent.eqtId}
                </Link>
              </dd>
            </div>
          )}
        </dl>
        {eq.subComponents.length > 0 && (
          <div className="mt-3 text-sm">
            <span className="text-muted-foreground">Sub-components: </span>
            {eq.subComponents.map((s, i) => (
              <span key={s.id}>
                {i > 0 && ", "}
                <Link className="text-primary" href={`/equipment/${s.id}`}>
                  {s.eqtId ?? s.importKey}
                </Link>
              </span>
            ))}
          </div>
        )}
      </Card>

      {canManage && (
        <Card>
          <CardTitle>Record new calibration</CardTitle>
          <StorageWarning />
          <CalibrationForm
            equipmentId={eq.id}
            defaultInterval={interval === null ? "" : String(interval)}
            today={today}
            storageMode={storageMode()}
          />
        </Card>
      )}

      <Card>
        <CardTitle>Calibration history</CardTitle>
        {eq.calibrationRecords.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No calibration records.
          </p>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Calibration date</Th>
                <Th>Due date</Th>
                <Th>Interval</Th>
                <Th>Due date reason</Th>
                <Th>Certificate</Th>
                <Th>Source</Th>
                <Th>Entered by / at</Th>
              </tr>
            </thead>
            <tbody>
              {eq.calibrationRecords.map((r) => {
                const computed = r.calibrationDate
                  ? computeDueDate(
                      dbDateToIso(r.calibrationDate)!,
                      r.intervalYears === null ? null : Number(r.intervalYears),
                    )
                  : null;
                return (
                  <tr key={r.id}>
                    <Td>{formatDbDate(r.calibrationDate) || "–"}</Td>
                    <Td>
                      {formatDbDate(r.dueDate) || "–"}
                      {r.dueDate &&
                        computed &&
                        computed !== dbDateToIso(r.dueDate) && (
                          <div>
                            <Badge tone="amber">
                              differs from date + interval
                            </Badge>
                          </div>
                        )}
                    </Td>
                    <Td>
                      {r.intervalYears === null
                        ? "–"
                        : `${Number(r.intervalYears)} y`}
                    </Td>
                    <Td>{r.dueDateOverrideReason ?? "–"}</Td>
                    <Td>
                      {r.certificate ? (
                        <a
                          className="text-primary"
                          href={`/api/files/${r.certificate.id}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {r.certificate.originalFilename}
                        </a>
                      ) : (
                        "–"
                      )}
                    </Td>
                    <Td>
                      {r.source === "IMPORT"
                        ? "Master-list import"
                        : "Entered in LMS"}
                    </Td>
                    <Td className="whitespace-nowrap">
                      {r.createdBy.name}
                      <div className="text-muted-foreground">
                        {formatDateTime(r.createdAt)}
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardTitle>Status</CardTitle>
        {canManage && (
          <div className="mb-4 grid gap-4 lg:grid-cols-2">
            <StatusForm equipmentId={eq.id} current={eq.status} />
            <OwnerForm
              equipmentId={eq.id}
              current={eq.ownerId ?? ""}
              users={users.map((u) => ({
                id: u.id,
                name: `${u.name} (${ROLE_LABEL[u.role]})`,
              }))}
            />
            <AvailabilityForm
              equipmentId={eq.id}
              mode={eq.availabilityMode}
              hoursPerDay={
                eq.hoursPerDay === null ? "" : String(Number(eq.hoursPerDay))
              }
            />
          </div>
        )}
        <Table>
          <thead>
            <tr>
              <Th>Status</Th>
              <Th>From</Th>
              <Th>To</Th>
            </tr>
          </thead>
          <tbody>
            {eq.statusHistory.map((h) => (
              <tr key={h.id}>
                <Td>{EQUIPMENT_STATUS_LABEL[h.status]}</Td>
                <Td>{formatDbDate(h.fromDate)}</Td>
                <Td>{h.toDate ? formatDbDate(h.toDate) : "current"}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      {canManage && (
        <Card>
          <CardTitle>Extra reminder recipients for {label}</CardTitle>
          <p className="mb-3 text-sm text-muted-foreground">
            Reminders always go to all Lab Managers, the owner and all
            Engineers.{" "}
            {isAdmin
              ? "Add more people for this item:"
              : "Only an Admin can change this list."}
          </p>
          <RecipientList
            equipmentId={eq.id}
            editable={isAdmin}
            users={users}
            rows={eq.recipients.map((x) => ({
              id: x.id,
              label:
                x.email ??
                `${x.user?.name} (${x.user?.email ?? "no e-mail – in-app only"})`,
            }))}
          />
        </Card>
      )}

      <Card>
        <CardTitle>Audit trail</CardTitle>
        {audit.length === 0 ? (
          <p className="text-sm text-muted-foreground">No changes recorded.</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Who</Th>
                <Th>Action</Th>
                <Th>Changes</Th>
                <Th>Reason</Th>
              </tr>
            </thead>
            <tbody>
              {audit.map((a) => (
                <tr key={a.id}>
                  <Td className="whitespace-nowrap">
                    {formatDateTime(a.createdAt)}
                  </Td>
                  <Td>{a.user?.name ?? "System"}</Td>
                  <Td>
                    {a.entityType === "CalibrationRecord"
                      ? "Calibration record "
                      : ""}
                    {a.action}
                  </Td>
                  <Td>
                    {Array.isArray(a.changes) &&
                      (
                        a.changes as {
                          field: string;
                          old: unknown;
                          new: unknown;
                        }[]
                      ).map((c, i) => (
                        <div key={i}>
                          <b>{c.field}</b>: {show(c.old)} → {show(c.new)}
                        </div>
                      ))}
                  </Td>
                  <Td>{a.reason}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}

function Item({ k, v }: { k: string; v: string | null | undefined }) {
  return (
    <div>
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="whitespace-pre-line">{v || "–"}</dd>
    </div>
  );
}
