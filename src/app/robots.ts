import type { MetadataRoute } from 'next';

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.BACKEND_API_URL ||
  'https://search-smoky-xi.vercel.app'
).replace(/\/$/, '');

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/jobs', '/companies', '/contact', '/privacy', '/terms', '/logo-192.png', '/brand-mark.png', '/opengraph-image'],
        disallow: ['/api/', '/dashboard'],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
