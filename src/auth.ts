import NextAuth from 'next-auth';
import Google from 'next-auth/providers/google';
import { prisma } from '@/lib/prisma';

const googleClientId = process.env.GOOGLE_CLIENT_ID || process.env.AUTH_GOOGLE_ID || '';
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET || process.env.AUTH_GOOGLE_SECRET || '';

export const isGoogleOAuthConfigured = Boolean(googleClientId && googleClientSecret);

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  providers: [
    Google({
      clientId: googleClientId,
      clientSecret: googleClientSecret
    })
  ],
  session: {
    strategy: 'jwt'
  },
  secret: process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET,
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider !== 'google' || !user.email) {
        return false;
      }

      // Ensure Google confirmed email ownership
      if (profile && (profile as any).email_verified === false) {
        return false;
      }

      const cleanEmail = user.email.toLowerCase().trim();

      await prisma.user.upsert({
        where: { email: cleanEmail },
        update: {
          emailVerified: true,
          image: user.image || undefined
        },
        create: {
          email: cleanEmail,
          name: user.name || null,
          image: user.image || null,
          applicationEmail: cleanEmail,
          applicationEmailLocked: false,
          emailVerified: true,
          preferences: {
            create: {
              targetRoles: ['Software Engineer', 'SDE', 'Backend Developer'],
              preferredCities: [],
              workModes: ['remote', 'onsite', 'hybrid'],
              experienceLevel: 'entry'
            }
          }
        }
      });

      return true;
    },

    async jwt({ token }) {
      if (token.email && !token.userId) {
        const dbUser = await prisma.user.findUnique({
          where: { email: token.email.toLowerCase().trim() },
          select: { id: true }
        });
        if (dbUser) {
          token.userId = dbUser.id;
        }
      }
      return token;
    },

    async session({ session, token }) {
      if (session.user && token.userId) {
        (session.user as any).id = token.userId as string;
      }
      return session;
    }
  }
});
