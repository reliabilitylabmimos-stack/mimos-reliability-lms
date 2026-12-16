// Issues short-lived, single-file presigned upload URLs for the private Vercel
// Blob store, so files up to 10 MB go straight from the browser to storage.
// Works with Vercel's OIDC store connection (BLOB_STORE_ID, no token) and with
// a classic BLOB_READ_WRITE_TOKEN.
import { issueSignedToken } from "@vercel/blob";
import {
  handleUploadPresigned,
  type HandleUploadPresignedBody,
} from "@vercel/blob/client";
import { allowedTypesFor, checkUpload } from "@/lib/jis/upload-auth";
import { requireApiUser } from "@/lib/session";
import { MAX_UPLOAD_BYTES } from "@/lib/storage";

const URL_VALID_MS = 10 * 60 * 1000;

export async function POST(request: Request) {
  const user = await requireApiUser("TECHNICIAN");
  if (user instanceof Response) return user;
  const body = (await request.json()) as HandleUploadPresignedBody;
  if (body?.type !== "blob.generate-presigned-url")
    return Response.json({ error: "Upload refused" }, { status: 400 });
  try {
    const result = await handleUploadPresigned({
      body,
      request,
      // No upload-completed callbacks are used; the key is only needed by the SDK to verify them.
      webhookPublicKey: process.env.BLOB_WEBHOOK_PUBLIC_KEY || "unused",
      getSignedToken: async (pathname) => {
        const error = await checkUpload(pathname, user);
        if (error) throw new Error(error);
        const limits = {
          allowedContentTypes: allowedTypesFor(pathname),
          maximumSizeInBytes: MAX_UPLOAD_BYTES,
        };
        const token = await issueSignedToken({
          pathname,
          operations: ["put"],
          validUntil: Date.now() + URL_VALID_MS,
          ...limits,
        });
        return {
          token,
          urlOptions: {
            ...limits,
            addRandomSuffix: false,
            allowOverwrite: false,
          },
        };
      },
    });
    return Response.json(result);
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "Upload refused" },
      { status: 400 },
    );
  }
}
