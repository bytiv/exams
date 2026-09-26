import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { contentPlugin, singleFile } from './server/plugin.ts'

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), contentPlugin(), singleFile()],
  build: { cssCodeSplit: false },
})
