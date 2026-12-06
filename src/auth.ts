import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { getAllowedUserEmail } from "@/server/lib/env";

function isAllowedEmail(email: string | null | undefined): boolean {
  if (!email) {
    return false;
  }

  try {
    return email.trim().toLowerCase() === getAllowedUserEmail();
  } catch {
    return false;
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
    }),
  ],
  pages: {
    signIn: "/login",
    error: "/login",
  },
  session: {
    strategy: "jwt",
  },
  callbacks: {
    signIn({ user }) {
      return isAllowedEmail(user.email);
    },
    authorized({ auth: session }) {
      return isAllowedEmail(session?.user?.email);
    },
  },
});
