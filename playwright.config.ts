import { mkdirSync } from 'node:fs'
import { defineConfig } from '@playwright/test'
for (const dir of ['evidence/v052', 'evidence/v054']) mkdirSync(dir, { recursive: true })
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.e2e.ts',
  workers: 1,
  timeout: 90000,
  reporter: 'list',
})
