import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import NextAuth, { CredentialsSignin } from "next-auth";
import { cache } from "react";
import Credentials from "next-auth/providers/credentials";
import { getDb, rateLimits, users } from "@/db";
import { loginSchema } from "@/components/dispatcher/validation";
import { normalizeLogin, verifyPassword } from "@/lib/password";
import { isStaffRole, type UserRole } from "@/lib/roles";
import { checkRateLimit } from "@/server/limits";

declare module "next-auth" {
  interface Session {
    user: { id: string; name: string; role: UserRole };
  }
}

const maxAge = 8 * 60 * 60;
class TooManyAttempts extends CredentialsSignin {
  code = "rate_limit";
}

function digest(scope: string, value: string) {
  return createHmac("sha256", process.env.AUTH_SECRET!).update(scope).update(value).digest("hex");
}

// Auth.js обновляет срок JWT при чтении. Отдельная запись задаёт абсолютный
// срок доступа и позволяет отозвать даже копию cookie при выходе.
export const { handlers, auth } = NextAuth({
  trustHost: true,
  pages: { signIn: "/login", error: "/login" },
  session: { strategy: "jwt", maxAge },
  logger: {
    error(error) {
      if (!(error instanceof CredentialsSignin)) console.error("Вход недоступен.");
    },
  },
  providers: [Credentials({
    credentials: { login: {}, password: { type: "password" } },
    async authorize(input) {
      const parsed = loginSchema.safeParse(input);
      if (!parsed.success || !process.env.AUTH_SECRET) return null;
      const login = normalizeLogin(parsed.data.login);
      if (!await checkRateLimit("auth-total", "credentials", 100, 60_000)
        || !await checkRateLimit("auth-login", login, 8, 300_000)) {
        throw new TooManyAttempts();
      }
      const [account] = await getDb().select().from(users).where(eq(users.login, login));
      const valid = await verifyPassword(parsed.data.password, account?.passwordHash ?? "");
      if (!valid || !account?.active) return null;
      return { id: account.id, version: digest(account.role + ":", account.passwordHash) };
    },
  })],
  callbacks: {
    async jwt({ user, token }) {
      if (user && "version" in user) {
        const keyHash = "session:" + digest("session:", randomBytes(32).toString("hex"));
        await getDb().insert(rateLimits).values({
          keyHash, hits: 1, expiresAt: sql`statement_timestamp() + ${maxAge} * interval '1 second'`,
        });
        return { sub: user.id, keyHash, version: user.version };
      }
      if (!token.sub || typeof token.keyHash !== "string") return null;
      const [account] = await getDb().select({ passwordHash: users.passwordHash, role: users.role, name: users.name }).from(users)
        .innerJoin(rateLimits, eq(rateLimits.keyHash, token.keyHash))
        .where(and(eq(users.id, token.sub), eq(users.active, true),
          gt(rateLimits.expiresAt, sql`statement_timestamp()`)));
      if (!account || digest(account.role + ":", account.passwordHash) !== token.version) return null;
      return { ...token, role: account.role, name: account.name ?? (account.role === "admin" ? "Администратор" : "Диспетчер") };
    },
    session({ session, token }) {
      if (!token.sub || (token.role !== "customer" && !isStaffRole(token.role))) {
        throw new Error("Сеанс недействителен.");
      }
      return { expires: session.expires, user: { id: token.sub, role: token.role, name: token.name ?? "" } };
    },
  },
  events: {
    async signOut(event) {
      if ("token" in event && typeof event.token?.keyHash === "string") {
        await getDb().delete(rateLimits).where(eq(rateLimits.keyHash, event.token.keyHash));
      }
    },
  },
});

// React scopes this to the render; roles and revoked sessions are never shared across requests.
export const getViewerRole = cache(async () => (await auth())?.user?.role);
