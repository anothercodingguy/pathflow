import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  basePath: "/api/auth",
  adapter: PrismaAdapter(prisma),
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      allowDangerousEmailAccountLinking: true,
    }),
  ],
  callbacks: {
    async session({ session, user }) {
      // With database sessions, `session` holds the whole user row and the session token.
      // Whatever is returned here reaches the browser, so pass on only what the UI needs.
      const safeSession = {
        expires: session.expires,
        user: { id: user.id, name: user.name, email: user.email, image: user.image },
      };

      try {
        // Fetch or create PathFlow API Key for Google OAuth user
        const dbUser = await prisma.user.findUnique({
          where: { id: user.id },
          select: { apiKey: true }
        });
        if (dbUser) {
          (safeSession.user as any).apiKey = dbUser.apiKey;
        }
      } catch (err) {
        console.warn("Session callback DB fetch failed:", err);
      }
      return safeSession;
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  secret: process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || "pathflow_production_secret_key_9942",
});

