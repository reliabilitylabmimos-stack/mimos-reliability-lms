"use client";

import { uploadPresigned } from "@vercel/blob/client";
import { STORAGE_MISSING_MESSAGE, type StorageMode } from "@/lib/storage-mode";

export const MAX_BYTES = 10 * 1024 * 1024;

export type JobFileKind =
  "INSPECTION_PHOTO" | "ESD_CD_DRAWING" | "ESD_AD_DRAWING";

function extFor(type: string) {
  return type === "application/pdf"
    ? "pdf"
    : type === "image/png"
      ? "png"
      : "jpg";
}

/** Uploads one file to private storage and returns its pathname. */
export async function uploadJobFile(
  mode: StorageMode,
  jobId: string,
  kind: JobFileKind,
  file: Blob,
  suffix = "",
): Promise<string> {
  return uploadTo(
    mode,
    `jobs/${jobId}/${kind.toLowerCase()}/${crypto.randomUUID()}${suffix}.${extFor(file.type)}`,
    file,
  );
}

/** Uploads a calibration certificate (PDF) for one equipment item. */
export async function uploadCertificate(
  mode: StorageMode,
  equipmentId: string,
  file: Blob,
): Promise<string> {
  return uploadTo(
    mode,
    `equipment/${equipmentId}/calibration_certificate/${crypto.randomUUID()}.pdf`,
    file,
  );
}

async function uploadTo(
  mode: StorageMode,
  pathname: string,
  file: Blob,
): Promise<string> {
  if (mode === "none") throw new Error(STORAGE_MISSING_MESSAGE);
  if (mode === "blob") {
    const res = await uploadPresigned(pathname, file, {
      access: "private",
      handleUploadUrl: "/api/upload",
      contentType: file.type,
    });
    return res.pathname;
  }
  const fd = new FormData();
  fd.append("pathname", pathname);
  fd.append("file", file);
  const res = await fetch("/api/upload-local", { method: "POST", body: fd });
  const json = (await res.json()) as { pathname?: string; error?: string };
  if (!res.ok || !json.pathname) throw new Error(json.error ?? "Upload failed");
  return json.pathname;
}

/** Renders the first page of a PDF to a PNG (pins are placed on this image). */
export async function pdfFirstPageToPng(file: File): Promise<Blob> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
  }).promise;
  const page = await doc.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(3, 1600 / base.width) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  await doc.cleanup();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Could not render PDF"))),
      "image/png",
    ),
  );
}
