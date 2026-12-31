const jwt = require("jsonwebtoken");
require("dotenv").config();

const { User, Role } = require("../models");
const { isAllowedFromAddress } = require("../utils/officeIp");

const authMiddleware = async (req, res, next) => {
  const authHeader = req.headers["authorization"];

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      error: "No token provided. Authorization denied.",
    });
  }

  let decoded;

  try {
    decoded = jwt.verify(authHeader.split(" ")[1], process.env.NODE_LEADHIVE_JWT_SECRET);
  } catch (err) {
    console.error("Auth Error:", err.message);
    return res.status(401).json({
      success: false,
      error: "Invalid or expired token.",
    });
  }

  try {
    // The token lives for a day, so the account's current status and role come from the database.
    const user = await User.findByPk(decoded.id, {
      attributes: ["id", "email", "is_active"],
      include: [{ model: Role, attributes: ["value"] }],
    });

    if (!user || !user.is_active) {
      return res.status(401).json({
        success: false,
        error: "This account is no longer active.",
      });
    }

    req.user = { id: user.id, email: user.email, role: user.Role?.value || null };
  } catch (err) {
    console.error("Auth Error:", err);
    return res.status(500).json({
      success: false,
      error: "Internal server error",
    });
  }

  if (!isAllowedFromAddress(req.user.role, req)) {
    return res.status(403).json({
      success: false,
      error: "Unauthorized agent access.",
    });
  }

  return next();
};

module.exports = authMiddleware;
