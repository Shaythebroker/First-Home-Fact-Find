create table if not exists admin_sms_challenges (
 token_hash text primary key,
 credential_version text not null,
 verification_sid text,
 attempts integer not null default 0,
 expires_at timestamptz not null,
 created_at timestamptz not null default now()
);
create table if not exists admin_sms_sends (
 id bigserial primary key,
 created_at timestamptz not null default now()
);
create index if not exists admin_sms_sends_date_idx on admin_sms_sends(created_at);
