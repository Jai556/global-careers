import { SITE_URL } from '@/lib/siteUrl';
import type { MetadataRoute } from 'next';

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
