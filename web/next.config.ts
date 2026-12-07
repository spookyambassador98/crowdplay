import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Source maps only for the E2E coverage build, so coverage maps back to src/.
  productionBrowserSourceMaps: process.env.E2E_COVERAGE === '1',
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
