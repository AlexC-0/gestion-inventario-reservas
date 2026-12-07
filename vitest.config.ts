import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tests/unit/**/*.test.ts'],
  reporters: ['default','json'], outputFile: {json:'.local/evidence/delivery-3/vitest-unit.json'} } });
