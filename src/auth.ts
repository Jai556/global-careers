import NextAuth from 'next-auth';
import { PrismaAdapter } from '@auth/prisma-adapter';
import { prisma } from '@/lib/prisma';
import authConfig, { isGoogleOAuthConfigured } from '@/auth.config';

export { isGoogleOAuthConfigured };

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: PrismaAdapter(prisma),
  session: {
    strategy: 'jwt'
  },
  callbacks: {
    ...authConfig.callbacks,
    async signIn({ user, account, profile }) {
      if (account?.provider !== 'google' || !user.email) {
        return false;
      }

      if (profile && (profile as any).email_verified === false) {
        return false;
      }

      const cleanEmail = user.email.toLowerCase().trim();
      user.email = cleanEmail;

      const existing = await prisma.user.findUnique({
        where: { email: cleanEmail },
        select: { id: true, emailVerified: true }
      });

      if (existing && !Boolean(existing.emailVerified)) {
        await prisma.user.update({
          where: { id: existing.id },
          data: {
            emailVerified: new Date(),
            image: user.image || undefined
          }
        });
      }

      return true;
    },
    async jwt({ token, user }) {
      if (user?.id) {
        token.userId = user.id;
        token.sub = user.id;
      } else if (token.email && !token.sub && !token.userId) {
        const dbUser = await prisma.user.findUnique({
          where: { email: token.email.toLowerCase().trim() },
          select: { id: true }
        });
        if (dbUser) {
          token.userId = dbUser.id;
          token.sub = dbUser.id;
        }
      }
      return token;
    }
  },
  events: {
    async createUser({ user }) {
      if (!user.id || !user.email) return;
      const cleanEmail = user.email.toLowerCase().trim();
      const current = await prisma.user.findUnique({
        where: { id: user.id },
        select: { applicationEmail: true, emailVerified: true }
      }).catch(() => null);

      await prisma.user.update({
        where: { id: user.id },
        data: {
          email: cleanEmail,
          ...(current?.applicationEmail ? {} : { applicationEmail: cleanEmail, applicationEmailLocked: false }),
          ...(current?.emailVerified ? {} : { emailVerified: new Date() })
        }
      }).catch(() => {});

      await prisma.userPreference.upsert({
        where: { userId: user.id },
        update: {},
        create: {
          userId: user.id,
          targetRoles: ['Software Engineer', 'SDE', 'Backend Developer'],
          preferredCities: [],
          workModes: ['remote', 'onsite', 'hybrid'],
          experienceLevel: 'entry'
        }
      }).catch(() => {});
    }
  }
});
