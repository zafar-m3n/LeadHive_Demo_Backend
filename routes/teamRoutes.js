const express = require("express");
const router = express.Router();

const {
  createTeam,
  getTeams,
  getTeamById,
  updateTeam,
  deleteTeam,
  getMyTeam,
  removeMemberFromMyTeam,
} = require("../controllers/teamController");

const authMiddleware = require("../middlewares/authMiddleware");
const roleMiddleware = require("../middlewares/roleMiddleware");

// ==============================
// Team Routes
// ==============================

// All routes require authentication
router.use(authMiddleware);

router.get("/my", roleMiddleware(["manager"]), getMyTeam);
router.delete("/my/members/:userId", roleMiddleware(["manager"]), removeMemberFromMyTeam);

/**
 * =============================
 * Admin-only routes
 * =============================
 */

// ✅ Create a new team (with optional members)
router.post("/", roleMiddleware(["admin"]), createTeam);

// ✅ Update team details (name, manager, members)
router.put("/:id", roleMiddleware(["admin"]), updateTeam);

// ✅ Delete a team (removes members first, then team)
router.delete("/:id", roleMiddleware(["admin"]), deleteTeam);

// ✅ Get all teams (paginated)
router.get("/", roleMiddleware(["admin"]), getTeams);

// ✅ Get team by ID
router.get("/:id", roleMiddleware(["admin"]), getTeamById);

module.exports = router;
