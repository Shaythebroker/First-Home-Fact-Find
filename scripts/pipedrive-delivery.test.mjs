import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

test("verified leads persist before automatic Person → Deal delivery, with safe retries and activity", async () => {
  for (const key of ["DATABASE_URL", "APP_DATABASE_URL", "BOOKING_DATABASE_URL"])
    delete process.env[key];
  process.env.ADMIN_ENCRYPTION_KEY = "12".repeat(32);
  const server = await createServer({
    configFile: false,
    envDir: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, ws: false },
    appType: "custom",
  });
  const originalFetch = globalThis.fetch;
  try {
    const { getSql } = await server.ssrLoadModule("/src/lib/db.ts");
    const { seal } = await server.ssrLoadModule("/src/lib/admin/crypto.ts");
    const { saveVerifiedLead } = await server.ssrLoadModule("/src/lib/lead-storage.server.ts");
    const { sendLead, assignDealOwner } = await server.ssrLoadModule(
      "/src/lib/admin/integration.server.ts",
    );
    const sql = await getSql();
    await sql`insert into admin_integrations(id,domain,token_ciphertext,config) values(1,'fixture.pipedrive.com',${seal("fixture-secret", process.env.ADMIN_ENCRYPTION_KEY)},'{"pipelineId":1,"stageId":2,"ownerId":42,"mappings":[]}'::jsonb)`;
    let activeId = "success",
      fail = "",
      personCount = 0,
      dealCount = 0;
    const writes = [];
    globalThis.fetch = async (input, init) => {
      const url = new URL(input);
      assert.equal(url.hostname, "fixture.pipedrive.com");
      const endpoint = url.pathname.split("/").pop();
      const lists = {
        pipelines: [{ id: 1, name: "Pipeline" }],
        stages: [{ id: 2, name: "Stage", pipeline_id: 1 }],
        dealFields: [],
        personFields: [],
        users: [{ id: 42, name: "Target Owner", active_flag: true }],
      };
      if (endpoint === "users") assert.equal(url.pathname, "/api/v1/users");
      if (lists[endpoint]) return Response.json({ success: true, data: lists[endpoint] });
      if (init?.method === "PATCH") {
        assert.equal(url.pathname, "/api/v2/deals/201");
        assert.deepEqual(JSON.parse(init.body), { owner_id: 42 });
        return Response.json({ success: true, data: { id: 201, owner_id: 42 } });
      }
      const [lead] = await sql`select id from booking_leads where id=${activeId}`;
      assert.ok(lead, "lead must already be saved before any CRM write");
      writes.push(endpoint);
      if (endpoint === "persons") {
        personCount++;
        if (fail === "person")
          return Response.json(
            { success: false, error: "Invalid contact", api_token: "fixture-secret" },
            { status: 400 },
          );
        return Response.json(
          { success: true, data: { id: 101, name: "Synthetic Test" }, api_token: "fixture-secret" },
          { status: 201 },
        );
      }
      assert.equal(endpoint, "deals");
      dealCount++;
      assert.equal(JSON.parse(init.body).person_id, 101);
      assert.equal(JSON.parse(init.body).owner_id, 42);
      const [delivery] =
        await sql`select person_id from pipedrive_deliveries where lead_id=${activeId}`;
      assert.equal(delivery.person_id, 101, "person ID persisted before deal request");
      if (fail === "deal")
        return Response.json({ success: false, error: "Invalid stage" }, { status: 400 });
      if (fail === "network") throw new Error("simulated timeout");
      return Response.json({ success: true, data: { id: 201 } }, { status: 201 });
    };
    const save = () =>
      saveVerifiedLead({
        id: activeId,
        payload: {
          "Client Name": "Synthetic Test",
          "Client Email": "test@example.invalid",
          "Client Mobile": "+61400000000",
        },
        answers: {},
        verifiedAt: new Date().toISOString(),
      });
    await Promise.all([save(), save()]);
    assert.deepEqual(writes, ["persons", "deals"]);
    let [delivery] = await sql`select * from pipedrive_deliveries where lead_id=${activeId}`;
    assert.equal(delivery.status, "sent");
    const activity =
      await sql`select action,details from lead_activity where lead_id=${activeId} order by id`;
    assert.equal(activity[0].action, "lead.verified_and_saved");
    const responses = activity.filter((a) => a.action === "pipedrive.api_response");
    assert.equal(responses.length, 2);
    assert.equal(responses[0].details.status, 201);
    assert.equal(responses[0].details.response.api_token, "[REDACTED]");
    assert.ok(!JSON.stringify(activity).includes("fixture-secret"));
    await save();
    assert.equal(dealCount, 1);
    const assigned = await assignDealOwner(activeId);
    assert.equal(assigned.ownerName, "Target Owner");
    assert.equal(dealCount, 1, "reassignment must not create another deal");
    assert.ok(
      (await sql`select action from lead_activity where lead_id=${activeId}`).some(
        (e) => e.action === "pipedrive.owner_changed",
      ),
    );
    activeId = "rejected-person";
    fail = "person";
    await save();
    [delivery] = await sql`select * from pipedrive_deliveries where lead_id=${activeId}`;
    assert.equal(delivery.status, "failed");
    assert.equal(dealCount, 1);
    activeId = "rejected-deal";
    fail = "deal";
    await save();
    const countBeforeRetry = personCount;
    await save(); // automatic replay must not retry rejected writes
    assert.equal(personCount, countBeforeRetry);
    fail = "";
    await sendLead(activeId);
    assert.equal(personCount, countBeforeRetry, "manual retry reuses the saved person");
    activeId = "uncertain";
    fail = "network";
    await save();
    [delivery] = await sql`select * from pipedrive_deliveries where lead_id=${activeId}`;
    assert.equal(delivery.status, "review");
    await assert.rejects(sendLead(activeId), /already sent or is awaiting review/);
    activeId = "missing-connection";
    await sql`delete from admin_integrations`;
    await save();
    assert.equal((await sql`select id from booking_leads where id=${activeId}`).length, 1);
    assert.ok(
      (await sql`select action from lead_activity where lead_id=${activeId}`).some(
        (e) => e.action === "pipedrive.automatic_delivery_attention",
      ),
    );
  } finally {
    globalThis.fetch = originalFetch;
    await server.close();
    if (globalThis.__pgliteInstance__) await (await globalThis.__pgliteInstance__).close();
  }
});
