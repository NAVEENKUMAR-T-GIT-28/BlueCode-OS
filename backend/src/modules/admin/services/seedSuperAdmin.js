import bcrypt from 'bcryptjs';
import { db } from '../../../infrastructure/database/supabase.js';

function dataOrThrow({ data, error }) {
  if (error) throw error;
  return data;
}

export async function seedSuperAdmin(emailInput, password) {
  const email = String(emailInput || '').trim().toLowerCase();
  if (!email || !email.includes('@') || String(password || '').length < 8) {
    throw new Error('Set ADMIN_USER_EMAIL and an ADMIN_USER_PASSWORD of at least 8 characters in backend/.env first.');
  }
  let admin = dataOrThrow(await db.from('admin_users').select('id,token_version').eq('email', email).maybeSingle());
  const passwordHash = await bcrypt.hash(password, 12);
  if (!admin) {
    admin = dataOrThrow(await db.from('admin_users').insert({
      name: 'BlueCode Super Admin', email, password_hash: passwordHash,
      role: 'super_admin', is_active: true,
    }).select('id,token_version').single());
  } else {
    admin = dataOrThrow(await db.from('admin_users').update({
      name: 'BlueCode Super Admin', password_hash: passwordHash, role: 'super_admin',
      is_active: true, token_version: Number(admin.token_version) + 1,
    }).eq('id', admin.id).select('id,token_version').single());
  }
  return { id: admin.id, email, createdOrRefreshed: true };
}
