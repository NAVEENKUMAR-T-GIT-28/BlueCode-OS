import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

const sourceDirectory = fileURLToPath(new URL("./src", import.meta.url));

export default defineConfig({
  ...(process.env.BLUECODE_ISOLATED_DEV === "1" ? { envDir: false } : {}),
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": sourceDirectory } },
});
