// Every test file gets its own throwaway database, built from database/schema.sql and dropped at the end.
// It is always named leadhive_test_*, so the real database is never touched.
const fs = require("fs");
const path = require("path");
const { Sequelize } = require("sequelize");
require("dotenv").config({ quiet: true });

const OFFICE_IP = "203.0.113.10";

const startApp = async (name) => {
  const database = `leadhive_test_${name}`;
  process.env.NODE_LEADHIVE_MYSQL_DATABASE = database;
  process.env.NODE_LEADHIVE_JWT_SECRET = "test-secret";
  process.env.NODE_LEADHIVE_BCRYPT_SALT_ROUNDS = "4";
  process.env.NODE_LEADHIVE_OFFICE_STATIC_IP = OFFICE_IP;
  process.env.NODE_LEADHIVE_RETIREMENT_REASSIGN_EMAIL = "admin@test.com";
  process.env.NODE_LEADHIVE_RETIREMENT_DAYS = "14";

  const server = new Sequelize("", process.env.NODE_LEADHIVE_MYSQL_USER, process.env.NODE_LEADHIVE_MYSQL_PASSWORD, {
    host: process.env.NODE_LEADHIVE_MYSQL_HOST,
    dialect: "mysql",
    logging: false,
    dialectOptions: { multipleStatements: true },
  });
  const schema = fs.readFileSync(path.join(__dirname, "../database/schema.sql"), "utf8");
  await server.query(`DROP DATABASE IF EXISTS ${database}; CREATE DATABASE ${database} COLLATE utf8mb4_unicode_ci; USE ${database}; ${schema}`);

  const bcrypt = require("bcrypt");
  const jwt = require("jsonwebtoken");
  const models = require("../models");
  const { sequelize } = require("../config/database");
  const http = await new Promise((resolve) => {
    const s = require("../app").listen(0, () => resolve(s));
  });

  const password_hash = await bcrypt.hash("secret", 4);
  const addUser = (id, role_id) => {
    const user = `user${id}`;
    return models.User.create({ id, role_id, full_name: user, email: id === 2 ? "admin@test.com" : `${user}@test.com`, password_hash });
  };
  // 1 is the hidden system account. Team A: manager 10 with agents 11 and 12. Team B: manager 20 with agent 21.
  for (const [id, role] of [[1, 1], [2, 1], [10, 2], [11, 3], [12, 4], [20, 2], [21, 3]]) await addUser(id, role);
  for (const [id, manager, members] of [[1, 10, [11, 12]], [2, 20, [21]]]) {
    await models.Team.create({ id, name: `Team ${id}` });
    await models.TeamManager.create({ team_id: id, manager_id: manager });
    await models.TeamMember.bulkCreate(members.map((user_id) => ({ team_id: id, user_id })));
  }

  // Sends a request as the given user id (null = not logged in), with the address header Apache would add
  const api = async (as, method, url, body, from = OFFICE_IP) => {
    const res = await fetch(`http://127.0.0.1:${http.address().port}/api/v1${url}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": from,
        ...(as && { Authorization: `Bearer ${jwt.sign({ id: as }, "test-secret")}` }),
      },
      body: body && JSON.stringify(body),
    });
    const text = await res.text();
    const json = text.startsWith("{") ? JSON.parse(text) : text;
    return { status: res.status, body: json, data: json.data };
  };

  // A lead imported by the admin and then passed along the given owners: [userId, assignedBy, date]
  const addLead = async (owners, fields = {}) => {
    const lead = await models.Lead.create({ first_name: "Lead", status_id: 1, created_by: 2, ...fields });
    for (const [assignee_id, assigned_by = 2, assigned_at = new Date()] of [[2], ...owners])
      await models.LeadAssignment.create({ lead_id: lead.id, assignee_id, assigned_by, assigned_at });
    return lead;
  };

  const ownerOf = async (lead) =>
    (await models.LeadAssignment.findOne({ where: { lead_id: lead.id }, order: [["id", "DESC"]] })).assignee_id;

  const stop = async () => {
    http.close();
    await sequelize.close();
    await server.query(`DROP DATABASE ${database}`);
    await server.close();
  };

  return { api, addLead, ownerOf, models, stop };
};

module.exports = { startApp, OFFICE_IP };
