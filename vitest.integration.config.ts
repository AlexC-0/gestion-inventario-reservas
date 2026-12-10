import { defineConfig } from 'vitest/config';
import { loadEnvFile } from 'node:process';
loadEnvFile('.env');
export default defineConfig({ test: { include: ['tests/integration/**/*.test.ts'], fileParallelism: false,
  testTimeout: 20000, hookTimeout: 30000, reporters: ['default','json'],
  outputFile: {json:'.local/evidence/integration/vitest-integration.json'} } });
