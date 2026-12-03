import CredentialsProvider from "next-auth/providers/credentials";
import { prisma } from "./db";
import bcrypt from "bcryptjs";

export const authOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" }
      },
      async authorize(credentials: any) {
        if (!credentials?.email || !credentials?.password) return null;
        
        const user = await prisma.user.findUnique({
          where: { email: credentials.email }
        });

        if (!user || !user.passwordHash) return null;

        const passwordMatch = await bcrypt.compare(credentials.password, user.passwordHash);
        
        if (!passwordMatch) return null;

        return { 
          id: user.id, 
          email: user.email, 
          name: user.name, 
          role: user.role,
          isOnline: user.isOnline 
        };
      }
    })
  ],
  session: { strategy: "jwt" as const },
  pages: { signIn: "/uk/login" },
  callbacks: {
        async jwt({ token, user, trigger }: any) {
      if (user) {
        token.role = user.role;
        token.id = user.id;
        // При первом входе берем значение из user
        token.isOnline = user.isOnline || false; 
      }
      
      if (trigger === "update" && token.id) {
        const dbUser = await prisma.user.findUnique({
          where: { id: token.id },
        });
        if (dbUser) {
          // При обновлении берем актуальное значение из базы
          token.isOnline = dbUser.isOnline; 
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
    }
  },
  secret: process.env.NEXTAUTH_SECRET,
};