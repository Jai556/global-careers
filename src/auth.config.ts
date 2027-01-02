import type { NextAuthConfig } from 'next-auth';
import Google from 'next-auth/providers/google';

const googleClientId = process.env.GOOGLE_CLIENT_ID || process.env.AUTH_GOOGLE_ID || '';
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET || process.env.AUTH_GOOGLE_SECRET || '';

export const isGoogleOAuthConfigured = Boolean(googleClientId && googleClientSecret);

export const authConfig = {
  trustHost: true,
  theme: { colorScheme: 'dark', brandColor: '#ffffff', buttonText: '#050b1d', logo: '/logo-192.png' },
  pages: { signIn: '/signin', error: '/signin' },
  providers: [
    Google({
      clientId: googleClientId,
      clientSecret: googleClientSecret,
      allowDangerousEmailAccountLinking: true
    })
  ],
  session: {
    strategy: 'jwt'
  },
  secret: process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET,
  callbacks: {
    async jwt({ token, user }) {
      if (user?.id) {
        token.userId = user.id;
        token.sub = user.id;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        const resolvedId = (token.sub || token.userId) as string | undefined;
        if (resolvedId) {
          session.user.id = resolvedId;
        }
      }
      return session;
    }
  }
} satisfies NextAuthConfig;

export default authConfig;
