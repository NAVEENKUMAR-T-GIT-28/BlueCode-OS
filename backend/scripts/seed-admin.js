import 'dotenv/config';
import { loadConfig } from '../src/config/env.js';

try {
  const config = loadConfig();
  if (config.nodeEnv === 'production') throw new Error('Admin seeding is disabled in production.');
  if (!config.supabaseConfigured) throw new Error('Configure the real SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env before seeding.');
  const { seedSuperAdmin } = await import('../src/modules/admin/services/seedSuperAdmin.js');
  const admin = await seedSuperAdmin(process.env.ADMIN_USER_EMAIL, process.env.ADMIN_USER_PASSWORD);
  console.log(JSON.stringify({ email: admin.email, admin: 'seeded' }));
} catch (error) {
  console.error(`[seed-admin] ${error.message}`);
  process.exitCode = 1;
}
