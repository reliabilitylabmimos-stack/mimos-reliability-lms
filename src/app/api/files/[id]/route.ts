// The only way to read an uploaded file: signed-in users, private storage.
import { db } from "@/lib/db";
import { requireApiUser } from "@/lib/session";
import { readFile } from "@/lib/storage";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireApiUser("TECHNICIAN");
  if (user instanceof Response) return user;
  const { id } = await params;
  const att = await db.attachment.findUnique({ where: { id } });
  if (!att) return Response.json({ error: "Not found" }, { status: 404 });

  const preview = new URL(request.url).searchParams.get("variant") === "preview";
  const pathname = preview && att.previewBlobPathname ? att.previewBlobPathname : att.blobPathname;
  const file = await readFile(pathname);
  if (!file) return Response.json({ error: "Not found" }, { status: 404 });

  const body = file.body instanceof Uint8Array ? new Blob([file.body as BlobPart]) : file.body;
  return new Response(body, {
    headers: {
      "Content-Type": file.contentType,
      "Content-Length": String(file.size),
      // Files never change (immutable), but must not be stored by shared caches.
      "Cache-Control": "private, max-age=86400, immutable",
      "Content-Disposition": `inline; filename="${encodeURIComponent(preview ? "preview.png" : att.originalFilename)}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
