const { Op, literal } = require("sequelize");
const { Lead, LeadAssignment, TeamManager, TeamMember, User } = require("../models");

const SALES_LIKE_ROLES = ["sales_rep", "retention"];

// Users whose leads this user may see and change. null means every lead (admin).
const getScopedUserIds = async ({ id, role }, transaction) => {
  if (role === "admin") return null;
  if (role !== "manager") return [id];

  const teams = await TeamManager.findAll({
    where: { manager_id: id },
    attributes: ["team_id"],
    raw: true,
    transaction,
  });
  const members = await TeamMember.findAll({
    where: { team_id: { [Op.in]: teams.map((t) => t.team_id) } },
    attributes: ["user_id"],
    raw: true,
    transaction,
  });

  return [...new Set([id, ...members.map((m) => m.user_id)])];
};

// Leads whose current owner (the newest assignment) is one of these users.
const leadIdsHeldBy = (userIds) =>
  literal(`(
    SELECT la.lead_id
    FROM lead_assignments la
    WHERE la.assignee_id IN (${userIds.map(Number).join(",")})
      AND NOT EXISTS (
        SELECT 1 FROM lead_assignments newer WHERE newer.lead_id = la.lead_id AND newer.id > la.id
      )
  )`);

// Condition that limits a Lead query to what this user may touch.
const leadScope = async (user, transaction) => {
  const userIds = await getScopedUserIds(user, transaction);
  return userIds ? { id: { [Op.in]: leadIdsHeldBy(userIds) } } : {};
};

const findScopedLead = async (user, leadId, options = {}) =>
  Lead.findOne({ ...options, where: { [Op.and]: [{ id: leadId }, await leadScope(user, options.transaction)] } });

// Marking a lead with this status ("Sales Done") hands it to the admin. All others stay with their owner.
const HAND_OVER_STATUS = "converted";
const HAND_OVER_ERROR = "The admin account that receives finished leads was not found. Check NODE_LEADHIVE_RETIREMENT_REASSIGN_EMAIL.";

const handOverToAdmin = async (leadIds, actorId, transaction) => {
  const admin = await User.findOne({
    where: { email: process.env.NODE_LEADHIVE_RETIREMENT_REASSIGN_EMAIL || "" },
    attributes: ["id"],
    transaction,
  });

  if (!admin) return false;

  await LeadAssignment.bulkCreate(
    leadIds.map((lead_id) => ({ lead_id, assignee_id: admin.id, assigned_by: actorId })),
    { transaction },
  );

  return true;
};

module.exports = {
  SALES_LIKE_ROLES,
  HAND_OVER_STATUS,
  HAND_OVER_ERROR,
  getScopedUserIds,
  leadIdsHeldBy,
  leadScope,
  findScopedLead,
  handOverToAdmin,
};
