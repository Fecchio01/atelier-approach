import type { NextConfig } from 'next';
import { withWorkflow } from 'workflow/next';

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  allowedDevOrigins: ['127.0.0.1'],
  outputFileTracingRoot: __dirname,
  serverExternalPackages: ['@duckdb/node-api', '@duckdb/node-bindings'],
  // The service worker of the notices: the browser must always ask for the newest one.
  headers: async () => [{ source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache, max-age=0, must-revalidate' }] }]
};

export default withWorkflow(nextConfig);
