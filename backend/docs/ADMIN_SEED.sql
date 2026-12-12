-- Development only. Run after completing database setup in DATABASE_SCHEMA.md.
-- Creates a separate Super Admin identity. This does not insert into founders/users,
-- and does not create a startup or subscription.
insert into public.admin_users (name, email, password_hash, role, is_active)
values (
  'BlueCode Super Admin',
  lower('admin@bluecode.com'),
  crypt('admin@123', gen_salt('bf', 12)),
  'super_admin',
  true
)
on conflict ((lower(email))) do update
set name = excluded.name,
    password_hash = excluded.password_hash,
    role = 'super_admin',
    is_active = true,
    token_version = admin_users.token_version + 1,
    updated_at = now();
