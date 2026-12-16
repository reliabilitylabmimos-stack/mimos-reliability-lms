import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { afterFailedLogin, SESSION_MAX_AGE_SECONDS, verifyPassword } from "@/lib/password";

declare module "next-auth" {
  interface Session {
    user: { id: string; name: string };
  }
}

class AccountLockedError extends CredentialsSignin {
  code = "locked";
}

const credentialsSchema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(64),
  password: z.string().min(1).max(200),
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: "jwt", maxAge: SESSION_MAX_AGE_SECONDS },
  jwt: { maxAge: SESSION_MAX_AGE_SECONDS },
  pages: { signIn: "/login" },
  logger: {
    // Wrong passwords are expected; don't fill the logs with stack traces for them.
    error(error) {
      const type = (error as { type?: string }).type ?? error.name; // class names are minified in production builds
      if (type === "CredentialsSignin") return;
      console.error(`[auth] ${type}: ${error.message}`);
    },
  },
  providers: [
    Credentials({
      credentials: { username: {}, password: {} },
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        const { username, password } = parsed.data;

        const user = await db.user.findUnique({ where: { username } });
        if (!user || !user.isActive || user.deletedAt) return null;
        if (user.lockedAt) throw new AccountLockedError();

        const ok = await verifyPassword(password, user.passwordHash);
        if (!ok) {
          const next = afterFailedLogin(user.failedLoginCount);
          await db.$transaction(async (tx) => {
            await tx.user.update({
              where: { id: user.id },
              data: { failedLoginCount: next.failedLoginCount, lockedAt: next.lock ? new Date() : undefined },
            });
            if (next.lock)
              await writeAudit(tx, {
                entityType: "User",
                entityId: user.id,
                action: "LOCK",
                userId: null,
                reason: `Locked after ${next.failedLoginCount} failed login attempts`,
              });
          });
          if (next.lock) throw new AccountLockedError();
          return null;
        }

        await db.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lastLoginAt: new Date() } });
        return { id: user.id, name: user.name };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user?.id) {
        token.uid = user.id;
        token.loginAt = Date.now();
      }
      // Absolute 8-hour session: no sliding renewal beyond 8 h after login.
      if (typeof token.loginAt !== "number" || Date.now() - token.loginAt > SESSION_MAX_AGE_SECONDS * 1000) return null;
      return token;
    },
    async session({ session, token }) {
      // Role and status are re-read from the database on every request in requireUser();
      // the token only carries the user id.
      session.user = { ...session.user, id: String(token.uid), name: session.user?.name ?? "" };
      return session;
    },
  },
});
