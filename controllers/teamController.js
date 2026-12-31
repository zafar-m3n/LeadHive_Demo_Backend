// controllers/teamController.js
const { Team, TeamMember, TeamManager, User } = require("../models");
const { resSuccess, resError } = require("../utils/responseUtil");
const { Op } = require("sequelize");
const { sequelize } = require("../config/database");

// Replaces a team's managers or members, keeping only active users
const setTeamUsers = async (Model, userKey, team_id, userIds, transaction) => {
  await Model.destroy({ where: { team_id }, transaction });

  const users = await User.findAll({
    where: { id: { [Op.in]: userIds }, is_active: true },
    attributes: ["id"],
    transaction,
  });

  await Model.bulkCreate(
    users.map((u) => ({ team_id, [userKey]: u.id })),
    { transaction },
  );
};

/**
 * Create a new team (with managers and members)
 * Body: { name, manager_ids: number[], members?: number[] }
 */
const createTeam = async (req, res) => {
  try {
    const { name, manager_ids = [], members = [] } = req.body;

    if (!name || !Array.isArray(manager_ids) || manager_ids.length === 0) {
      return resError(res, "Team name and at least one manager are required", 400);
    }

    const team = await sequelize.transaction(async (transaction) => {
      const created = await Team.create({ name }, { transaction });
      await setTeamUsers(TeamManager, "manager_id", created.id, manager_ids, transaction);
      await setTeamUsers(TeamMember, "user_id", created.id, Array.isArray(members) ? members : [], transaction);
      return created;
    });

    // Fetch created team with relations (using aliases)
    const created = await Team.findByPk(team.id, {
      include: [
        {
          model: User,
          as: "managers",
          through: { model: TeamManager, attributes: [] },
          attributes: ["id", "full_name", "email"],
          required: false,
        },
        {
          model: User,
          as: "members",
          through: { model: TeamMember, attributes: [] },
          attributes: ["id", "full_name", "email"],
          required: false,
        },
      ],
    });

    return resSuccess(res, created, 201);
  } catch (err) {
    console.error("CreateTeam Error:", err);
    return resError(res, "Internal server error", 500);
  }
};

/**
 * Get all teams with managers and members + pagination
 * Query params: ?page=1&limit=10
 */
const getTeams = async (req, res) => {
  try {
    let { page = 1, limit = 10 } = req.query;

    page = parseInt(page, 10);
    limit = parseInt(limit, 10);
    if (Number.isNaN(page) || page < 1) page = 1;
    if (Number.isNaN(limit) || limit < 1) limit = 10;

    const offset = (page - 1) * limit;

    const { count, rows } = await Team.findAndCountAll({
      include: [
        {
          model: User,
          as: "managers",
          through: { model: TeamManager, attributes: [] },
          attributes: ["id", "full_name", "email"],
          required: false,
        },
        {
          model: User,
          as: "members",
          through: { model: TeamMember, attributes: [] },
          attributes: ["id", "full_name", "email"],
          required: false,
        },
      ],
      order: [["id", "ASC"]],
      offset,
      limit,
    });

    return resSuccess(res, {
      total: count,
      page,
      limit,
      pages: Math.ceil(count / limit),
      teams: rows,
    });
  } catch (err) {
    console.error("GetTeams Error:", err);
    return resError(res, "Internal server error", 500);
  }
};

/**
 * Get single team by ID
 */
const getTeamById = async (req, res) => {
  try {
    const { id } = req.params;

    const team = await Team.findByPk(id, {
      include: [
        {
          model: User,
          as: "managers",
          through: { model: TeamManager, attributes: [] },
          attributes: ["id", "full_name", "email"],
          required: false,
        },
        {
          model: User,
          as: "members",
          through: { model: TeamMember, attributes: [] },
          attributes: ["id", "full_name", "email"],
          required: false,
        },
      ],
    });

    if (!team) return resError(res, "Team not found", 404);

    return resSuccess(res, team);
  } catch (err) {
    console.error("GetTeamById Error:", err);
    return resError(res, "Internal server error", 500);
  }
};

/**
 * Update team (name, manager(s), members)
 * Body: { name?, manager_ids?: number[], members?: number[] }
 */
