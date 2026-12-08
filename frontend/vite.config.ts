import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173 },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/gsap/')) return 'gsap';
          if (id.includes('/node_modules/motion/')) return 'motion';
          if (id.includes('/node_modules/lenis/')) return 'lenis';
          return undefined;
        },
      },
    },
  },
});
