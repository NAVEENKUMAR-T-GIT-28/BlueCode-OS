import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const sourceDirectory = fileURLToPath(new URL("./src", import.meta.url));

export default defineConfig(({ mode }) => {
  const adminDirectory = fileURLToPath(new URL(".", import.meta.url));
  const env = loadEnv(mode, adminDirectory, "ADMIN_");
  if (mode === 'development' && env.ADMIN_DEV_API_TARGET && new URL(env.ADMIN_DEV_API_TARGET).port !== '4000')
    throw Error('Development Admin API requires port 4000');
  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { "@": sourceDirectory } },
    preview: { port: 5174, strictPort: true },
    server: {
      port: 5174,
      strictPort: true,
      proxy: {
        "/api/admin": { target: env.ADMIN_DEV_API_TARGET || "http://127.0.0.1:4000" },
      },
    },
  };
});
