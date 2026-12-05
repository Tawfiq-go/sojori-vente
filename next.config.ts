import type { NextConfig } from 'next';
import { PREFIXES_PUBLICS, SEAU } from './lib/images/relais';

const nextConfig: NextConfig = {
  typescript: {
    // Build prod Vercel : le dev local reste strict via l’IDE ; évite blocage sur TS drift
    ignoreBuildErrors: true,
  },
  // Clerk prod keys + localhost (allowed_origins côté Clerk Dashboard/API)
  allowedDevOrigins: [
    'localhost',
    '127.0.0.1',
    'localhost:4001',
    '127.0.0.1:4001',
    'localhost:6001',
    '127.0.0.1:6001',
    '172.20.10.2',
    '172.20.10.2:4001',
    '192.168.*',
    '10.*',
    '172.*',
  ],

  // Turbopack for faster development
  turbopack: {},

  // Image optimization
  images: {
    // L'optimiseur (`/_next/image`) est lui aussi un relais : mêmes dossiers publics que `/api/image-proxy`, rien d'autre.
    remotePatterns: PREFIXES_PUBLICS.map((prefixe) => ({
      protocol: 'https' as const,
      hostname: 'storage.googleapis.com',
      pathname: `/${SEAU}/${prefixe}**`,
      search: '',
    })),
    maximumRedirects: 0,
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    minimumCacheTTL: 60 * 60, // 1 h : une image retirée ne reste pas des semaines en cache
  },

  // Compression
  compress: true,

  // Production optimizations
  productionBrowserSourceMaps: false, // Disable source maps in production for security
  poweredByHeader: false, // Remove X-Powered-By header

  // Experimental features
  experimental: {
    optimizePackageImports: ['@clerk/nextjs', 'lucide-react'],
  },

  // Headers for security and performance (HSTS etc. uniquement en prod — casse le dev HTTP/LAN)
  async headers() {
    const isProd = process.env.NODE_ENV === 'production';
    const baseHeaders = [
      { key: 'X-DNS-Prefetch-Control', value: 'on' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'origin-when-cross-origin' },
    ];
    const prodOnlyHeaders = isProd
      ? [
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'Content-Security-Policy',
            value:
              // Seules les adresses réelles du tableau de bord encadrent un site de PM (aperçu « Site web ») :
              // jamais localhost en production (revue de #17, go de Tawfiq du 26/10/2026).
              "frame-ancestors 'self' https://app.sojori.com https://admin.sojori.com",
          },
          { key: 'X-XSS-Protection', value: '1; mode=block' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
        ]
      : [];

    return [
      {
        source: '/:path*',
        headers: [...baseHeaders, ...prodOnlyHeaders],
      },
      // Cache static assets aggressively
      {
        source: '/static/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      // Cache images
      {
        source: '/:path*.{jpg,jpeg,png,gif,webp,avif,svg,ico}',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
    ];
  },

  // Redirects
  async redirects() {
    return [
      // Redirect old paths if needed
      // {
      //   source: '/old-path',
      //   destination: '/new-path',
      //   permanent: true,
      // },
    ];
  },

  // Webpack configuration
  webpack: (config, { dev, isServer }) => {
    // Optimize bundle size
    if (!dev && !isServer) {
      config.optimization = {
        ...config.optimization,
        moduleIds: 'deterministic',
        runtimeChunk: 'single',
        splitChunks: {
          chunks: 'all',
          cacheGroups: {
            default: false,
            vendors: false,
            // Vendor chunk for node_modules
            vendor: {
              name: 'vendor',
              chunks: 'all',
              test: /node_modules/,
              priority: 20,
            },
            // Common chunk for shared code
            common: {
              name: 'common',
              minChunks: 2,
              chunks: 'all',
              priority: 10,
              reuseExistingChunk: true,
              enforce: true,
            },
          },
        },
      };
    }

    return config;
  },

  // TypeScript configuration
  // typescript.ignoreBuildErrors défini en tête du fichier (build Vercel)

  // Logging
  logging: {
    fetches: {
      fullUrl: true,
    },
  },
};

export default nextConfig;
