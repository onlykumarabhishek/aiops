import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider      from "next-auth/providers/google";
import GitHubProvider      from "next-auth/providers/github";
import AzureADProvider     from "next-auth/providers/azure-ad";
import OktaProvider        from "next-auth/providers/okta";
import { prisma } from "@/lib/db";
import bcrypt from "bcryptjs";
import { rateLimitAsync } from "@/lib/ratelimit";

// ── Helpers ────────────────────────────────────────────────────────────────

async function findOrCreateOAuthUser(email: string, name: string, org: string): Promise<{ id: string; name: string; email: string; role: string; org: string }> {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return existing;
  return prisma.user.create({
    data: {
      email,
      name:         name || email.split("@")[0],
      passwordHash: "",          // no password for OAuth users
      role:         "viewer",
      org:          org || email.split("@")[1] || "",
    },
  });
}

// ── Auth config ────────────────────────────────────────────────────────────

export const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET,
  session: { strategy: "jwt", maxAge: 24 * 60 * 60 },
  pages: { signIn: "/login" },

  providers: [
    // ── Credentials (email + password) ──────────────────────────────────
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email:    { label: "Email",    type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const rl = await rateLimitAsync(`login:${credentials.email.toLowerCase().trim()}`, 10, 300);
        if (!rl.allowed) return null;

        const user = await prisma.user.findUnique({
          where: { email: credentials.email.toLowerCase().trim() },
        });

        if (!user) return null;

        const valid = await bcrypt.compare(credentials.password, user.passwordHash);
        if (!valid) return null;

        return { id: user.id, name: user.name, email: user.email, role: user.role, org: user.org };
      },
    }),

    // ── Google OAuth ─────────────────────────────────────────────────────
    ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET ? [
      GoogleProvider({
        clientId:     process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      }),
    ] : []),

    // ── GitHub OAuth ─────────────────────────────────────────────────────
    ...(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET ? [
      GitHubProvider({
        clientId:     process.env.GITHUB_CLIENT_ID,
        clientSecret: process.env.GITHUB_CLIENT_SECRET,
      }),
    ] : []),

    // ── Microsoft Azure AD (Entra ID) ────────────────────────────────────
    ...(process.env.AZURE_AD_CLIENT_ID && process.env.AZURE_AD_CLIENT_SECRET ? [
      AzureADProvider({
        clientId:     process.env.AZURE_AD_CLIENT_ID,
        clientSecret: process.env.AZURE_AD_CLIENT_SECRET,
        tenantId:     process.env.AZURE_AD_TENANT_ID ?? "common",
      }),
    ] : []),

    // ── Okta ─────────────────────────────────────────────────────────────
    ...(process.env.OKTA_CLIENT_ID && process.env.OKTA_CLIENT_SECRET && process.env.OKTA_ISSUER ? [
      OktaProvider({
        clientId:     process.env.OKTA_CLIENT_ID,
        clientSecret: process.env.OKTA_CLIENT_SECRET,
        issuer:       process.env.OKTA_ISSUER,
      }),
    ] : []),
  ],

  callbacks: {
    async signIn({ user, account }) {
      // For OAuth sign-ins auto-provision the user in our DB
      if (account?.provider !== "credentials" && user.email) {
        try {
          const dbUser = await findOrCreateOAuthUser(
            user.email,
            user.name ?? "",
            "",
          );
          user.id = dbUser.id;
          (user as unknown as Record<string, unknown>).role = dbUser.role;
          (user as unknown as Record<string, unknown>).org  = dbUser.org;
        } catch { return false; }
      }
      return true;
    },
    async jwt({ token, user }) {
      if (user) {
        token.id   = user.id;
        token.role = (user as { role?: string }).role ?? "viewer";
        token.org  = (user as { org?: string }).org  ?? "";
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as { id?: string }).id    = token.id as string;
        (session.user as { role?: string }).role = token.role as string;
        (session.user as { org?: string }).org   = token.org as string;
      }
      return session;
    },
  },
};
