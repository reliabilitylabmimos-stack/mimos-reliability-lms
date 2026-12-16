// File storage: Vercel Blob (private) in production. For local development
// without BLOB_STORE_ID / BLOB_READ_WRITE_TOKEN, files go to ./.local-blob (gitignored).
// Files are only ever served through the authenticated /api/files route.
import fs from "node:fs/promises";
import path from "node:path";
import { get, head } from "@vercel/blob";
import { STORAGE_MISSING_MESSAGE, type StorageMode } from "./storage-mode";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png"];
export const DRAWING_TYPES = [...IMAGE_TYPES, "application/pdf"];

export function storageMode(): StorageMode {
  // Vercel's Storage tab connects Blob either with OIDC (BLOB_STORE_ID) or with a classic token.
  if (process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN)
    return "blob";
  if (process.env.VERCEL) return "none";
  return "local";
}

/** Storage mode for reading/writing files; throws when storage is not connected. */
function activeMode(): "blob" | "local" {
  const m = storageMode();
  if (m === "none") throw new Error(STORAGE_MISSING_MESSAGE);
  return m;
}

const LOCAL_ROOT = path.resolve(process.cwd(), ".local-blob");

function localPath(pathname: string): string {
  const p = path.resolve(LOCAL_ROOT, pathname);
  if (!p.startsWith(LOCAL_ROOT + path.sep)) throw new Error("Invalid path");
  return p;
}

export async function localPut(
  pathname: string,
  data: Uint8Array,
  contentType: string,
) {
  const p = localPath(pathname);
  await fs.mkdir(path.dirname(p), { recursive: true });
  try {
    await fs.access(p);
    throw new Error("File already exists"); // never overwrite: uploaded files are immutable
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  await fs.writeFile(p, data);
  await fs.writeFile(p + ".type", contentType);
}

export async function statFile(
  pathname: string,
): Promise<{ size: number; contentType: string } | null> {
  if (activeMode() === "blob") {
    try {
      const h = await head(pathname);
      return { size: h.size, contentType: h.contentType };
    } catch {
      return null;
    }
  }
  try {
    const p = localPath(pathname);
    const st = await fs.stat(p);
    return {
      size: st.size,
      contentType: await fs.readFile(p + ".type", "utf8"),
    };
  } catch {
    return null;
  }
}

export async function readFile(pathname: string): Promise<{
  body: ReadableStream<Uint8Array> | Uint8Array;
  contentType: string;
  size: number;
} | null> {
  if (activeMode() === "blob") {
    const r = await get(pathname, { access: "private" });
    if (!r || r.statusCode !== 200) return null;
    return {
      body: r.stream,
      contentType: r.blob.contentType,
      size: r.blob.size,
    };
  }
  try {
    const p = localPath(pathname);
    const data = await fs.readFile(p);
    return {
      body: new Uint8Array(data),
      contentType: await fs.readFile(p + ".type", "utf8"),
      size: data.length,
    };
  } catch {
    return null;
  }
}

/** Blob pathname for a new upload. The random part prevents guessing and collisions. */
export function jobFilePath(
  jobId: string,
  kind: string,
  filename: string,
  random: string,
): string {
  const ext = (
    filename.match(/\.([a-z0-9]{1,5})$/i)?.[1] ?? "bin"
  ).toLowerCase();
  return `jobs/${jobId}/${kind.toLowerCase()}/${random}.${ext}`;
}
