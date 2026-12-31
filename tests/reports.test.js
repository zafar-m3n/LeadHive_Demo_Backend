const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("./setup");

let t;
before(async () => (t = await startApp("reports")));
after(() => t.stop());

const day = (n) => new Date(Date.now() - n * 864e5);
const ymd = (date) => date.toISOString().slice(0, 10);
const call = (lead, author_id, created_at = new Date()) =>
  t.models.LeadNote.create({ lead_id: lead.id, author_id, body: "call", created_at });
const report = async (as, from = 0, to = 0) =>
  (await t.api(as, "GET", `/reports?report_type=custom_range&from_date=${ymd(day(from))}&to_date=${ymd(day(to))}`)).data.cards;
const salesOf = (cards, id) => cards.agentPerformance.agents.find((a) => a.user_id === id).conversions_this_period;

test("findSale picks the agent who closed the lead", () => {
  const { findSale } = require("../utils/leadSale");
  const agents = new Set([11, 12, 21]);
  const sale = (...rows) =>
    findSale(rows.map(([assignee_id, assigned_by], id) => ({ id, assignee_id, assigned_by, assigned_at: id })), agents, "updated");

  assert.deepEqual(sale([2, 2], [11, 2], [2, 11]), { agentId: 11, date: 2 });
  assert.deepEqual(sale([2, 2], [11, 2], [2, 10]), { agentId: 11, date: 2 }, "closed by the manager for the agent");
  assert.deepEqual(sale([2, 2], [11, 2], [2, 2], [21, 2], [2, 21]), { agentId: 21, date: 4 }, "retired first, sold later");
  assert.deepEqual(sale([2, 2], [11, 2], [2, 11], [12, 2], [2, 2]), { agentId: 11, date: 2 }, "passed on after the sale");
  assert.deepEqual(sale([2, 2], [11, 2]), { agentId: 11, date: "updated" }, "old bulk change without a hand-over");
  assert.equal(sale([2, 2]), null);
  assert.equal(sale(), null);
});

test("a sale moves the lead to the admin and counts for the agent, whatever happens later", async () => {
  const lead = await t.addLead([[11]]);
  await call(lead, 11);
  assert.equal((await t.api(11, "PUT", `/leads/${lead.id}`, { status_id: 11 })).status, 200);
  assert.equal(await t.ownerOf(lead), 2);

  const check = async () => {
    for (const as of [2, 10, 11]) {
      const cards = await report(as);
      assert.equal(salesOf(cards, 11), 1);
      assert.equal(cards.salesFromCalls.totalCustomers, 1);
    }
    assert.equal((await report(20)).salesFromCalls.totalCustomers, 0);
  };
  await check();

  // The admin passes the customer to a retention agent, who edits it: no second hand-over
  await t.api(2, "POST", "/bulk/assign", { lead_ids: [lead.id], assignee_id: 12, overwrite: true });
  await t.api(12, "PUT", `/leads/${lead.id}`, { status_id: 11, notes: "welcome call" });
  assert.equal(await t.ownerOf(lead), 12);
  await check();
  assert.equal(salesOf(await report(2), 12), 0);
  await t.models.Lead.destroy({ where: { id: lead.id } });
});

test("a bulk change to Sales Done works like a single one", async () => {
  const leads = [await t.addLead([[11]]), await t.addLead([[21]])];
  for (const [i, agent] of [11, 21].entries()) await call(leads[i], agent);
  const lead_ids = leads.map((l) => l.id);
  await t.api(2, "POST", "/bulk/status", { lead_ids, status_id: 11 });
  await t.api(2, "POST", "/bulk/status", { lead_ids, status_id: 11 });
  for (const lead of leads) {
    assert.equal(await t.ownerOf(lead), 2);
    assert.equal(await t.models.LeadAssignment.count({ where: { lead_id: lead.id } }), 3);
  }
  const cards = await report(2);
  assert.deepEqual([salesOf(cards, 11), salesOf(cards, 21)], [1, 1]);
  await t.models.Lead.destroy({ where: { id: lead_ids } });
});

test("editing a lead today does not change an older report", async () => {
  await t.models.LeadSource.create({ id: 5, value: "web", label: "Web" });
  const lead = await t.addLead([[11, 2, day(41)], [2, 11, day(40)]], { status_id: 11, source_id: 5, updated_at: day(40) });
  await call(lead, 11, day(40));
  const past = async () => {
    const cards = await report(2, 42, 38);
    return [cards.callsBySource.map((s) => [s.label, s.call_count]), cards.callsByCampaign[0]?.call_count, salesOf(cards, 11)];
  };
  const expected = [[["Web", 1]], 1, 1];
  assert.deepEqual(await past(), expected);
  await t.api(2, "PUT", `/leads/${lead.id}`, { company: "Changed today" });
  await call(lead, 11);
  assert.deepEqual(await past(), expected);
  assert.equal(salesOf(await report(2), 11), 0);
});

test("people who left stay in filters and reports", async () => {
  const lead = await t.addLead([[21]]);
  await call(lead, 21);
  await t.models.User.update({ is_active: false }, { where: { id: 21 } });

  const assignees = (await t.api(2, "GET", "/supports/users/assignees")).data;
  assert.equal(assignees.at(-1).full_name, "user21 (inactive)");
  assert.ok(!assignees.some((u) => u.id === 1));
  assert.deepEqual((await t.api(2, "GET", "/leads?assignee_ids=21")).data.leads.map((l) => l.id), [lead.id]);
  const agent = (await report(2)).callStatistics.byAgent.find((a) => a.user_id === 21);
  assert.deepEqual([agent.full_name, agent.call_count], ["user21 (inactive)", 1]);
  assert.ok(!(await t.api(2, "GET", "/bulk/targets")).data.targets.some((u) => u.id === 21));
});

test("every dashboard loads and counts current leads only", async () => {
  const before = (await t.api(11, "GET", "/dashboard/summary/sales_rep")).data.totals.assigned;
  await t.addLead([[11]]);
  await t.addLead([[11], [12]]);
  assert.equal((await t.api(11, "GET", "/dashboard/summary/sales_rep")).data.totals.assigned, before + 1);
  assert.equal((await t.api(12, "GET", "/dashboard/summary/retention")).status, 200);
  assert.equal((await t.api(2, "GET", "/dashboard/summary/admin")).status, 200);
  const manager = (await t.api(10, "GET", "/dashboard/summary/manager")).data;
  assert.equal(manager.team_leads, manager.leads_by_member.reduce((sum, m) => sum + m.count, 0));
  assert.equal((await t.api(10, "GET", "/dashboard/assignments")).status, 200);
});
