import { storageMode } from "@/lib/storage";
import { STORAGE_MISSING_MESSAGE } from "@/lib/storage-mode";

/** Shown on pages with uploads when Vercel Blob is not connected. */
export function StorageWarning() {
  if (storageMode() !== "none") return null;
  return (
    <div
      role="alert"
      data-testid="storage-warning"
      className="mb-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
    >
      Photos, drawings and certificates cannot be uploaded yet.{" "}
      {STORAGE_MISSING_MESSAGE}
    </div>
  );
}
