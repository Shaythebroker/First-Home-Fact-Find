import {
  LEAD_FIELDS,
  SOURCE_OPTIONS,
  SUPPORTED_TYPES,
  type IntegrationConfig,
  type LeadPayload,
  type PdField,
} from "./fields.ts";
export class PipedriveError extends Error {
  uncertain: boolean;
  constructor(message: string, uncertain = false) {
    super(message);
    this.uncertain = uncertain;
  }
}
export function pipedriveHost(value: string) {
  const domain = value
    .trim()
    .toLowerCase()
    .replace(/^https:\/\//, "")
    .replace(/\/$/, "");
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.pipedrive\.com$/.test(domain))
    throw new PipedriveError("Enter your company domain, such as yourcompany.pipedrive.com.");
  return domain;
}
export type ApiResponse = {
  method: string;
  endpoint: string;
  status: number | null;
  durationMs: number;
  response: unknown;
};
export function safeResponse(value: unknown, token: string): unknown {
  if (typeof value === "string")
    return (token ? value.split(token).join("[REDACTED]") : value).slice(0, 8000);
  if (Array.isArray(value)) return value.slice(0, 100).map((v) => safeResponse(v, token));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .slice(0, 100)
        .map(([k, v]) => [
          k,
          /token|password|secret|authorization|cookie/i.test(k)
            ? "[REDACTED]"
            : safeResponse(v, token),
        ]),
    );
  return value;
}
export function pdClient(
  domain: string,
  token: string,
  fetcher: typeof fetch = fetch,
  observe?: (event: ApiResponse) => Promise<void>,
) {
  const host = pipedriveHost(domain);
  return async function request<T>(
    path: string,
    method = "GET",
    body?: unknown,
  ): Promise<{ data: T; additional_data?: { next_cursor?: string | null } }> {
    const version = path === "/users" && method === "GET" ? "v1" : "v2";
    if (
      version !== "v1" &&
      !/^\/(?:pipelines|stages|dealFields|personFields|deals|persons)(?:[/?]|$)/.test(path)
    )
      throw new Error("Unsupported Pipedrive endpoint");
    const started = Date.now();
    const record = async (status: number | null, response: unknown) => {
      if (method !== "GET")
        await observe?.({
          method,
          endpoint: `/api/${version}${path}`,
          status,
          durationMs: Date.now() - started,
          response: safeResponse(response, token),
        });
    };
    let response: Response;
    try {
      response = await fetcher(`https://${host}/api/${version}${path}`, {
        method,
        headers: { "x-api-token": token, "Content-Type": "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      await record(null, { error: "No response received; the remote result is unknown." });
      throw new PipedriveError(
        "Pipedrive did not respond. Check the connection.",
        method !== "GET",
      );
    }
    let data: any;
    try {
      data = await response.json();
    } catch {
      data = { error: "Response was not valid JSON." };
    }
    await record(response.status, data);
    if (!response.ok) {
      const message =
        response.status === 401 || response.status === 403
          ? "Pipedrive rejected the token or its permissions."
          : response.status === 429
            ? "Pipedrive rate limit reached. Try again later."
            : `Pipedrive returned HTTP ${response.status}. Check the field mapping and account configuration.`;
      throw new PipedriveError(message, method !== "GET" && response.status >= 500);
    }
    try {
      if (data.success !== true || data.data == null) throw new Error();
      return data;
    } catch {
      throw new PipedriveError("Pipedrive returned an unexpected response.", method !== "GET");
    }
  };
}
export type PdClient = ReturnType<typeof pdClient>;
export async function allPages<T>(client: PdClient, path: string): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 50; page++) {
    const result = await client<T[]>(
      `${path}?limit=500${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    );
    if (!Array.isArray(result.data))
      throw new PipedriveError("Pipedrive returned an unexpected list.");
    items.push(...result.data);
    cursor = result.additional_data?.next_cursor ?? undefined;
    if (!cursor) return items;
  }
  throw new PipedriveError("This account has too many fields to load in one request.");
}
export type PdUser = { id: number; name: string; active_flag: boolean };
export type Catalog = {
  users: PdUser[];
  pipelines: { id: number; name: string }[];
  stages: { id: number; name: string; pipeline_id: number }[];
  dealFields: PdField[];
  personFields: PdField[];
};
export async function catalog(client: PdClient): Promise<Catalog> {
  const [pipelines, stages, dealFields, personFields, users] = await Promise.all([
    allPages<Catalog["pipelines"][number]>(client, "/pipelines"),
    allPages<Catalog["stages"][number]>(client, "/stages"),
    allPages<PdField>(client, "/dealFields"),
    allPages<PdField>(client, "/personFields"),
    client<PdUser[]>("/users"),
  ]);
  return {
    pipelines,
    stages,
    dealFields,
    personFields,
    users: users.data
      .filter((u) => u.active_flag)
      .map(({ id, name, active_flag }) => ({ id, name, active_flag })),
  };
}
export function targetField(target: string, meta: Catalog) {
  const [entity, code] = target.split(":");
  if (!["deal", "person"].includes(entity) || !/^[a-f0-9]{40}$/.test(code ?? "")) return undefined;
  return (entity === "deal" ? meta.dealFields : meta.personFields).find(
    (f) => f.field_code === code && f.is_custom_field && SUPPORTED_TYPES.includes(f.field_type),
  );
}
const NUMERIC = [
  "Applicant 1 Income",
  "Applicant 2 Income",
  "Dependants",
  "Credit Card Limit",
  "Other Loan Repayments",
  "Deposit Saved",
  "Maximum Purchase Price",
];
export function validateMapping(config: IntegrationConfig, meta: Catalog) {
  if (config.ownerId && !meta.users.some((u) => u.id === config.ownerId && u.active_flag))
    throw new PipedriveError("Choose an active Pipedrive deal owner.");
  if (
    !meta.pipelines.some((p) => p.id === config.pipelineId) ||
    !meta.stages.some((s) => s.id === config.stageId && s.pipeline_id === config.pipelineId)
  )
    throw new PipedriveError("Choose a valid pipeline and one of its stages.");
  const seen = new Set<string>(),
    sources = new Set<string>();
  for (const map of config.mappings) {
    if (!LEAD_FIELDS.includes(map.source) || seen.has(map.target) || sources.has(map.source))
      throw new PipedriveError("Each source and destination can be mapped only once.");
    seen.add(map.target);
    sources.add(map.source);
    if (map.target === "deal:value") {
      if (!NUMERIC.includes(map.source))
        throw new PipedriveError("Deal value requires a numeric source.");
      continue;
    }
    const field = targetField(map.target, meta);
    if (!field)
      throw new PipedriveError(
        "A mapped field is unavailable or unsupported. Refresh the fields and update your mapping.",
      );
    if (["double", "monetary"].includes(field.field_type) && !NUMERIC.includes(map.source))
      throw new PipedriveError(`${map.source} cannot map to a numeric field.`);
    if (["enum", "set"].includes(field.field_type)) {
      const choices = SOURCE_OPTIONS[map.source];
      if (
        !choices ||
        choices.some(
          (value) => !field.options?.some((option) => option.id === map.options?.[value]),
        )
      )
        throw new PipedriveError(`Map every option for ${map.source} to a Pipedrive option.`);
    }
  }
}
export function mappedBodies(
  payload: LeadPayload,
  config: IntegrationConfig,
  meta: Catalog,
  leadId: string,
) {
  validateMapping(config, meta);
  const person: Record<string, unknown> = {
    name: payload["Client Name"],
    emails: [{ value: payload["Client Email"], primary: true, label: "work" }],
    phones: [{ value: payload["Client Mobile"], primary: true, label: "mobile" }],
    custom_fields: {},
  };
  const deal: Record<string, unknown> = {
    title: `${payload["Client Name"]} — First Home [${leadId.slice(0, 12)}]`,
    ...(config.ownerId ? { owner_id: config.ownerId } : {}),
    pipeline_id: config.pipelineId,
    stage_id: config.stageId,
    currency: "AUD",
    origin_id: leadId,
    custom_fields: {},
  };
  for (const map of config.mappings) {
    const value = payload[map.source];
    if (value === "") continue;
    if (map.target === "deal:value") {
      deal.value = Number(value);
      continue;
    }
    const field = targetField(map.target, meta)!;
    let converted: unknown = String(value);
    if (field.field_type === "double") converted = Number(value);
    if (field.field_type === "monetary") converted = { value: Number(value), currency: "AUD" };
    if (field.field_type === "enum") converted = map.options![String(value)];
    if (field.field_type === "set") converted = [map.options![String(value)]];
    const [entity, key] = map.target.split(":");
    ((entity === "deal" ? deal : person).custom_fields as Record<string, unknown>)[key] = converted;
  }
  return { person, deal };
}
