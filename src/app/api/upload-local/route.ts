// Development only: stores uploads in ./.local-blob when no Blob token is configured.
import { allowedTypesFor, checkUpload } from "@/lib/jis/upload-auth";
import { requireApiUser } from "@/lib/session";
import { localPut, MAX_UPLOAD_BYTES, storageMode } from "@/lib/storage";

export async function POST(request: Request) {
  if (storageMode() !== "local") return Response.json({ error: "Not available" }, { status: 404 });
  const user = await requireApiUser("TECHNICIAN");
  if (user instanceof Response) return user;

  const form = await request.formData();
  const pathname = String(form.get("pathname") ?? "");
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "No file" }, { status: 400 });
  const error = await checkUpload(pathname, user);
  if (error) return Response.json({ error }, { status: 400 });
  if (file.size > MAX_UPLOAD_BYTES) return Response.json({ error: "File is larger than 10 MB." }, { status: 400 });
  if (!allowedTypesFor(pathname).includes(file.type)) return Response.json({ error: `File type ${file.type} is not allowed.` }, { status: 400 });
  try {
    await localPut(pathname, new Uint8Array(await file.arrayBuffer()), file.type);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Upload failed" }, { status: 400 });
  }
  return Response.json({ pathname });
}
