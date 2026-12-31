// routes/authRoutes.js
const express = require("express");
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");
const router = express.Router();

const { login, getProfile, updatePassword } = require("../controllers/authController");
const authMiddleware = require("../middlewares/authMiddleware");
const { resError } = require("../utils/responseUtil");

// shortcut: each pm2 process counts on its own, so the real limit is this times the number of processes; use a shared store if that gets too loose
const limitFailedLogins = (limit, keyGenerator) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    keyGenerator,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => resError(res, "Too many failed login attempts. Please try again in 15 minutes.", 429),
  });

// The whole office can share one address, so the tight limit is per address and account.
const byAddress = (req) => ipKeyGenerator(req.ip);
const byAddressAndAccount = (req) => `${byAddress(req)}|${String(req.body?.email).trim().toLowerCase()}`;

// =============================
// Public routes
// =============================
router.post("/login", limitFailedLogins(100, byAddress), limitFailedLogins(10, byAddressAndAccount), login);

// =============================
// Protected routes
// =============================
router.get("/profile", authMiddleware, getProfile);
router.patch("/password/update", authMiddleware, updatePassword);

module.exports = router;
