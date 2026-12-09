-- OTP-verified leads and a single environment-configured administrator.
create table if not exists booking_leads (
  id text primary key,
  payload jsonb not null,
  answers jsonb not null,
  verified_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists booking_leads_created_idx on booking_leads(created_at desc, id);
create table if not exists admin_sessions (
  token_hash text primary key,
  credential_version text not null,
  expires_at timestamptz not null
);
create table if not exists admin_login_attempts (
  id bigserial primary key,
  created_at timestamptz not null default now()
);
create index if not exists admin_login_attempts_date_idx on admin_login_attempts(created_at);
create table if not exists admin_totp_use (
  credential_version text primary key,
  last_step bigint not null
);
create table if not exists admin_integrations (
  id integer primary key check (id = 1),
  domain text not null,
  token_ciphertext text not null,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create table if not exists pipedrive_deliveries (
  lead_id text primary key references booking_leads(id),
  domain text not null,
  status text not null check (status in ('sending', 'sent', 'failed', 'review')),
  person_id bigint,
  deal_id bigint,
  error text,
  updated_at timestamptz not null default now()
);
create table if not exists admin_audit (
  id bigserial primary key,
  action text not null,
  lead_id text,
  created_at timestamptz not null default now()
);
