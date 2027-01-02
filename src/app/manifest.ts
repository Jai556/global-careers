import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Global Careers',
    short_name: 'GlobalCareers',
    description:
      'Discover global & startup tech roles with pay shown in your currency, visa sponsorship filters, and AI resume readiness.',
    start_url: '/',
    display: 'standalone',
    background_color: '#050a1a',
    theme_color: '#050a1a',
    icons: [
      {
        src: '/logo-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/favicon.ico',
        sizes: '48x48',
        type: 'image/x-icon',
      },
    ],
  };
}
