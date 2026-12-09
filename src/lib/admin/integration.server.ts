import { getSql } from "../db";
import { AdminError, audit } from "./auth.server";
import { seal, unseal } from "./crypto.ts";
import {
  catalog,
  mappedBodies,
  pdClient,
  PipedriveError,
  pipedriveHost,
  validateMapping,
} from "./pipedrive.ts";
import type { IntegrationConfig, LeadPayload } from "./fields.ts";
type Stored = { domain: string; token_ciphertext: string; config: Partial<IntegrationConfig> };
function key() {
  const key = process.env.ADMIN_ENCRYPTION_KEY?.trim();
  if (!key || !/^[a-f0-9]{64}$/i.test(key))
    throw new AdminError(
      "Set ADMIN_ENCRYPTION_KEY in Vercel Production before saving a Pipedrive token.",
    );
  return key;
}
export async function integration() {
  const sql = await getSql();
  const [row] =
    await sql<Stored>`select domain,token_ciphertext,config from admin_integrations where id=1`;
  return row;
}
async function connection() {
  const row = await integration();
  if (!row) throw new AdminError("Connect Pipedrive first.");
  let token: string;
  try {
    token = unseal(row.token_ciphertext, key());
  } catch (err) {
    if (err instanceof AdminError) throw err;
    throw new AdminError(
      "The saved token could not be decrypted. Re-enter it using the current encryption key.",
    );
  }
  return { row, client: pdClient(row.domain, token) };
}
export async function saveConnection(domainInput: string, token: string) {
  const domain = pipedriveHost(domainInput),
    previous = await integration();
  const encryptionKey = key();
  if (!token && previous?.domain !== domain) throw new AdminError("Enter a Pipedrive API token.");
  const secret = token || unseal(previous!.token_ciphertext, encryptionKey);
  await pdClient(domain, secret)("/pipelines?limit=1");
  const sql = await getSql();
  await sql`insert into admin_integrations(id,domain,token_ciphertext) values(1,${domain},${seal(secret, encryptionKey)}) on conflict(id) do update set config=case when admin_integrations.domain=excluded.domain then admin_integrations.config else '{}'::jsonb end, domain=excluded.domain,token_ciphertext=excluded.token_ciphertext,updated_at=now()`;
  await audit("pipedrive.connection_saved");
  return { domain };
}
export async function loadCatalog() {
  const { row, client } = await connection();
  return { domain: row.domain, config: row.config, catalog: await catalog(client) };
}
export async function saveMapping(config: IntegrationConfig) {
  const { row, client } = await connection();
  validateMapping(config, await catalog(client));
  const sql = await getSql();
  const updated =
    await sql`update admin_integrations set config=${JSON.stringify(config)}::jsonb,updated_at=now() where id=1 and token_ciphertext=${row.token_ciphertext} returning id`;
  if (!updated.length) throw new AdminError("The connection changed. Refresh and save again.");
  await audit("pipedrive.mapping_saved");
  return { saved: true };
}
export async function listDeals(pipelineId: number, cursor?: string) {
  const { client } = await connection();
  const result = await client<
    Array<{ id: number; title: string; status: string; pipeline_id: number; stage_id: number }>
  >(
    `/deals?pipeline_id=${pipelineId}&limit=25&sort_by=add_time&sort_direction=desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
  );
  return {
    deals: result.data.map(({ id, title, status, pipeline_id, stage_id }) => ({
      id,
      title,
      status,
      pipeline_id,
      stage_id,
    })),
    nextCursor: result.additional_data?.next_cursor ?? null,
  };
}
function configOf(row: Stored): IntegrationConfig {
  if (!row.config.pipelineId || !row.config.stageId || !row.config.mappings)
    throw new AdminError("Save a pipeline, stage and field mapping first.");
  return row.config as IntegrationConfig;
}
export async function sendLead(leadId: string) {
  const { row, client } = await connection(),
    config = configOf(row),
    sql = await getSql();
  const [lead] = await sql<{
    payload: LeadPayload;
  }>`select payload from booking_leads where id=${leadId}`;
  if (!lead) throw new AdminError("Lead not found.");
  const bodies = mappedBodies(lead.payload, config, await catalog(client), leadId);
  // Atomic claim prevents simultaneous clicks/workers from creating multiple deals.
  const claimed = await sql<{
    person_id: number | null;
  }>`insert into pipedrive_deliveries(lead_id,domain,status) values(${leadId},${row.domain},'sending') on conflict(lead_id) do update set status='sending',error=null,updated_at=now() where pipedrive_deliveries.status='failed' and pipedrive_deliveries.domain=excluded.domain returning person_id`;
  if (!claimed.length)
    throw new AdminError(
      "This lead was already sent or is awaiting review. Refresh its status before continuing.",
    );
  let writeStarted = false;
  try {
    let personId = claimed[0].person_id;
    if (!personId) {
      writeStarted = true;
      const result = await client<{ id: number }>("/persons", "POST", bodies.person);
      if (!Number.isSafeInteger(result.data.id))
        throw new PipedriveError("Pipedrive returned no contact ID.", true);
      personId = result.data.id;
      await sql`update pipedrive_deliveries set person_id=${personId},updated_at=now() where lead_id=${leadId}`;
    }
    writeStarted = true;
    const result = await client<{ id: number }>("/deals", "POST", {
      ...bodies.deal,
      person_id: personId,
    });
    if (!Number.isSafeInteger(result.data.id))
      throw new PipedriveError("Pipedrive returned no deal ID.", true);
    await sql`update pipedrive_deliveries set status='sent',deal_id=${result.data.id},error=null,updated_at=now() where lead_id=${leadId}`;
    await audit("pipedrive.lead_sent", leadId);
    return { dealId: result.data.id, domain: row.domain };
  } catch (err) {
    const uncertain = err instanceof PipedriveError ? err.uncertain : writeStarted;
    const message =
      err instanceof PipedriveError ? err.message : "Delivery could not be confirmed.";
    await sql`update pipedrive_deliveries set status=${uncertain ? "review" : "failed"},error=${message},updated_at=now() where lead_id=${leadId}`;
    throw new AdminError(
      uncertain
        ? `${message} Check Pipedrive for the contact/deal before resolving this lead in the dashboard.`
        : message,
    );
  }
}
export async function reconcileLead(leadId: string, dealId: number | null, confirmNoDeal: boolean) {
  const { row, client } = await connection(),
    sql = await getSql();
  const [delivery] = await sql<{
    status: string;
    domain: string;
    updated_at: Date;
  }>`select status,domain,updated_at from pipedrive_deliveries where lead_id=${leadId}`;
  if (
    !delivery ||
    delivery.domain !== row.domain ||
    !["review", "sending"].includes(delivery.status)
  )
    throw new AdminError("This lead does not need reconciliation in this Pipedrive account.");
  if (
    delivery.status === "sending" &&
    Date.now() - new Date(delivery.updated_at).getTime() < 120000
  )
    throw new AdminError("The send may still be running. Wait two minutes before resolving it.");
  if (dealId) {
    const { data } = await client<{ id: number; person_id: number | null }>(`/deals/${dealId}`);
    await sql`update pipedrive_deliveries set status='sent',deal_id=${data.id},person_id=coalesce(${data.person_id},person_id),error=null,updated_at=now() where lead_id=${leadId}`;
    await audit("pipedrive.existing_deal_linked", leadId);
  } else {
    if (!confirmNoDeal)
      throw new AdminError("Confirm that no deal was created before allowing a retry.");
    await sql`update pipedrive_deliveries set status='failed',error='Administrator checked Pipedrive and allowed retry.',updated_at=now() where lead_id=${leadId}`;
    await audit("pipedrive.retry_allowed", leadId);
  }
  return { saved: true };
}
