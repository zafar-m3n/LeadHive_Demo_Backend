const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("./setup");

let t;
before(async () => (t = await startApp("leads")));
after(() => t.stop());

const statusOf = async (lead) => (await t.models.Lead.findByPk(lead.id)).status_id;

test("assigning a new lead marks it as assigned", async () => {
  const lead = await t.addLead([]);
  await t.api(2, "POST", "/bulk/assign", { lead_ids: [lead.id], assignee_id: 11, overwrite: true });
  assert.equal(await t.ownerOf(lead), 11);
  assert.equal(await statusOf(lead), 13);
});

test("a wrong number stays with the agent", async () => {
  const lead = await t.addLead([[11]]);
  assert.equal((await t.api(11, "PUT", `/leads/${lead.id}`, { status_id: 7 })).status, 200);
  assert.equal(await t.ownerOf(lead), 11);
  await t.api(2, "POST", "/bulk/status", { lead_ids: [lead.id], status_id: 7 });
  assert.equal(await t.ownerOf(lead), 11);
  assert.equal(await statusOf(lead), 7);
});

test("contact details can be cleared but not duplicated", async () => {
  const a = await t.addLead([], { email: "a@test.com", phone: "+94 77 123 4567" });
  const b = await t.addLead([], { email: "b@test.com", phone: "+94 71 000 0000" });
  const edit = (lead, body) => t.api(2, "PUT", `/leads/${lead.id}`, body);

  assert.equal((await edit(b, { email: "A@test.com " })).status, 409);
  assert.equal((await edit(b, { phone: "0094-77 1234567".slice(2) })).status, 409);
  assert.equal((await edit(b, { email: "", company: "" })).status, 200);
  assert.equal((await t.models.Lead.findByPk(b.id)).email, null);

  // Older duplicates keep working when something else is edited
  const copy = await t.addLead([], { email: "a@test.com", phone: "+94771234567" });
  assert.equal((await edit(copy, { email: "a@test.com", phone: "+94 77 123 4567", first_name: "New" })).status, 200);
  assert.equal((await t.api(2, "POST", "/leads", { first_name: "x", phone: "94771234567", status_id: 1 })).status, 409);

  // An empty phone field sends just the country code
  for (const first_name of ["No phone 1", "No phone 2"]) {
    const res = await t.api(2, "POST", "/leads", { first_name, phone: "+44", status_id: 1 });
    assert.deepEqual([res.status, res.data.phone], [201, null]);
  }
  assert.equal((await edit(a, { email: "not an email" })).status, 400);
});

test("editing a status label keeps its code, and built-in statuses stay", async () => {
  const { LeadStatus } = t.models;
  assert.equal((await t.api(2, "PUT", "/lead/lead/statuses/11", { label: "Deal Won" })).status, 200);
  const status = await LeadStatus.findByPk(11);
  assert.deepEqual([status.value, status.label], ["converted", "Deal Won"]);
  assert.equal((await t.api(2, "PUT", "/lead/lead/statuses/11", { label: "new" })).status, 409);
  assert.equal((await t.api(2, "DELETE", "/lead/lead/statuses/13")).status, 409);
  assert.equal((await t.api(2, "DELETE", "/lead/lead/statuses/4")).status, 200);
});

test("imports skip known leads and say what was saved when they stop halfway", async () => {
  await t.addLead([], { phone: "(076) 555-0000" });
  const row = (i, extra) => ({ first_name: "Row", phone: `0700${100000 + i}`, ...extra });
  const send = (leads) => t.api(2, "POST", "/leads/upload/import", { leads });

  const ok = await send([row(1), row(2, { phone: "0765550000" })]);
  assert.deepEqual([ok.status, ok.body.summary.inserted, ok.body.notes[0].note], [201, 1, "duplicate_phone_in_db"]);

  const rows = Array.from({ length: 301 }, (_, i) => row(i + 10));
  rows[300].first_name = "x".repeat(101); // too long for the column, so the second batch fails
  const partial = await send(rows);
  assert.equal(partial.status, 500);
  assert.match(partial.body.error, /300 leads were already saved/);
  rows[300].first_name = "Fixed";
  assert.equal((await send(rows)).body.summary.inserted, 1);
});

test("an export holds every lead once, in order, without formulas", async () => {
  const { Lead, LeadSource } = t.models;
  await LeadSource.create({ id: 9, value: "export", label: "Export" });
  // One more than the export reads at a time
  await Lead.bulkCreate(
    Array.from({ length: 5001 }, (_, i) => ({ first_name: `Lead ${i}`, status_id: 1, source_id: 9, created_by: 2 })),
  );
  await Lead.create({ first_name: '=HYPERLINK("x")', company: "-Acme", phone: "+94 77-123 (4567)", status_id: 1, source_id: 9, created_by: 2 });

  const csv = (await t.api(2, "POST", "/leads/export/download", { filters: { source_ids: [9] } })).body;
  const rows = csv.trim().split("\r\n").slice(1);
  assert.equal(rows.length, 5002);
  assert.deepEqual(rows.slice(0, 5001).map((r) => r.split(",")[0]), Array.from({ length: 5001 }, (_, i) => `Lead ${i}`));
  assert.ok(rows[5001].startsWith(`"'=HYPERLINK(""x"")",,'-Acme,,+94 77-123 (4567),`), rows[5001]);
});

test("a failed team save changes nothing", async () => {
  const save = (body) => t.api(2, "PUT", "/teams/1", body);
  t.models.TeamMember.bulkCreate = async () => {
    throw new Error("database went away");
  };
  assert.equal((await save({ manager_ids: [20], members: [21] })).status, 500);
  delete t.models.TeamMember.bulkCreate; // back to the inherited method
  const team = await t.api(2, "GET", "/teams/1");
  assert.deepEqual(team.data.managers.map((u) => u.id), [10]);
  assert.deepEqual(team.data.members.map((u) => u.id).sort(), [11, 12]);

  assert.equal((await save({ name: "Renamed", manager_ids: [10], members: [11] })).status, 200);
  const created = await t.api(2, "POST", "/teams", { name: "New", manager_ids: [10], members: [12] });
  assert.deepEqual(created.data.members.map((u) => u.id), [12]);
  assert.equal((await t.api(2, "DELETE", `/teams/${created.data.id}`)).status, 200);
});

test("two retirement runs at once retire each lead once", async () => {
  const { runLeadRetirement } = require("../jobs/leadRetirementJob");
  const old = new Date(Date.now() - 30 * 864e5);
  const leads = [];
  for (let i = 0; i < 5; i++) leads.push(await t.addLead([[21, 2, old]], { status_id: 2 }));

  const runs = await Promise.all([runLeadRetirement(), runLeadRetirement()]);
  assert.deepEqual(runs.map((r) => r.assignment_created_count).sort(), [0, 5]);
  for (const lead of leads) {
    assert.equal(await t.ownerOf(lead), 2);
    assert.equal(await t.models.LeadAssignment.count({ where: { lead_id: lead.id } }), 3);
  }
});
