const { Op } = require("sequelize");
const { Lead } = require("../models");

const blankToNull = (value) => (typeof value === "string" && value.trim() === "" ? null : value);

const cleanEmail = (value) => (blankToNull(value) ? String(value).trim().toLowerCase() : null);

// Same rule as the phone_digits column in the leads table
const phoneDigits = (phone) => String(phone || "").replace(/\D+/g, "").slice(0, 32);

// The phone field sends just the country code when it is left empty: that is not a phone number
const cleanPhone = (phone) => (phoneDigits(phone).length < 5 ? null : phone);

// Another lead with the same email or phone number, if there is one
const findDuplicateLead = async ({ email, phone, excludeId }, transaction) => {
  const matches = [];
  if (email) matches.push({ email });
  if (phoneDigits(phone)) matches.push({ phone_digits: phoneDigits(phone) });
  if (!matches.length) return null;

  return Lead.findOne({
    where: { [Op.or]: matches, ...(excludeId && { id: { [Op.ne]: excludeId } }) },
    attributes: ["id"],
    transaction,
  });
};

module.exports = { blankToNull, cleanEmail, cleanPhone, phoneDigits, findDuplicateLead };
