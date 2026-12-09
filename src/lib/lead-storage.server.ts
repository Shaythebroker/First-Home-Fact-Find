import { getSql, hasPostgresUrl } from "./db";
import type { LeadPayload } from "./admin/fields";
export async function saveVerifiedLead(lead: {
  id: string;
  payload: LeadPayload;
  answers: unknown;
  verifiedAt: string;
}) {
  if (process.env.NODE_ENV === "production" && !hasPostgresUrl())
    throw new Error("Lead storage requires Postgres");
  const sql = await getSql();
  await sql`insert into booking_leads(id,payload,answers,verified_at) values(${lead.id},${JSON.stringify(lead.payload)}::jsonb,${JSON.stringify(lead.answers)}::jsonb,${lead.verifiedAt}::timestamptz) on conflict(id) do nothing`;
}
