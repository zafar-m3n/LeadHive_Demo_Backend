const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp, OFFICE_IP } = require("./setup");

let t;
before(async () => (t = await startApp("access")));
after(() => t.stop());

test("nobody can sign themselves up", async () => {
  const body = { full_name: "x", email: "x@test.com", password: "secret", role_id: 1 };
  assert.equal((await t.api(null, "POST", "/auth/register", body)).status, 404);
  assert.equal(await t.models.User.count({ where: { email: "x@test.com" } }), 0);
});

test("everyone except admins can only log in and work from the office", async () => {
  const HOME = "198.51.100.7";
  const tryFrom = async (id, email, from) => [
    (await t.api(null, "POST", "/auth/login", { email, password: "secret" }, from)).status,
    (await t.api(id, "GET", "/leads", undefined, from)).status,
  ];
  const agent = [12, "user12@test.com"];
  const admin = [2, "admin@test.com"];

  assert.deepEqual(await tryFrom(...agent, OFFICE_IP), [200, 200]);
  assert.deepEqual(await tryFrom(...agent, HOME), [403, 403]);
  assert.deepEqual(await tryFrom(10, "user10@test.com", HOME), [403, 403]);
  assert.deepEqual(await tryFrom(...admin, HOME), [200, 200]);

  // Somebody at home who makes up the header: Apache adds their real address at the end
  assert.deepEqual(await tryFrom(...agent, `${OFFICE_IP}, ${HOME}`), [403, 403]);

  // Without the setting only admins get in
  process.env.NODE_LEADHIVE_OFFICE_STATIC_IP = "";
  assert.deepEqual(await tryFrom(...agent, OFFICE_IP), [403, 403]);
  assert.deepEqual(await tryFrom(...admin, HOME), [200, 200]);
  process.env.NODE_LEADHIVE_OFFICE_STATIC_IP = OFFICE_IP;
});

test("a login works until the account is deactivated or demoted", async () => {
  const login = await t.api(null, "POST", "/auth/login", { email: "user21@test.com", password: "secret" });
  assert.equal(login.status, 200);
  assert.equal(login.data.user.role.value, "sales_rep");

  await t.models.User.create({ id: 30, role_id: 1, full_name: "x", email: "user30@test.com", password_hash: "x" });
  assert.equal((await t.api(30, "GET", "/users")).status, 200);
  await t.models.User.update({ role_id: 3 }, { where: { id: 30 } });
  assert.equal((await t.api(30, "GET", "/users")).status, 403);
  await t.models.User.update({ is_active: false }, { where: { id: 30 } });
  assert.equal((await t.api(30, "GET", "/leads")).status, 401);
});

test("passwords need at least 8 characters", async () => {
  const user = { full_name: "New", email: "new@test.com", role_id: 3 };
  assert.equal((await t.api(2, "POST", "/users", { ...user, password: "1234567" })).status, 400);
  const created = await t.api(2, "POST", "/users", { ...user, password: "12345678" });
  assert.equal(created.status, 201);

  const edit = (body) => t.api(2, "PUT", `/users/${created.data.id}`, body);
  assert.equal((await edit({ password: "short" })).status, 400);
  assert.equal((await edit({ password: "", full_name: "Renamed" })).status, 200);

  const change = (new_password) =>
    t.api(created.data.id, "PATCH", "/auth/password/update", { current_password: "12345678", new_password });
  assert.equal((await change("short")).status, 400);
  assert.equal((await change("long enough")).status, 200);
  await t.models.User.destroy({ where: { id: created.data.id } });
});

test("deactivated people stay in the user list and can be brought back", async () => {
  const user = await t.models.User.create({ id: 40, role_id: 3, full_name: "x", email: "user40@test.com", password_hash: "x" });
  const lastListed = async () => (await t.api(2, "GET", "/users?limit=100")).data.users.at(-1);

  assert.equal((await t.api(2, "DELETE", `/users/${user.id}`)).status, 200);
  assert.deepEqual([(await lastListed()).id, (await lastListed()).is_active], [40, false]);
  assert.equal((await t.api(40, "GET", "/leads")).status, 401);

  assert.equal((await t.api(2, "PUT", `/users/${user.id}`, { is_active: true })).status, 200);
  assert.equal((await t.api(40, "GET", "/leads")).status, 200);
  await user.destroy();
});

test("too many wrong passwords block that account only", async () => {
  const login = (email, password) => t.api(null, "POST", "/auth/login", { email, password });
  for (let i = 0; i < 10; i++) assert.equal((await login("user11@test.com", "wrong")).status, 401);
  assert.equal((await login("USER11@test.com", "secret")).status, 429);
  assert.equal((await login("user12@test.com", "secret")).status, 200);
});

