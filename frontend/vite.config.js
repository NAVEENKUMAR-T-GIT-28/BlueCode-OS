import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fixedFrontend } from "../backend/scripts/dev-ports.mjs";
import { fileURLToPath } from "node:url";

const sourceDirectory = fileURLToPath(new URL("./src", import.meta.url));

export default defineConfig({
  ...(process.env.BLUECODE_ISOLATED_DEV === "1" ? { envDir: false } : {}),
  plugins: [react(), tailwindcss(), fixedFrontend()],
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  preview: { host: "127.0.0.1", port: 5173, strictPort: true },
  resolve: { alias: { "@": sourceDirectory } },
});
