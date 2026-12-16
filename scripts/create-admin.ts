// Creates the first Admin user. Run once after `prisma migrate deploy`:
//   npm run create-admin -- <username> "<Full Name>" [email]
// Prints a temporary password; the Admin must change it at first sign-in.
import "dotenv/config";
import { writeAudit } from "../src/lib/audit";
import { db } from "../src/lib/db";
import { generateTemporaryPassword, hashPassword } from "../src/lib/password";

async function main() {
  const [username, name, email] = process.argv.slice(2);
  if (!username || !name) {
    console.error('Usage: npm run create-admin -- <username> "<Full Name>" [email]');
    process.exit(1);
  }
  const uname = username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(uname)) throw new Error("Username: 3–32 characters, letters, numbers, dot, dash or underscore.");
  if (await db.user.findUnique({ where: { username: uname } })) throw new Error(`User "${uname}" already exists.`);

  const temporaryPassword = generateTemporaryPassword();
  await db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { username: uname, name, email: email?.toLowerCase() || null, role: "ADMIN", passwordHash: await hashPassword(temporaryPassword), mustChangePassword: true },
    });
    await writeAudit(tx, { entityType: "User", entityId: user.id, action: "CREATE", userId: null, reason: "create-admin script", changes: [{ field: "role", old: null, new: "ADMIN" }] });
  });
  console.log(`Admin "${uname}" created.\nTemporary password: ${temporaryPassword}\nSign in and change it immediately.`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
