import { useEffect, useState, type FormEvent } from "react";
import { adminRequest } from "@/lib/admin/api";
import {
  LEAD_FIELDS,
  SOURCE_OPTIONS,
  SUPPORTED_TYPES,
  type IntegrationConfig,
  type LeadPayload,
  type Mapping,
  type PdField,
} from "@/lib/admin/fields";
import type { Catalog } from "@/lib/admin/pipedrive";
import "./admin-panel.css";
type Lead = {
  id: string;
  payload: LeadPayload;
  verified_at: string;
  created_at: string;
  delivery_status: string | null;
  deal_id: number | null;
  person_id: number | null;
  delivery_error: string | null;
  delivery_domain: string | null;
};
type Overview = {
  leads: Lead[];
  total: number;
  stats: { total: number; today: number; sent: number; attention: number };
  integration: { connected: boolean; domain: string; configured: boolean };
};
type CatalogResult = { domain: string; config: Partial<IntegrationConfig>; catalog: Catalog };
type Deal = { id: number; title: string; status: string; stage_id: number; pipeline_id: number };
const emptyConfig: IntegrationConfig = { pipelineId: 0, stageId: 0, mappings: [] };
const date = (value: string) =>
  new Date(value).toLocaleString("en-AU", {
    timeZone: "Australia/Sydney",
    dateStyle: "medium",
    timeStyle: "short",
  });
const format = (key: string, value: string | number) =>
  typeof value === "number" && key !== "Dependants"
    ? new Intl.NumberFormat("en-AU", {
        style: "currency",
        currency: "AUD",
        maximumFractionDigits: 2,
      }).format(value)
    : String(value || (typeof value === "number" ? 0 : "—"));
