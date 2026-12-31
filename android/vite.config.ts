import { resolve } from 'node:path'
export default {
  root: resolve('android/ui'),
  base: './',
  build: { outDir: resolve('.sdk/android/assets'), emptyOutDir: true, target: 'chrome93' },
}