const updateTeam = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, manager_ids, members } = req.body;

    const team = await Team.findByPk(id);
    if (!team) return resError(res, "Team not found", 404);

    await sequelize.transaction(async (transaction) => {
      if (name !== undefined) {
        team.name = name;
        await team.save({ transaction });
      }

      if (Array.isArray(manager_ids)) await setTeamUsers(TeamManager, "manager_id", id, manager_ids, transaction);
      if (Array.isArray(members)) await setTeamUsers(TeamMember, "user_id", id, members, transaction);
    });

    const updated = await Team.findByPk(id, {
      include: [
        {
          model: User,
          as: "managers",
          through: { model: TeamManager, attributes: [] },
          attributes: ["id", "full_name", "email"],
          required: false,
        },
        {
          model: User,
          as: "members",
          through: { model: TeamMember, attributes: [] },
          attributes: ["id", "full_name", "email"],
          required: false,
        },
      ],
    });

    return resSuccess(res, updated);
  } catch (err) {
    console.error("UpdateTeam Error:", err);
    return resError(res, "Internal server error", 500);
  }
};

/**
 * Delete team (remove members & managers first, then team)
 */
const deleteTeam = async (req, res) => {
  try {
    const { id } = req.params;

    const team = await Team.findByPk(id);
    if (!team) return resError(res, "Team not found", 404);

    await sequelize.transaction(async (transaction) => {
      await TeamMember.destroy({ where: { team_id: id }, transaction });
      await TeamManager.destroy({ where: { team_id: id }, transaction });
      await team.destroy({ transaction });
    });

    return resSuccess(res, { message: "Team deleted successfully" });
  } catch (err) {
    console.error("DeleteTeam Error:", err);
    return resError(res, "Internal server error", 500);
  }
};

/**
 * GET /api/v1/teams/my
 * Get ONE team that the current user manages (via TeamManager)
 * NOTE: if a manager can manage multiple teams, you may want a /my/list endpoint.
 */
const getMyTeam = async (req, res) => {
  try {
    const managerId = req.user.id;

    // Find any team_id where this user is a manager
    const tm = await TeamManager.findOne({
      where: { manager_id: managerId },
      attributes: ["team_id"],
    });

    if (!tm) return resError(res, "You don't have a team yet.", 404);

    const team = await Team.findByPk(tm.team_id, {
      include: [
        {
          model: User,
          as: "managers",
          through: { model: TeamManager, attributes: [] },
          attributes: ["id", "full_name", "email"],
          required: false,
        },
        {
          model: User,
          as: "members",
          through: { model: TeamMember, attributes: [] },
          attributes: ["id", "full_name", "email"],
          required: false,
        },
      ],
    });

    if (!team) return resError(res, "You don't have a team yet.", 404);
    return resSuccess(res, team);
  } catch (err) {
    console.error("getMyTeam Error:", err);
    return resError(res, "Internal server error", 500);
  }
};

/**
 * DELETE /api/v1/teams/my/members/:userId
 * Remove a member from the current user's team (via TeamManager)
 */
const removeMemberFromMyTeam = async (req, res) => {
  try {
    const managerId = req.user.id;
    const { userId } = req.params;

    const tm = await TeamManager.findOne({
      where: { manager_id: managerId },
      attributes: ["team_id"],
    });
    if (!tm) return resError(res, "You don't have a team yet.", 404);

    if (Number(userId) === Number(managerId)) {
      return resError(res, "Cannot remove the manager from the team.", 400);
    }

    const membership = await TeamMember.findOne({
      where: { team_id: tm.team_id, user_id: Number(userId) },
    });
    if (!membership) return resError(res, "User is not in your team.", 404);

    await membership.destroy();
    return resSuccess(res, { message: "Member removed successfully" });
  } catch (err) {
    console.error("removeMemberFromMyTeam Error:", err);
    return resError(res, "Internal server error", 500);
  }
};

// =============================
// Exports
// =============================
module.exports = {
  createTeam,
  getTeams,
  getTeamById,
  updateTeam,
  deleteTeam,
  getMyTeam,
  removeMemberFromMyTeam,
};