test("agents only reach their own leads", async () => {
  const mine = await t.addLead([[11]]);
  const other = await t.addLead([[21]]);
  const past = await t.addLead([[11], [21]]);
  const note = await t.models.LeadNote.create({ lead_id: mine.id, author_id: 11, body: "original" });

  const list = await t.api(11, "GET", "/leads?limit=100");
  assert.deepEqual(list.data.leads.map((l) => l.id), [mine.id]);
  assert.equal(list.data.pagination.total, 1);
  assert.equal((await t.api(11, "GET", `/leads?assignee_ids=21`)).data.leads.length, 0);

  assert.equal((await t.api(11, "GET", `/leads/${mine.id}`)).data.id, mine.id);
  assert.equal((await t.api(11, "PUT", `/leads/${mine.id}`, { notes: "called" })).status, 200);
  for (const lead of [other, past]) {
    assert.equal((await t.api(11, "GET", `/leads/${lead.id}`)).status, 404);
    assert.equal((await t.api(11, "PUT", `/leads/${lead.id}`, { first_name: "x" })).status, 404);
  }
  assert.equal((await t.api(11, "PUT", `/leads/${mine.id}/notes/${note.id}`, { body: "x" })).status, 403);
  assert.equal((await t.api(11, "DELETE", `/leads/${mine.id}/notes/${note.id}`)).status, 403);
  assert.equal((await t.api(11, "DELETE", `/leads/${mine.id}`)).status, 403);
});

test("managers only reach their own team's leads", async () => {
  const own = await t.addLead([[12]]);
  const self = await t.addLead([[10]]);
  const other = await t.addLead([[21]]);
  const unassigned = await t.addLead([]);
  const note = await t.models.LeadNote.create({ lead_id: other.id, author_id: 21, body: "original" });

  const ids = (await t.api(10, "GET", "/leads?limit=100")).data.leads.map((l) => l.id);
  assert.ok(ids.includes(own.id) && ids.includes(self.id));
  assert.ok(!ids.includes(other.id) && !ids.includes(unassigned.id));
  assert.equal((await t.api(10, "GET", "/leads?assignee_ids=21")).data.leads.length, 0);
  assert.deepEqual((await t.api(10, "GET", "/supports/users/assignees")).data.map((u) => u.id), [10, 11, 12]);

  assert.equal((await t.api(10, "GET", `/leads/${own.id}`)).status, 200);
  assert.equal((await t.api(10, "GET", `/leads/${other.id}`)).status, 404);
  assert.equal((await t.api(10, "PUT", `/leads/${other.id}`, { first_name: "x" })).status, 404);
  assert.equal((await t.api(10, "PUT", `/leads/${other.id}/notes/${note.id}`, { body: "x" })).status, 404);
  assert.equal((await t.api(10, "DELETE", `/leads/${other.id}/notes/${note.id}`)).status, 404);
  assert.equal((await t.api(10, "DELETE", `/leads/${other.id}`)).status, 404);
  assert.equal((await t.api(10, "POST", "/leads/retirement/run")).status, 403);

  const lead_ids = [own.id, other.id];
  const status = await t.api(10, "POST", "/bulk/status", { lead_ids, status_id: 3 });
  assert.deepEqual([status.data.updated, status.data.missing], [1, [other.id]]);
  const assign = await t.api(10, "POST", "/bulk/assign", { lead_ids, assignee_id: 11, overwrite: true });
  assert.deepEqual([assign.data.updated, assign.data.missing], [1, [other.id]]);
  const removed = await t.api(10, "DELETE", "/bulk/delete", { lead_ids });
  assert.deepEqual([removed.data.deleted, removed.data.missing], [1, [other.id]]);
  assert.equal(await t.models.Lead.count({ where: { id: other.id } }), 1);
});

test("managers assign to themselves, their team or an admin, and nobody assigns to a leaver", async () => {
  const lead = await t.addLead([[11]]);
  const assign = async (as, assignee_id) =>
    (await t.api(as, "POST", "/bulk/assign", { lead_ids: [lead.id], assignee_id, overwrite: true })).status;

  const targets = async (as) => (await t.api(as, "GET", "/bulk/targets")).data.targets.map((u) => u.id).sort((a, b) => a - b);
  assert.deepEqual(await targets(10), [2, 10, 11, 12]);
  assert.deepEqual(await targets(2), [2, 10, 11, 12, 20, 21]);

  assert.equal(await assign(10, 21), 403);
  assert.equal(await assign(10, 20), 403);
  assert.equal(await assign(10, 12), 200);
  assert.equal(await assign(10, 10), 200);
  assert.equal(await assign(10, 2), 200);
  assert.equal(await t.ownerOf(lead), 2);
  await t.models.User.create({ id: 31, role_id: 3, full_name: "x", email: "user31@test.com", password_hash: "x", is_active: false });
  assert.equal(await assign(2, 31), 404);
});

test("the admin reaches every lead", async () => {
  const lead = await t.addLead([[21]]);
  assert.equal((await t.api(2, "GET", `/leads/${lead.id}`)).status, 200);
  const total = (await t.api(2, "GET", "/leads")).data.pagination.total;
  assert.equal(total, await t.models.Lead.count());
});
