// Issues short-lived Vercel Blob client-upload tokens (private store) so files
// up to 10 MB go straight from the browser to Blob storage.
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { allowedTypesFor, checkUpload } from "@/lib/jis/upload-auth";
import { requireApiUser } from "@/lib/session";
import { MAX_UPLOAD_BYTES } from "@/lib/storage";

export async function POST(request: Request) {
  const user = await requireApiUser("TECHNICIAN");
  if (user instanceof Response) return user;
  const body = (await request.json()) as HandleUploadBody;
  try {
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const error = await checkUpload(pathname, user);
        if (error) throw new Error(error);
        return {
          allowedContentTypes: allowedTypesFor(pathname),
          maximumSizeInBytes: MAX_UPLOAD_BYTES,
          addRandomSuffix: false,
          allowOverwrite: false,
        };
      },
    });
    return Response.json(result);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Upload refused" }, { status: 400 });
  }
}
