import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "./db";
import bcrypt from "bcryptjs";

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const email = typeof credentials?.email === "string" ? credentials.email.trim() : "";
        const password = typeof credentials?.password === "string" ? credentials.password : "";
        if (!email || !password) return null;

        // Ищем без учёта регистра, чтобы "Ivan@Mail.com" и "ivan@mail.com" были одним аккаунтом
        const user = await prisma.user.findFirst({
          where: { email: { equals: email, mode: "insensitive" } },
        });

        if (!user || !user.passwordHash) return null;
        // Заблокований адміністратором — вхід заборонено
        if (user.isBlocked) return null;

        const passwordMatch = await bcrypt.compare(password, user.passwordHash);
        if (!passwordMatch) return null;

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
        }
      }

      return token;
    },
    async session({ session, token }: any) {
      if (session.user) {
        session.user.role = token.role;
        session.user.id = token.id;
        session.user.isOnline = token.isOnline;
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET,
});
