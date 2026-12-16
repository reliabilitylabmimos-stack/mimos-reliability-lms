import { afterEach, describe, expect, it, vi } from "vitest";
import { statFile, storageMode } from "@/lib/storage";

afterEach(() => vi.unstubAllEnvs());

function blobEnv(vercel: string, storeId: string, token: string) {
  vi.stubEnv("VERCEL", vercel);
  vi.stubEnv("BLOB_STORE_ID", storeId);
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", token);
}

describe("storageMode", () => {
  it("is 'none' on Vercel with no Blob store connected, so pages load instead of crashing", async () => {
    blobEnv("1", "", "");
    expect(storageMode()).toBe("none");
    await expect(statFile("jobs/x/inspection_photo/a.jpg")).rejects.toThrow(/File storage is not connected/);
  });
  it("is 'blob' with an OIDC store connection (BLOB_STORE_ID only)", () => {
    blobEnv("1", "store_abc123", "");
    expect(storageMode()).toBe("blob");
  });
  it("is 'blob' with a classic read-write token, and 'local' off Vercel without either", () => {
    blobEnv("1", "", "vercel_blob_rw_test");
    expect(storageMode()).toBe("blob");
    blobEnv("", "", "");
    expect(storageMode()).toBe("local");
  });
});
