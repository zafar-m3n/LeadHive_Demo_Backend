const express = require("express");
const router = express.Router();

const { previewRetirement, runRetirementNow } = require("../controllers/leadRetirementController");

const authMiddleware = require("../middlewares/authMiddleware");
const roleMiddleware = require("../middlewares/roleMiddleware");

// ==============================
// Lead Retirement Routes
// ==============================

// All routes require authentication
router.use(authMiddleware);

// Admin only: a run moves leads of every team
router.get("/preview", roleMiddleware(["admin"]), previewRetirement);
router.post("/run", roleMiddleware(["admin"]), runRetirementNow);

module.exports = router;
