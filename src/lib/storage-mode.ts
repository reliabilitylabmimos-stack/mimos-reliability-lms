// "none" = running on Vercel with no Blob store connected: pages still load,
// uploads and downloads are refused with a clear message.
export type StorageMode = "blob" | "local" | "none";

export const STORAGE_MISSING_MESSAGE =
  "File storage is not connected (no BLOB_STORE_ID or BLOB_READ_WRITE_TOKEN). Ask the Admin to connect a Vercel Blob store and redeploy.";
