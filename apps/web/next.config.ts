import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@kora/db', '@kora/domain'],
};

export default nextConfig;
