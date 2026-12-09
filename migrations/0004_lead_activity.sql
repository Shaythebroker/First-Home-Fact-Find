create table if not exists lead_activity (
  id bigserial primary key,
  lead_id text not null references booking_leads(id),
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists lead_activity_lead_idx on lead_activity(lead_id, id);
