import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import viteReact from '@vitejs/plugin-react';
import { nitro } from 'nitro/vite';
import { defineConfig } from 'vite';
import { vanillaExtractPlugin } from '@vanilla-extract/vite-plugin';


export default defineConfig({
  server: { port: 3000, strictPort: true },
  plugins: [tanstackStart(), nitro({ preset: 'node-server' }), viteReact(), vanillaExtractPlugin()],
});
