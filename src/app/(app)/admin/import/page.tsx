import Link from "next/link";
import { Badge, Card, CardTitle, Table, Td, Th } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { UploadForm } from "./upload-form";

export default async function ImportPage() {
  await requireUser("ADMIN");
  const batches = await db.importBatch.findMany({
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { id: true, filename: true, status: true, createdAt: true, committedAt: true, uploadedBy: { select: { name: true } }, _count: { select: { issues: true } } },
  });
  return (
    <div className="space-y-6">
      <Card>
        <CardTitle>Import equipment master list</CardTitle>
        <p className="mb-4 text-sm text-muted-foreground">
          Upload the master list, review the preview and the data-quality report, resolve or acknowledge every flag, then commit. Re-importing
          updates items by Eqt ID; it never creates duplicates and never deletes items.
        </p>
        <UploadForm />
      </Card>
      <Card>
        <CardTitle>Previous imports</CardTitle>
        {batches.length === 0 ? (
          <p className="text-sm text-muted-foreground">No imports yet.</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Uploaded</Th>
                <Th>File</Th>
                <Th>By</Th>
                <Th>Issues</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => (
                <tr key={b.id}>
                  <Td className="whitespace-nowrap">{formatDateTime(b.createdAt)}</Td>
                  <Td>
                    <Link className="text-primary" href={`/admin/import/${b.id}`}>
                      {b.filename}
                    </Link>
                  </Td>
                  <Td>{b.uploadedBy.name}</Td>
                  <Td>{b._count.issues}</Td>
                  <Td>
                    <Badge tone={b.status === "COMMITTED" ? "green" : b.status === "PREVIEW" ? "amber" : "gray"}>{b.status}</Badge>
                    {b.committedAt && <span className="ml-2 text-xs text-muted-foreground">{formatDateTime(b.committedAt)}</span>}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
