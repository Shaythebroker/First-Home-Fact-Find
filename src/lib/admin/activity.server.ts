import { getSql } from "../db";
export async function leadActivity(leadId: string, action: string, details: unknown = {}) {
  const sql = await getSql();
  await sql`insert into lead_activity(lead_id,action,details) values(${leadId},${action},${JSON.stringify(details)}::jsonb)`;
}
