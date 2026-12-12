import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const sourceDirectory = fileURLToPath(new URL("./src", import.meta.url));

export default defineConfig(({ mode }) => {
  const adminDirectory = fileURLToPath(new URL(".", import.meta.url));
  const env = loadEnv(mode, adminDirectory, "ADMIN_");
  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { "@": sourceDirectory } },
    server: {
      port: 5174,
      strictPort: true,
      proxy: {
        "/api/admin": { target: env.ADMIN_DEV_API_TARGET || "http://127.0.0.1:4000" },
      },
    },
  };
});
