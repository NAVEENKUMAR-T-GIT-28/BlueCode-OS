import "dotenv/config";
import { readFile } from "node:fs/promises";
import bcrypt from "bcryptjs";
import { loadConfig } from "../src/config/env.js";
const { db } = await import("../src/infrastructure/database/supabase.js");
const { seedDemoWorkspace } = await import("../src/modules/workspace/services/demoSeed.js");
const { seedSuperAdmin } = await import("../src/modules/admin/services/seedSuperAdmin.js");
const demo = JSON.parse(await readFile(new URL("../../frontend/src/mock-backend/demoData.json", import.meta.url), "utf8"));

function dataOrThrow({ data, error }) {
  if (error) throw error;
  return data;
}

try {
  const config = loadConfig();
  if (config.nodeEnv === "production") throw new Error("Demo/admin seeding is disabled in production.");
  if (!config.supabaseConfigured) throw new Error("Configure the real SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env before seeding.");
  const email = String(process.env.DEMO_USER_EMAIL || "").trim().toLowerCase();
  const password = process.env.DEMO_USER_PASSWORD || "";
  if (!email || password.length < 8) {
    throw new Error("Set DEMO_USER_EMAIL and a DEMO_USER_PASSWORD of at least 8 characters in backend/.env first.");
  }
  const adminEmail = String(process.env.ADMIN_USER_EMAIL || "").trim().toLowerCase();
  const adminPassword = process.env.ADMIN_USER_PASSWORD || "";
  if (!adminEmail || !adminEmail.includes("@") || adminPassword.length < 8) {
    throw new Error("Set ADMIN_USER_EMAIL and an ADMIN_USER_PASSWORD of at least 8 characters in backend/.env first.");
  }

  let user = dataOrThrow(await db.from("users").select("id,startup_id,name,email").eq("email", email).maybeSingle());
  if (!user) {
    const created = dataOrThrow(await db.rpc("register_startup_user", {
      p_name: demo.user.name,
      p_email: email,
      p_password_hash: await bcrypt.hash(password, 12),
      p_trial_ends_at: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString(),
      p_legal_consents: [],
      p_ip: null,
      p_user_agent: "BlueCode OS development seed"
    }));
    user = Array.isArray(created) ? created[0] : created;
  }
  if (!user?.id || !user?.startup_id) throw new Error("Demo user could not be created.");

  // Separate control-plane identity: this never creates a founder users/startup/subscription row.
  await seedSuperAdmin(adminEmail, adminPassword);

  const seeded = await seedDemoWorkspace(user.startup_id, user.id);
  console.log(JSON.stringify({ email, ...seeded, adminEmail, admin: "seeded" }));
} catch (error) {
  console.error(`[seed-demo] ${error.message}`);
  process.exitCode = 1;
}
