import { z } from "zod";
import { getSql } from "../db";
import {
  AdminError,
  login,
  logout,
  protectRequest,
  requireAdmin,
  session,
  startSmsLogin,
  resendSmsLogin,
  finishSmsLogin,
} from "./auth.server";
import { LEAD_FIELDS, type IntegrationConfig } from "./fields.ts";
import { PipedriveError } from "./pipedrive.ts";
import {
  integration,
  listDeals,
  loadCatalog,
  reconcileLead,
  saveConnection,
  saveMapping,
  sendLead,
  assignDealOwner,
} from "./integration.server";
const id = z.string().min(1).max(100);
const config = z
  .object({
    pipelineId: z.number().int().positive(),
    stageId: z.number().int().positive(),
    ownerId: z.number().int().positive().optional(),
    mappings: z
      .array(
        z
          .object({
            source: z.enum(LEAD_FIELDS),
            target: z.string().max(100),
            options: z.record(z.string().max(100), z.number().int().positive()).optional(),
          })
          .strict(),
      )
      .max(15),
  })
  .strict();
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status") }),
  z.object({
    action: z.literal("login"),
    username: z.string().trim().min(1).max(150),
    password: z.string().min(1).max(256),
    code: z.string().regex(/^\d{6}$/),
  }),
  z.object({
    action: z.literal("startSmsLogin"),
    username: z.string().trim().min(1).max(150),
    password: z.string().min(1).max(256),
  }),
  z.object({ action: z.literal("resendSmsLogin") }),
  z.object({ action: z.literal("finishSmsLogin"), code: z.string().regex(/^\d{6}$/) }),
  z.object({ action: z.literal("logout") }),
  z.object({
    action: z.literal("leads"),
    search: z.string().max(150).default(""),
    page: z.number().int().min(0).max(100000).default(0),
  }),
  z.object({
    action: z.literal("connect"),
    domain: z.string().max(100),
    token: z.string().trim().max(512),
  }),
  z.object({ action: z.literal("catalog") }),
  z.object({ action: z.literal("mapping"), config }),
  z.object({
    action: z.literal("deals"),
    pipelineId: z.number().int().positive(),
    cursor: z.string().max(2000).optional(),
  }),
  z.object({ action: z.literal("send"), leadId: id }),
  z.object({ action: z.literal("assignOwner"), leadId: id }),
  z.object({
    action: z.literal("reconcile"),
    leadId: id,
    dealId: z.number().int().positive().nullable(),
    confirmNoDeal: z.boolean(),
  }),
  z.object({ action: z.literal("activity"), leadId: id }),
  z.object({ action: z.literal("security") }),
]);
export async function handleAdmin(
  raw: unknown,
): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  try {
    protectRequest();
    const parsed = input.safeParse(raw);
    if (!parsed.success) throw new AdminError("Check the form fields and try again.");
    const data = parsed.data;
    if (data.action === "status") return { ok: true, data: await session() };
    if (data.action === "login")
      return { ok: true, data: await login(data.username, data.password, data.code) };
    if (data.action === "startSmsLogin")
      return { ok: true, data: await startSmsLogin(data.username, data.password) };
    if (data.action === "resendSmsLogin") return { ok: true, data: await resendSmsLogin() };
    if (data.action === "finishSmsLogin")
      return { ok: true, data: await finishSmsLogin(data.code) };
    await requireAdmin();
    let result: unknown;
    switch (data.action) {
      case "logout":
        await logout();
        result = { loggedOut: true };
        break;
      case "leads": {
        const sql = await getSql(),
          search = `%${data.search}%`;
        const leads =
          await sql`select l.id,l.payload,l.verified_at,l.created_at,d.status as delivery_status,d.deal_id,d.person_id,d.error as delivery_error,d.domain as delivery_domain from booking_leads l left join pipedrive_deliveries d on d.lead_id=l.id where l.payload->>'Client Name' ilike ${search} or l.payload->>'Client Email' ilike ${search} or l.payload->>'Client Mobile' ilike ${search} order by l.created_at desc,l.id limit 25 offset ${data.page * 25}`;
        const [count] = await sql<{
          total: number;
        }>`select count(*)::int as total from booking_leads where payload->>'Client Name' ilike ${search} or payload->>'Client Email' ilike ${search} or payload->>'Client Mobile' ilike ${search}`;
        const [stats] =
          await sql`select count(*)::int as total,count(*) filter(where created_at>=now()-interval '24 hours')::int as today,(select count(*)::int from pipedrive_deliveries where status='sent') as sent,(select count(*)::int from pipedrive_deliveries where status in ('review','failed','sending')) as attention from booking_leads`;
        const connection = await integration();
        result = {
          leads,
          total: count.total,
          stats,
          integration: {
            connected: !!connection,
            domain: connection?.domain ?? "",
            configured: !!connection?.config.stageId,
          },
        };
        break;
      }
      case "connect":
        result = await saveConnection(data.domain, data.token);
        break;
      case "catalog":
        result = await loadCatalog();
        break;
      case "mapping":
        result = await saveMapping(data.config as IntegrationConfig);
        break;
      case "deals":
        result = await listDeals(data.pipelineId, data.cursor);
        break;
      case "assignOwner":
        result = await assignDealOwner(data.leadId);
        break;
      case "send":
        result = await sendLead(data.leadId);
        break;
      case "reconcile":
        result = await reconcileLead(data.leadId, data.dealId, data.confirmNoDeal);
        break;
      case "activity": {
        const sql = await getSql();
        result =
          await sql`select id,action,details,created_at from lead_activity where lead_id=${data.leadId} order by id desc limit 100`;
        break;
      }
      case "security": {
        const sql = await getSql();
        result = {
          events:
            await sql`select action,lead_id,created_at from admin_audit order by id desc limit 50`,
          twoFactor: true,
          sessionHours: 8,
        };
        break;
      }
    }
    return { ok: true, data: result };
  } catch (err) {
    if (err instanceof AdminError || err instanceof PipedriveError)
      return { ok: false, error: err.message };
    console.error("[admin] request failed");
    return {
      ok: false,
      error: "The request could not be completed. Check the database connection and try again.",
    };
  }
}
