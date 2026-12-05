import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@kora/db', '@kora/domain'],
  serverExternalPackages: ['exceljs', 'jspdf', 'jspdf-autotable'],
};

export default nextConfig;
