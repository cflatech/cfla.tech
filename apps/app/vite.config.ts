import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { vanillaExtractPlugin } from "@vanilla-extract/vite-plugin";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import { developmentAccess } from "./dev-access.ts";

export default defineConfig({
	server: { port: 3000, strictPort: true, cors: false },
	plugins: [
		developmentAccess(),
		tanstackStart(),
		nitro({ preset: "node-server" }),
		viteReact(),
		vanillaExtractPlugin(),
	],
});
