import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Forge serves the Custom UI from the build output; manifest.yml's
// `context-panel` resource points at static/context-panel/build.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: 'build', emptyOutDir: true },
});
