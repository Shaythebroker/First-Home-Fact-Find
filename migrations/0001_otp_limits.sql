-- Durable booking OTP rate-limit events (shared Postgres in production).
create table if not exists otp_events (
  id bigserial primary key,
  kind text not null,
  subject text not null,
  created_at timestamptz not null default now()
);

create index if not exists otp_events_kind_subject_created_idx
  on otp_events (kind, subject, created_at desc);

create index if not exists otp_events_kind_created_idx
  on otp_events (kind, created_at desc);
