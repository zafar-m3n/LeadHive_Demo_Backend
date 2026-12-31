// routes/leadRoutes.js
const express = require("express");
const router = express.Router();

const {
  createLead,
  getLeads,
  getLeadById,
  updateLead,
  deleteLead,
  updateLeadNote,
  deleteLeadNote,
} = require("../controllers/leadController");

const authMiddleware = require("../middlewares/authMiddleware");
const roleMiddleware = require("../middlewares/roleMiddleware");

// All routes require authentication
router.use(authMiddleware);

/**
 * =============================
 * View & update leads (all roles, limited to their own scope in the controller)
 * =============================
 */
router.get("/", roleMiddleware(["admin", "manager", "sales_rep", "retention"]), getLeads);
router.get("/:id", roleMiddleware(["admin", "manager", "sales_rep", "retention"]), getLeadById);
router.put("/:id", roleMiddleware(["admin", "manager", "sales_rep", "retention"]), updateLead);

/**
 * =============================
 * Admin & Manager only
 * =============================
 */
router.post("/", roleMiddleware(["admin", "manager"]), createLead);
router.delete("/:id", roleMiddleware(["admin", "manager"]), deleteLead);
router.put("/:leadId/notes/:noteId", roleMiddleware(["admin", "manager"]), updateLeadNote);
router.delete("/:leadId/notes/:noteId", roleMiddleware(["admin", "manager"]), deleteLeadNote);

module.exports = router;
