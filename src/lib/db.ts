import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  // The local `prisma dev` database (PGlite) only copes with one connection at a
  // time; Neon (production/preview) uses the normal pool.
  const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(connectionString);
  return new PrismaClient({ adapter: new PrismaPg({ connectionString, ...(isLocal ? { max: 1 } : {}) }) });
}

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
