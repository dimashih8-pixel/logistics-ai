import NextAuth, { CredentialsSignin } from "next-auth";

// Причини відмови у вході, які бачить сторінка входу (через res.code)
class LockedError extends CredentialsSignin {
  code = "locked";
}
class BlockedError extends CredentialsSignin {
  code = "blocked";
}
class RateLimitedError extends CredentialsSignin {
  code = "ratelimit";
}

let dummyHash: string | undefined;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
import Credentials from "next-auth/providers/credentials";
import { prisma } from "./db";
import bcrypt from "bcryptjs";
import { typoVariants } from "./emailTypos";
import { isLimited, clientIp } from "./rateLimit";

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, request) {
        // Захист від перебору з однієї мережі по різних акаунтах: до 20 спроб за 15 хвилин
        if (request && (await isLimited(`login:${clientIp(request)}`, 20, 900))) throw new RateLimitedError();
        const email = typeof credentials?.email === "string" ? credentials.email.trim() : "";
        const password = typeof credentials?.password === "string" ? credentials.password : "";
        if (!email || !password) return null;

        // Ищем без учёта регистра, чтобы "Ivan@Mail.com" и "ivan@mail.com" были одним аккаунтом
        let user = await prisma.user.findFirst({
          where: { email: { equals: email, mode: "insensitive" } },
        });
        // Акаунт міг бути зареєстрований з опискою в домені ("gmai.com"), а людина вводить правильно ("gmail.com")
        let fixedEmail: string | null = null;
        if (!user) {
          const variants = typoVariants(email);
          if (variants.length) {
            user = await prisma.user.findFirst({ where: { OR: variants.map((v) => ({ email: { equals: v, mode: "insensitive" as const } })) } });
            if (user) fixedEmail = email.toLowerCase();
          }
        }

        if (!user || !user.passwordHash) {
          // Порівнюємо з фіктивним хешем, щоб час відповіді не видавав, чи існує такий email
          dummyHash ??= await bcrypt.hash("dummy-password-for-timing", 12);
          await bcrypt.compare(password, dummyHash);
          return null;
        }
        // Заблокований адміністратором — вхід заборонено
        if (user.isBlocked) throw new BlockedError();
        // Захист від підбору пароля: після 5 невдалих спроб — пауза 15 хвилин
        if (user.lockedUntil && user.lockedUntil > new Date()) throw new LockedError();

        const passwordMatch = await bcrypt.compare(password, user.passwordHash);
        if (!passwordMatch) {
          const failed = user.failedLogins + 1;
          await prisma.user.update({
            where: { id: user.id },
            data:
              failed >= MAX_FAILED
                ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) }
                : { failedLogins: failed },
          });
          if (failed >= MAX_FAILED) throw new LockedError();
          return null;
        }
        if (user.failedLogins || user.lockedUntil) {
          await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
        }
        // Пароль вірний — виправляємо описку в email акаунта, щоб листи доходили
        if (fixedEmail) {
          const taken = await prisma.user.findFirst({ where: { email: { equals: fixedEmail, mode: "insensitive" } }, select: { id: true } });
          if (!taken) {
            await prisma.user.update({ where: { id: user.id }, data: { email: fixedEmail, emailVerified: null } });
            user.email = fixedEmail;
            user.emailVerified = null;
          }
        }

        // Адміністратори задаються змінною ADMIN_EMAILS у Vercel (через кому).
        // При вході з такого email акаунт стає адміністратором — без запуску скриптів.
        const adminEmails = (process.env.ADMIN_EMAILS || "")
          .split(",")
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean);
        if (user.role !== "ADMIN" && user.email && adminEmails.includes(user.email.toLowerCase())) {
          await prisma.user.update({ where: { id: user.id }, data: { role: "ADMIN" } });
          user.role = "ADMIN";
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          isOnline: user.isOnline,
        };
      },
    }),
  ],
  session: { strategy: "jwt" },
  pages: { signIn: "/uk/login" },
  callbacks: {
    async jwt({ token, user, trigger }: any) {
      if (user) {
        token.role = user.role;
        token.id = user.id;
        token.isOnline = user.isOnline || false;
      }

      if (trigger === "update" && token.id) {
        const dbUser = await prisma.user.findUnique({ where: { id: token.id } });
        if (dbUser) {
          token.isOnline = dbUser.isOnline;
          token.role = dbUser.role;
          token.name = dbUser.name; // ім'я могли змінити в налаштуваннях профілю
        }
      }

      return token;
    },
    async session({ session, token }: any) {
      if (session.user) {
        session.user.role = token.role;
        if (token.name) session.user.name = token.name;
        session.user.id = token.id;
        session.user.isOnline = token.isOnline;
        session.user.iat = token.iat; // час входу — для скасування старих сесій після зміни пароля
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET,
});
