const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
require("dotenv").config();

const { User, Role } = require("../models");
const { resSuccess, resError } = require("../utils/responseUtil");
const { isAllowedFromAddress } = require("../utils/officeIp");
const { PASSWORD_ERROR, isValidPassword } = require("../utils/password");

const BCRYPT_ROUNDS = parseInt(process.env.NODE_LEADHIVE_BCRYPT_SALT_ROUNDS || "10", 10);
const JWT_SECRET = process.env.NODE_LEADHIVE_JWT_SECRET;

const generateToken = (user) => {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.Role ? user.Role.value : null,
    },
    JWT_SECRET,
    { expiresIn: "1d" },
  );
};

const sanitizeUser = (user) => {
  const plain = user.toJSON();
  delete plain.password_hash;

  if (user.Role) {
    plain.role = {
      value: user.Role.value,
      label: user.Role.label,
    };
    delete plain.Role;
  }

  return plain;
};

const login = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return resError(res, "Missing email or password", 400);

    const user = await User.findOne({
      where: { email },
      include: [{ model: Role, attributes: ["id", "value", "label"] }],
    });

    if (!user) return resError(res, "Invalid credentials", 401);
    if (!user.is_active) return resError(res, "Account is deactivated", 403);

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) return resError(res, "Invalid credentials", 401);

    if (!isAllowedFromAddress(user.Role?.value, req)) {
      return resError(res, "Unauthorized agent access", 403);
    }

    const token = generateToken(user);

    return resSuccess(res, { user: sanitizeUser(user), token });
  } catch (err) {
    console.error("Login Error:", err);
    return resError(res, "Internal server error", 500);
  }
};

const getProfile = async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id, {
      include: [{ model: Role, attributes: ["id", "value", "label"] }],
    });

    if (!user) return resError(res, "User not found", 404);

    return resSuccess(res, sanitizeUser(user));
  } catch (err) {
    console.error("GetProfile Error:", err);
    return resError(res, "Internal server error", 500);
  }
};

const updatePassword = async (req, res) => {
  try {
    const { current_password, new_password } = req.body;

    if (!current_password || !new_password) {
      return resError(res, "Both current_password and new_password are required", 400);
    }
    if (!isValidPassword(new_password)) return resError(res, PASSWORD_ERROR, 400);

    const user = await User.findByPk(req.user.id);
    if (!user) return resError(res, "User not found", 404);

    const isMatch = await bcrypt.compare(current_password, user.password_hash);
    if (!isMatch) return resError(res, "Current password is incorrect", 401);

    const newHash = await bcrypt.hash(new_password, BCRYPT_ROUNDS);
    user.password_hash = newHash;
    await user.save();

    return resSuccess(res, { message: "Password updated successfully" });
  } catch (err) {
    console.error("UpdatePassword Error:", err);
    return resError(res, "Internal server error", 500);
  }
};

module.exports = {
  login,
  getProfile,
  updatePassword,
};