type Activity = { id: number; action: string; details: unknown; created_at: string };
function LeadActivity({ lead }: { lead: Lead }) {
  const [items, setItems] = useState<Activity[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setItems([]);
    adminRequest({ data: { action: "activity", leadId: lead.id } })
      .then((result) => {
        if (!active) return;
        if (result.ok) setItems(JSON.parse(result.json));
        else setError(result.error);
      })
      .catch(() => {
        if (active) setError("Could not load lead activity.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [lead, refresh]);
  return (
    <section className="admin-activity">
      <div className="admin-title">
        <h3>Activity & API responses</h3>
        <button disabled={loading} onClick={() => setRefresh((v) => v + 1)}>
          Refresh activity
        </button>
      </div>
      <p>
        Newest first · latest 100 events. API responses are redacted and size-limited. Times are
        Sydney time.
      </p>
      <p>
        Person ID: {lead.person_id ?? "Not created"} · Deal ID: {lead.deal_id ?? "Not created"}
      </p>
      {loading && <p>Loading activity…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && items.length === 0 && (
        <p>No recorded activity. Older leads may predate activity tracking.</p>
      )}
      {items.map((item) => (
        <details key={item.id}>
          <summary>
            {date(item.created_at)} ·{" "}
            {item.action
              .replace(/^pipedrive\./, "Pipedrive: ")
              .replace(/^lead\./, "Lead: ")
              .replaceAll("_", " ")}
          </summary>
          <pre>{JSON.stringify(item.details, null, 2)}</pre>
        </details>
      ))}
    </section>
  );
}
export function AdminPanel() {
  const [user, setUser] = useState<{ username: string } | null>(null),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [loginMethod, setLoginMethod] = useState<"sms" | "authenticator">("sms");
  const [smsStep, setSmsStep] = useState<{ maskedPhone: string } | null>(null);
  const [resendAfter, setResendAfter] = useState(0);
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    if (!smsStep) return;
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [smsStep]);
  const [username, setUsername] = useState(""),
    [password, setPassword] = useState(""),
    [code, setCode] = useState("");
  const [tab, setTab] = useState<"leads" | "integrations" | "security">("leads"),
    [overview, setOverview] = useState<Overview | null>(null),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(0),
    [selected, setSelected] = useState<Lead | null>(null);
  const [domain, setDomain] = useState(""),
    [token, setToken] = useState(""),
    [meta, setMeta] = useState<Catalog | null>(null),
    [config, setConfig] = useState<IntegrationConfig>(emptyConfig),
    [dirty, setDirty] = useState(false);
  const [deals, setDeals] = useState<Deal[]>([]),
    [dealCursor, setDealCursor] = useState<string | null>(null),
    [resolveDeal, setResolveDeal] = useState(""),
    [confirmRetry, setConfirmRetry] = useState(false),
    [confirmSend, setConfirmSend] = useState(false);
  const [events, setEvents] = useState<
    { action: string; lead_id: string | null; created_at: string }[]
  >([]);
  async function api<T>(data: unknown): Promise<T> {
    const result = await adminRequest({ data });
    if (!result.ok) {
      if (result.error === "Please sign in again.") {
        setUser(null);
        setOverview(null);
        setSelected(null);
        setMeta(null);
        setDeals([]);
        setEvents([]);
      }
      throw new Error(result.error);
    }
    return JSON.parse(result.json) as T;
  }
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }
  async function loadLeads(nextPage = page, query = search) {
    const data = await api<Overview>({ action: "leads", page: nextPage, search: query });
    setOverview(data);
    setPage(nextPage);
    setDomain(data.integration.domain);
    setSelected((old) => (old ? (data.leads.find((l) => l.id === old.id) ?? null) : null));
  }
  async function loadFields() {
    const data = await api<CatalogResult>({ action: "catalog" });
    setMeta(data.catalog);
    setDomain(data.domain);
    setConfig({ ...emptyConfig, ...data.config });
    setDirty(false);
    setDeals([]);
    setDealCursor(null);
  }
  useEffect(() => {
    let active = true;
    adminRequest({ data: { action: "status" } })
      .then((result) => {
        if (!active) return;
        if (result.ok) setUser(JSON.parse(result.json) as { username: string } | null);
        else setError(result.error);
      })
      .catch(() => {
        if (active) setError("Could not reach the admin service.");
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (user) void run(() => loadLeads(0));
  }, [user]);
  async function signIn(event: FormEvent) {
    event.preventDefault();
    await run(async () => {
      if (loginMethod === "sms" && !smsStep) {
        setSmsStep(await api({ action: "startSmsLogin", username, password }));
        setResendAfter(Date.now() + 60000);
      } else {
        setUser(
          await api(
            loginMethod === "sms"
              ? { action: "finishSmsLogin", code }
              : { action: "login", username, password, code },
          ),
        );
        setSmsStep(null);
      }
      setPassword("");
      setCode("");
    });
  }
  function changeMapping(source: Mapping["source"], target: string) {
    setConfig((old) => ({
      ...old,
      mappings: [
        ...old.mappings.filter((m) => m.source !== source),
        ...(target ? [{ source, target }] : []),
      ],
    }));
    setDirty(true);
  }
  const fieldFor = (target: string): PdField | undefined => {
    const [kind, key] = target.split(":");
    return (kind === "deal" ? meta?.dealFields : meta?.personFields)?.find(
      (f) => f.field_code === key,
    );
  };
  const selectedPipeline = meta?.pipelines.find((p) => p.id === config.pipelineId)?.name;
  const selectedStage = meta?.stages.find((s) => s.id === config.stageId)?.name;
  return (
    <main className="admin-shell">
      <header className="admin-header">
        <a href="/" className="admin-brand">
          <span>FH</span>
          <div>
            First Home Clarity<small>ADMIN WORKSPACE</small>
          </div>
        </a>
        {user && (
          <div className="admin-account">
            <span>{user.username} · 2FA protected</span>
            <button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api({ action: "logout" });
                  setUser(null);
                  setOverview(null);
                  setSelected(null);
                  setMeta(null);
                  setDeals([]);
                  setEvents([]);
                })
              }
            >
              Sign out
            </button>
          </div>
        )}
      </header>
      {!ready ? (
        <section className="admin-card admin-login">
          <h1>Checking your session…</h1>
        </section>
      ) : !user ? (
        <section className="admin-card admin-login">
          <span className="admin-eyebrow">PRIVATE WORKSPACE</span>
          <h1>Welcome back</h1>
          <p>Sign in to review leads and manage your integrations.</p>
          <p>
            {loginMethod === "sms"
              ? "SMS is your primary verification method."
              : "Google Authenticator backup"}
          </p>
          <form onSubmit={signIn}>
            {(!smsStep || loginMethod === "authenticator") && (
              <>
                <label>
                  Username
                  <input
                    autoComplete="username"
                    required
                    maxLength={150}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                </label>
                <label>
                  Password
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    maxLength={256}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
              </>
            )}
            {(smsStep || loginMethod === "authenticator") && (
              <>
                <label>
                  {loginMethod === "sms" ? "SMS code" : "Google Authenticator code"}
                  <input
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  />
                </label>
                <p className="admin-hint">
                  {loginMethod === "sms"
                    ? `Enter the code sent to ${smsStep?.maskedPhone}. Your sign-in expires after 10 minutes.`
                    : "Enter the six-digit code from Google Authenticator."}
                </p>
              </>
            )}
            <button className="admin-primary" disabled={busy}>
              {busy
                ? "Please wait…"
                : loginMethod === "sms" && !smsStep
                  ? "Send login code"
                  : "Verify & sign in"}
            </button>
          </form>
          {loginMethod === "sms" && smsStep && (
            <button
              disabled={busy || clock < resendAfter}
              onClick={() =>
                run(async () => {
                  await api({ action: "resendSmsLogin" });
                  setResendAfter(Date.now() + 60000);
                  setNotice("SMS code sent again.");
                })
              }
            >
              {clock < resendAfter
                ? `Resend in ${Math.ceil((resendAfter - clock) / 1000)}s`
                : "Resend SMS code"}
            </button>
          )}
          <button
            disabled={busy}
            onClick={() => {
              setLoginMethod(loginMethod === "sms" ? "authenticator" : "sms");
              setSmsStep(null);
              setCode("");
              setPassword("");
              setError("");
              setNotice("");
            }}
          >
            {loginMethod === "sms" ? "Use Google Authenticator instead" : "Use SMS instead"}
          </button>
          {smsStep && (
            <button
              disabled={busy}
              onClick={() => {
                setSmsStep(null);
                setCode("");
                setError("");
              }}
            >
              Start again
            </button>
          )}
        </section>
      ) : (
        <>
          <nav className="admin-nav" aria-label="Admin sections">
            {(["leads", "integrations", "security"] as const).map((item) => (
              <button
                key={item}
                className={tab === item ? "active" : ""}
                disabled={busy}
                onClick={() => {
                  setTab(item);
                  if (item === "security")
                    void run(async () =>
                      setEvents(
                        (await api<{ events: typeof events }>({ action: "security" })).events,
                      ),
                    );
                }}
              >
                {item[0].toUpperCase() + item.slice(1)}
              </button>
            ))}
          </nav>
          {tab === "leads" && (
            <>
              <div className="admin-title">
                <div>
                  <span className="admin-eyebrow">YOUR PIPELINE STARTS HERE</span>
                  <h1>Submitted leads</h1>
                  <p>OTP-verified enquiries, saved securely. Times are shown in Sydney time.</p>
                </div>
                <button disabled={busy} onClick={() => run(() => loadLeads())}>
                  Refresh
                </button>
              </div>
              <div className="admin-stats">
                {[
                  ["Total leads", overview?.stats.total],
                  ["Last 24 hours", overview?.stats.today],
                  ["Sent to Pipedrive", overview?.stats.sent],
                  ["Need attention", overview?.stats.attention],
                ].map(([label, value]) => (
                  <div className="admin-card" key={label}>
                    <span>{label}</span>
                    <strong>{value ?? "—"}</strong>
                  </div>
                ))}
              </div>
              <section className="admin-card">
                <form
                  className="admin-search"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(() => loadLeads(0));
                  }}
                >
                  <label>
                    Search leads
                    <input
                      placeholder="Name, email or mobile"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      maxLength={150}
                    />
                  </label>
                  <button disabled={busy}>Search</button>
                </form>
                <div className="admin-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Client</th>
                        <th>Submitted</th>
                        <th>Maximum price</th>
                        <th>State</th>
                        <th>Pipedrive</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview?.leads.map((lead) => (
                        <tr key={lead.id}>
                          <td>
                            <strong>{lead.payload["Client Name"]}</strong>
                            <small>{lead.payload["Client Email"]}</small>
                            <small>{lead.payload["Client Mobile"]}</small>
                          </td>
                          <td>{date(lead.created_at)}</td>
                          <td>
                            {format(
                              "Maximum Purchase Price",
                              lead.payload["Maximum Purchase Price"],
                            )}
                          </td>
                          <td>{lead.payload.State}</td>
                          <td>
                            <span
                              className={`admin-badge ${lead.delivery_status === "sent" ? "success" : ""}`}
                            >
                              {lead.delivery_status ?? "Not sent"}
                            </span>
                          </td>
                          <td>
                            <button
                              onClick={() => {
                                setSelected(lead);
                                setConfirmSend(false);
                                setConfirmRetry(false);
                                setResolveDeal("");
                              }}
                            >
                              View lead
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!overview?.leads.length && (
                  <div className="admin-empty">
                    <h2>No leads found</h2>
                    <p>
                      New submissions appear here after successful SMS verification. Earlier
                      webhook-only submissions are not imported automatically.
                    </p>
                  </div>
                )}
                <div className="admin-pagination">
                  <span>
                    {overview?.total ?? 0} matching leads · Page {page + 1}
                  </span>
                  <button
                    disabled={busy || page === 0}
                    onClick={() => run(() => loadLeads(page - 1))}
                  >
                    Previous
                  </button>
                  <button
                    disabled={busy || (page + 1) * 25 >= (overview?.total ?? 0)}
                    onClick={() => run(() => loadLeads(page + 1))}
                  >
                    Next
                  </button>
                </div>
              </section>
              {selected && (
                <section className="admin-card admin-detail">
                  <div className="admin-title">
                    <div>
                      <span className="admin-eyebrow">LEAD DETAILS</span>
                      <h2>{selected.payload["Client Name"]}</h2>
                      <p>Mobile verified {date(selected.verified_at)}</p>
                    </div>
                    <button onClick={() => setSelected(null)}>Close details</button>
                  </div>
                  <dl className="admin-fields">
                    {LEAD_FIELDS.map((key) => (
                      <div key={key}>
                        <dt>{key}</dt>
                        <dd>{format(key, selected.payload[key])}</dd>
                      </div>
                    ))}
                  </dl>
                  <LeadActivity key={selected.id} lead={selected} />
                  {selected.delivery_status === "sent" && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          const result = await api<{ ownerName: string; dealId: number }>({
                            action: "assignOwner",
                            leadId: selected.id,
                          });
                          setNotice(`Deal #${result.dealId} assigned to ${result.ownerName}.`);
                          await loadLeads();
                        })
                      }
                    >
                      Apply saved deal owner
                    </button>
                  )}
                  {selected.delivery_error && (
                    <p className="admin-inline-error">{selected.delivery_error}</p>
                  )}
                  {selected.delivery_status === "sent" ? (
                    <p className="admin-success">
                      Sent to Pipedrive ·{" "}
                      {selected.delivery_domain && (
                        <a
                          target="_blank"
                          rel="noreferrer"
                          href={`https://${selected.delivery_domain}/deal/${selected.deal_id}`}
                        >
                          Open deal #{selected.deal_id}
                        </a>
                      )}
                    </p>
                  ) : selected.delivery_status === "review" ||
                    selected.delivery_status === "sending" ? (
                    <div className="admin-reconcile">
                      <h3>Check Pipedrive before retrying</h3>
                      <p>
                        A send is in progress or its result could not be confirmed. Search for this
                        client and deal reference <strong>{selected.id.slice(0, 12)}</strong>. If it
                        exists, link its deal ID below.
                      </p>
                      <label>
                        Existing Pipedrive deal ID
                        <input
                          inputMode="numeric"
                          value={resolveDeal}
                          onChange={(e) => setResolveDeal(e.target.value.replace(/\D/g, ""))}
                        />
                      </label>
                      <button
                        disabled={busy || !resolveDeal}
                        onClick={() =>
                          run(async () => {
                            await api({
                              action: "reconcile",
                              leadId: selected.id,
                              dealId: Number(resolveDeal),
                              confirmNoDeal: false,
                            });
                            await loadLeads();
                            setNotice("Existing deal linked.");
                          })
                        }
                      >
                        Link existing deal
                      </button>
                      <label className="admin-checkbox">
                        <input
                          type="checkbox"
                          checked={confirmRetry}
                          onChange={(e) => setConfirmRetry(e.target.checked)}
                        />
                        I checked Pipedrive and confirmed no deal was created. A retry may create a
                        contact if the previous contact response was lost.
                      </label>
                      <button
                        disabled={busy || !confirmRetry}
                        onClick={() =>
                          run(async () => {
                            await api({
                              action: "reconcile",
                              leadId: selected.id,
                              dealId: null,
                              confirmNoDeal: true,
                            });
                            await loadLeads();
                          })
                        }
                      >
                        Allow a manual retry
                      </button>
                    </div>
                  ) : (
                    <div className="admin-send">
                      <p>
                        New verified submissions send automatically. Use this action to send older
                        leads or retry a rejected delivery. Creates a person first, then a deal
                        linked to that person. Name, email and mobile always populate the contact.
                      </p>
                      {!overview?.integration.configured ? (
                        <button onClick={() => setTab("integrations")}>
                          Configure Pipedrive first
                        </button>
                      ) : (
                        <>
                          <label className="admin-checkbox">
                            <input
                              type="checkbox"
                              checked={confirmSend}
                              onChange={(e) => setConfirmSend(e.target.checked)}
                            />
                            Send this lead’s contact details and mapped financial fields to{" "}
                            {overview.integration.domain} using the saved integration settings.
                          </label>
                          <button
                            className="admin-primary"
                            disabled={busy || !confirmSend || dirty}
                            onClick={() =>
                              run(async () => {
                                try {
                                  const result = await api<{ dealId: number }>({
                                    action: "send",
                                    leadId: selected.id,
                                  });
                                  setNotice(`Created Pipedrive deal #${result.dealId}.`);
                                } finally {
                                  setConfirmSend(false);
                                  await loadLeads();
                                }
                              })
                            }
                          >
                            {busy ? "Sending…" : "Send to Pipedrive"}
                          </button>
                          {dirty && <p>Save your changed integration settings first.</p>}
                        </>
                      )}
                    </div>
                  )}
                </section>
              )}
            </>
          )}
          {tab === "integrations" && (
            <>
              <div className="admin-title">
                <div>
                  <span className="admin-eyebrow">CONNECTED WORKFLOWS</span>
                  <h1>Integrations</h1>
                  <p>Connect Pipedrive, choose a destination, and map your lead data.</p>
                </div>
              </div>
              <section className="admin-card">
                <h2>Pipedrive connection</h2>
                <p>
                  Use your company domain and personal API token. The token is encrypted on the
                  server and is never returned to this screen.
                </p>
                <form
                  className="admin-connection"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(async () => {
                      await api({ action: "connect", domain, token });
                      setToken("");
                      await loadFields();
                      await loadLeads();
                      setNotice("Pipedrive connected. Choose a pipeline and map the fields below.");
                    });
                  }}
                >
                  <label>
                    Company domain
                    <input
                      placeholder="yourcompany.pipedrive.com"
                      required
                      value={domain}
                      onChange={(e) => setDomain(e.target.value)}
                    />
                  </label>
                  <label>
                    API token
                    <input
                      type="password"
                      autoComplete="off"
                      value={token}
                      onChange={(e) => setToken(e.target.value)}
                      placeholder={
                        overview?.integration.connected
                          ? "Leave blank to keep the saved token"
                          : "Paste your Pipedrive API token"
                      }
                    />
                  </label>
                  <button disabled={busy} className="admin-primary">
                    Save & test connection
                  </button>
                </form>
                <button
                  disabled={busy || !overview?.integration.connected}
                  onClick={() => run(loadFields)}
                >
                  Load saved mapping & refresh fields
                </button>
              </section>
              {meta && (
                <section className="admin-card">
                  <div className="admin-title">
                    <div>
                      <h2>Pipeline & field mapping</h2>
                      <p>
                        Name, email and mobile are always sent to the Pipedrive contact. Add custom
                        mappings below. Unmapped fields remain saved in this dashboard.
                      </p>
                    </div>
                    <span className="admin-badge">
                      {config.mappings.length} custom mappings{dirty ? " · Unsaved" : ""}
                    </span>
                  </div>
                  <div className="admin-two-col">
                    <label>
                      Pipeline
                      <select
                        value={config.pipelineId || ""}
                        onChange={(e) => {
                          setConfig({ ...config, pipelineId: Number(e.target.value), stageId: 0 });
                          setDirty(true);
                          setDeals([]);
                        }}
                      >
                        <option value="">Choose pipeline</option>
                        {meta.pipelines.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Stage
                      <select
                        value={config.stageId || ""}
                        onChange={(e) => {
                          setConfig({ ...config, stageId: Number(e.target.value) });
                          setDirty(true);
                        }}
                      >
                        <option value="">Choose stage</option>
                        {meta.stages
                          .filter((s) => s.pipeline_id === config.pipelineId)
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                      </select>
                    </label>
                  </div>
                  <label>
                    Deal owner
                    <select
                      value={config.ownerId || ""}
                      onChange={(e) => {
                        setConfig({ ...config, ownerId: Number(e.target.value) || undefined });
                        setDirty(true);
                      }}
                    >
                      <option value="">API account owner (default)</option>
                      {meta.users.map((user) => (
                        <option key={user.id} value={user.id}>
                          {user.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="admin-mapping">
                    {LEAD_FIELDS.map((source) => {
                      const map = config.mappings.find((m) => m.source === source),
                        field = map ? fieldFor(map.target) : undefined;
                      return (
                        <div className="admin-map-row" key={source}>
                          <label>
                            {source}
                            <select
                              value={map?.target ?? ""}
                              onChange={(e) => changeMapping(source, e.target.value)}
                            >
                              <option value="">
                                {["Client Name", "Client Email", "Client Mobile"].includes(source)
                                  ? "Contact field only (automatic)"
                                  : "Do not send this field"}
                              </option>
                              <optgroup label="Deal">
                                <option value="deal:value">Deal value (AUD)</option>
                                {meta.dealFields
                                  .filter(
                                    (f) =>
                                      f.is_custom_field && SUPPORTED_TYPES.includes(f.field_type),
                                  )
                                  .map((f) => (
                                    <option key={f.field_code} value={`deal:${f.field_code}`}>
                                      {f.field_name} ({f.field_type})
                                    </option>
                                  ))}
                              </optgroup>
                              <optgroup label="Contact custom fields">
                                {meta.personFields
                                  .filter(
                                    (f) =>
                                      f.is_custom_field && SUPPORTED_TYPES.includes(f.field_type),
                                  )
                                  .map((f) => (
                                    <option key={f.field_code} value={`person:${f.field_code}`}>
                                      {f.field_name} ({f.field_type})
                                    </option>
                                  ))}
                              </optgroup>
                            </select>
                          </label>
                          {field && ["enum", "set"].includes(field.field_type) && (
                            <div className="admin-options">
                              {SOURCE_OPTIONS[source]?.map((value) => (
                                <label key={value}>
                                  {value}
                                  <select
                                    value={map?.options?.[value] ?? ""}
                                    onChange={(e) => {
                                      setConfig({
                                        ...config,
                                        mappings: config.mappings.map((m) =>
                                          m.source === source
                                            ? {
                                                ...m,
                                                options: {
                                                  ...m.options,
                                                  [value]: Number(e.target.value),
                                                },
                                              }
                                            : m,
                                        ),
                                      });
                                      setDirty(true);
                                    }}
                                  >
                                    <option value="">Choose Pipedrive option</option>
                                    {field.options?.map((o) => (
                                      <option key={o.id} value={o.id}>
                                        {o.label}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              )) ?? (
                                <p>
                                  This source requires a text or numeric destination, not an options
                                  field.
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <p className="admin-hint">
                    Income is annual; other loan repayments are monthly. Amounts use AUD. Option
                    fields require explicit mapping for every value.
                  </p>
                  <button
                    className="admin-primary"
                    disabled={busy || !config.pipelineId || !config.stageId}
                    onClick={() =>
                      run(async () => {
                        await api({ action: "mapping", config });
                        setDirty(false);
                        await loadLeads();
                        setNotice(`Mapping saved: ${selectedPipeline} → ${selectedStage}.`);
                      })
                    }
                  >
                    Save mapping
                  </button>
                </section>
              )}
              {meta && config.pipelineId > 0 && (
                <section className="admin-card">
                  <div className="admin-title">
                    <div>
                      <h2>Deals in {selectedPipeline}</h2>
                      <p>Read existing deals in the selected pipeline.</p>
                    </div>
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          const result = await api<{ deals: Deal[]; nextCursor: string | null }>({
                            action: "deals",
                            pipelineId: config.pipelineId,
                          });
                          setDeals(result.deals);
                          setDealCursor(result.nextCursor);
                        })
                      }
                    >
                      Fetch deals
                    </button>
                  </div>
                  <div className="admin-table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Deal</th>
                          <th>Stage</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {deals.map((d) => (
                          <tr key={d.id}>
                            <td>
                              <a
                                href={`https://${domain}/deal/${d.id}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                #{d.id} · {d.title}
                              </a>
                            </td>
                            <td>
                              {meta.stages.find((s) => s.id === d.stage_id)?.name ?? d.stage_id}
                            </td>
                            <td>{d.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!deals.length && <p>Fetch deals to see this pipeline’s records.</p>}
                  {dealCursor && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          const result = await api<{ deals: Deal[]; nextCursor: string | null }>({
                            action: "deals",
                            pipelineId: config.pipelineId,
                            cursor: dealCursor,
                          });
                          setDeals([...deals, ...result.deals]);
                          setDealCursor(result.nextCursor);
                        })
                      }
                    >
                      Load more deals
                    </button>
                  )}
                </section>
              )}
            </>
          )}
          {tab === "security" && (
            <>
              <div className="admin-title">
                <div>
                  <span className="admin-eyebrow">ACCESS & ACTIVITY</span>
                  <h1>Security</h1>
                </div>
              </div>
              <section className="admin-card">
                <h2>Two-factor authentication is required</h2>
                <p>
                  Every sign-in requires your password and an SMS code, or Google Authenticator as a
                  backup. SMS is sent to the registered administrator phone. Sessions expire after
                  eight hours. Changing your environment-configured credentials invalidates existing
                  sessions after redeployment.
                </p>
                <p>
                  Manage credentials through Vercel Production environment variables. Passwords are
                  stored as scrypt hashes; Pipedrive tokens use AES-256-GCM encryption. Keep a
                  private backup of your authenticator setup key.
                </p>
              </section>
              <section className="admin-card">
                <h2>Recent admin activity</h2>
                <div className="admin-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Time (Sydney)</th>
                        <th>Action</th>
                        <th>Lead reference</th>
                      </tr>
                    </thead>
                    <tbody>
                      {events.map((event, i) => (
                        <tr key={i}>
                          <td>{date(event.created_at)}</td>
                          <td>{event.action.replaceAll("_", " ")}</td>
                          <td>{event.lead_id?.slice(0, 12) ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </>
      )}
      {error && (
        <div className="admin-message error" role="alert">
          {error}
          <button aria-label="Dismiss error" onClick={() => setError("")}>
            ×
          </button>
        </div>
      )}
      {notice && (
        <div className="admin-message" role="status">
          {notice}
          <button aria-label="Dismiss notification" onClick={() => setNotice("")}>
            ×
          </button>
        </div>
      )}
      <footer className="admin-footer">First Home Clarity · Private administration</footer>
    </main>
  );
}
