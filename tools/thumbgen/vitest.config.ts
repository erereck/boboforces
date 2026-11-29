import { defineProject } from 'vitest/config';

export default defineProject({
  test: { name: 'thumbgen', environment: 'node', include: ['src/**/*.test.ts'] },
});
