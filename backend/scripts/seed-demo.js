import "dotenv/config";
import { loadConfig } from "../src/config/env.js";
const { db } = await import("../src/infrastructure/database/supabase.js");
const { seedDemoWorkspace } = await import("../src/modules/workspace/services/demoSeed.js");
const { seedSuperAdmin } = await import("../src/modules/admin/services/seedSuperAdmin.js");

function dataOrThrow({ data, error }) {
  if (error) throw error;
  return data;
}

try {
  const config = loadConfig();
  if (config.nodeEnv === "production") throw new Error("Demo/admin seeding is disabled in production.");
  if (!config.supabaseConfigured) throw new Error("Configure the real SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env before seeding.");
  const email = String(process.env.DEMO_USER_EMAIL || "").trim().toLowerCase();
  if (!email) throw new Error("Set DEMO_USER_EMAIL to a registered development Founder.");
  const adminEmail = String(process.env.ADMIN_USER_EMAIL || "").trim().toLowerCase();
  const adminPassword = process.env.ADMIN_USER_PASSWORD || "";
  if (!adminEmail || !adminEmail.includes("@") || adminPassword.length < 8) {
    throw new Error("Set ADMIN_USER_EMAIL and an ADMIN_USER_PASSWORD of at least 8 characters in backend/.env first.");
  }

  const user = dataOrThrow(await db.from("users").select("id,startup_id").eq("email", email).maybeSingle());
  if (!user) throw new Error("Register the development Founder and review the agreements before running seed:demo.");

  // Separate control-plane identity: this never creates a founder users/startup/subscription row.
  const existingAdmin = dataOrThrow(await db.from("admin_users").select("id").eq("email",adminEmail).maybeSingle());
  if (!existingAdmin) await seedSuperAdmin(adminEmail, adminPassword);

  const seeded = await seedDemoWorkspace(user.startup_id);
  console.log(JSON.stringify({ email, ...seeded, adminEmail, admin: "seeded" }));
} catch (error) {
  console.error(`[seed-demo] ${error.message}`);
  process.exitCode = 1;
}
