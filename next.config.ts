import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ['pdf-parse', 'pdfjs-dist', '@napi-rs/canvas'],
  outputFileTracingIncludes: {
    '/api/user/*': [
      './node_modules/pdfjs-dist/legacy/build/pdf.worker.*',
      './node_modules/pdf-parse/dist/pdf-parse/**/pdf.worker.*',
    ],
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'img.logo.dev',
      },
    ],
  },
};

export default nextConfig;
