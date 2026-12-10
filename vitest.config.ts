import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tests/unit/**/*.test.{ts,mjs}'],
  reporters: ['default','json'], outputFile: {json:'.local/evidence/unit/vitest-unit.json'} } });
