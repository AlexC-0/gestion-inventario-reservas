import { defineConfig } from 'vitest/config';
export default defineConfig({test:{
  include:['tests/visitors/**/*.test.ts'],fileParallelism:false,testTimeout:20000,hookTimeout:30000,
  reporters:['default','json'],outputFile:{json:'.local/visitors/integration.json'},
}});
